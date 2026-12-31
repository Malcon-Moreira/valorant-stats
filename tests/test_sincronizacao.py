import pytest

import sincronizacao
import valorant_api
from conftest import historico_bruto, partida_bruta


@pytest.fixture
def api(monkeypatch):
    """API falsa: cada teste preenche o que ela responde."""
    respostas = {"historico": {}, "ultimas": {}, "partidas": {}, "chamadas": []}

    def chave(j):
        return j['puuid'] or j['nick'].lower()

    def responder(tipo, valor):
        respostas["chamadas"].append(tipo)
        if isinstance(valor, Exception):
            raise valor
        return valor
    monkeypatch.setattr(valorant_api, 'historico_rr', lambda j: responder('h', respostas["historico"].get(chave(j))))
    monkeypatch.setattr(valorant_api, 'ultimas_partidas', lambda j: responder('u', respostas["ultimas"].get(chave(j), [])))
    monkeypatch.setattr(valorant_api, 'partida', lambda m: responder('p', respostas["partidas"].get(m)))
    return respostas


def test_grava_partida_com_estatisticas_completas(db, jogador, api):
    ana = jogador('Ana')
    api["historico"]['ana'] = historico_bruto()
    api["ultimas"]['p-ana'] = [partida_bruta()]
    resultado = sincronizacao.sincronizar_desatualizados()
    assert (resultado['status'], resultado['novas_partidas'], resultado['restantes']) == ('ok', 1, 0)

    s = db("SELECT * FROM stats")[0]
    assert (s['id_player'], s['assists'], s['damage'], s['rounds']) == (ana, 5, 3000, 20)
    assert (s['first_bloods'], s['first_deaths']) == (2, 1)
    assert (s['class'], s['result'], float(s['headshot_percent'])) == ('Duelist', 'Vitória', 25.0)
    p = db("SELECT * FROM player")[0]
    assert (p['puuid'], p['tier'], p['rr'], p['card_url']) == ('p-ana', 15, 40, 'https://x/ana.png')
    assert len(db("SELECT * FROM partida")[0]['jogadores']) == 2


def test_partida_repetida_nao_conta_como_nova(db, jogador, api):
    jogador('ana', puuid='p-ana')
    api["ultimas"]['p-ana'] = [partida_bruta()]
    assert sincronizacao.sincronizar_desatualizados()['novas_partidas'] == 1
    db("UPDATE player SET last_updated = '2000-01-01'")
    assert sincronizacao.sincronizar_desatualizados()['novas_partidas'] == 0
    assert db("SELECT COUNT(*) AS n FROM stats")[0]['n'] == 1


def test_troca_de_nick_e_seguida_pelo_puuid(db, jogador, api):
    jogador('antigo', puuid='p-ana')
    api["historico"]['p-ana'] = historico_bruto(nick='novo')
    api["ultimas"]['p-ana'] = [partida_bruta(red=('ana',))]
    assert sincronizacao.sincronizar_desatualizados()['novas_partidas'] == 1
    assert db("SELECT nick FROM player")[0]['nick'] == 'novo'


def test_limite_da_api_devolve_o_jogador_para_a_fila(db, jogador, api):
    jogador('ana', puuid='p-ana')
    api["historico"]['p-ana'] = valorant_api.LimiteAtingido()
    resultado = sincronizacao.sincronizar_desatualizados()
    assert (resultado['status'], resultado['restantes']) == ('rate_limit', 1)


def test_busca_partidas_que_ficaram_fora_das_dez_ultimas(db, jogador, api):
    jogador('ana', puuid='p-ana')
    api["historico"]['p-ana'] = historico_bruto(ids=('m3', 'm2', 'm1'))
    api["ultimas"]['p-ana'] = [partida_bruta('m3')]
    api["partidas"]['m2'] = partida_bruta('m2')
    sincronizacao.sincronizar_desatualizados()
    assert sincronizacao.completar_partidas(pausa=0) == 1
    assert {r['match_id'] for r in db("SELECT match_id FROM stats")} == {'m2', 'm3'}
    # m1 não existe na API: desiste depois de 3 tentativas
    for _ in range(4):
        sincronizacao.completar_partidas(pausa=0)
    assert db("SELECT match_id, tentativas FROM partida_pendente") == [{"match_id": 'm1', "tentativas": 3}]


def test_completa_partidas_antigas_sem_mudar_o_que_ja_havia(db, jogador, api):
    ana = jogador('ana', puuid='p-ana')
    db("""INSERT INTO stats (id_player, date, agent, kills, deaths, score, class, match_id, result, map)
          VALUES (:id, '2026-12-01 20:00:00', 'Jett', 7, 7, 1000, 'Duelist', 'velha', 'Derrota', 'Bind')""", id=ana)
    api["partidas"]['velha'] = partida_bruta('velha')
    assert sincronizacao.completar_partidas(pausa=0) == 0
    s = db("SELECT kills, agent, assists, rounds FROM stats")[0]
    assert s == {"kills": 7, "agent": 'Jett', "assists": 5, "rounds": 20}


def test_subida_de_elo_so_quando_o_tier_aumenta(db, jogador, api):
    ana = jogador('ana', puuid='p-ana', tier=14)
    api["historico"]['p-ana'] = historico_bruto(tier=15)
    assert sincronizacao.sincronizar_desatualizados()['subidas'] == [
        {"id_player": ana, "nick": 'ana', "tier": 15, "tier_nome": 'Tier 15', "match_id": 'm1'}]
    db("UPDATE player SET last_updated = '2000-01-01'")
    assert sincronizacao.sincronizar_desatualizados()['subidas'] == []


def test_migracao_corrige_classe_dos_agentes_novos(db):
    import banco
    db("INSERT INTO player (nick, player_tag) VALUES ('ana', 'BR1')")
    db("INSERT INTO stats (id_player, agent, class, match_id) VALUES (1, 'Veto', 'Unknown', 'a'), (1, 'Jett', 'Duelist', 'b')")
    with banco.conectar():
        pass
    assert {r['agent']: r['class'] for r in db("SELECT agent, class FROM stats")} == {'Veto': 'Sentinel', 'Jett': 'Duelist'}


def test_empate_e_partida_incompleta():
    p = sincronizacao.ler_partida(partida_bruta(placar=(12, 12)))
    achar = sincronizacao.Cadastrados([{"id_player": 1, "puuid": "p-ana", "nick": "ana", "tag": "BR1"}])
    assert sincronizacao.linhas_de_stats(p, achar)[0]['result'] == 'Empate'
    assert sincronizacao.ler_partida({"metadata": None}) is None
