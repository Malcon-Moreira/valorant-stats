from datetime import timedelta

import pytest

import estatisticas
from periodos import agora_brt, limites


@pytest.fixture
def jogo(db):
    contador = iter(range(10 ** 6))

    def gravar(id_player, match_id=None, quando=None, resultado='Vitória', **extra):
        dados = {"kills": 15, "deaths": 15, "score": 4000, "hs": 20, "agente": 'Jett', "classe": 'Duelist',
                 "mapa": 'Ascent', "rounds": 20, "damage": 2800, "tier": 12, "assists": 4, **extra}
        db("""INSERT INTO stats (id_player, date, agent, class, kills, deaths, score, headshot_percent, match_id,
                                 result, map, enemy_avg_tier, rounds, damage, assists)
              VALUES (:id, :quando, :agente, :classe, :kills, :deaths, :score, :hs, :m, :r, :mapa, :tier, :rounds,
                      :damage, :assists)""",
           id=id_player, m=match_id or f"auto{next(contador)}", r=resultado,
           quando=(quando or agora_brt()).strftime('%Y-%m-%d %H:%M:%S'), **dados)
    return gravar


def _registro(**extra):
    return {"partidas": 10, "total_kills": 180, "media_kills": 18.0, "total_deaths": 150, "score_medio": 4500.0,
            "score_ajustado": 4500.0, "hs_medio": 22.0, "vitorias": 6, "empates": 0, "enemy_avg_medio": 12.0,
            "media_assists": None, "acs": None, "adr": None, **extra}


def test_rating_calculado_a_mao():
    # kd 1,2 e win rate 60; volume = ln(11) * 0,36 * 0,5 = 0,43162
    # 50,4 + 21 + 67,5 + 8,6323 + 4,4 + 14,4 = 166,3
    assert estatisticas.calcular_rating([_registro()])[0]['rating'] == 166.3


def test_rival_mais_forte_vale_mais_e_poucas_partidas_puxam_para_a_media():
    fraco, forte = estatisticas.calcular_rating([_registro(enemy_avg_medio=9.0), _registro(enemy_avg_medio=18.0)])
    assert forte['rating'] > fraco['rating']
    muitas, uma = estatisticas.calcular_rating(
        [_registro(), _registro(partidas=1, vitorias=1, total_kills=40, total_deaths=5, media_kills=40.0)])
    # Sem o ajuste, uma partida só com K/D 8 daria quase 500
    assert uma['kd'] == 8.0 and uma['rating'] < 400


def test_empate_nao_entra_no_win_rate():
    assert estatisticas.taxa_vitorias(3, 6, 2) == 75.0
    assert estatisticas.taxa_vitorias(0, 2, 2) == 0.0


def test_leaderboard_compara_com_o_periodo_anterior(jogador, jogo):
    ana, bia = jogador('ana'), jogador('bia')
    semana_passada = limites()[0] - timedelta(days=2)
    jogo(ana, quando=semana_passada, kills=5)
    jogo(bia, quando=semana_passada, kills=30)
    jogo(ana, kills=30)
    jogo(bia, kills=5, resultado='Derrota')
    dados = estatisticas.leaderboard()
    assert [r['nick'] for r in dados['ranking']] == ['ana', 'bia']
    assert dados['ranking'][0]['posicao_anterior'] == 2
    assert dados['highlights']['mvp']['nick'] == 'ana' and dados['highlights']['worst']['nick'] == 'bia'
    assert dados['best_by_class']['Duelist']['nick'] == 'ana'
    assert (dados['ranking'][0]['acs'], dados['ranking'][0]['adr']) == (200.0, 140.0)


def test_semana_vazia(db):
    dados = estatisticas.leaderboard('month', '2020-01-01')
    assert dados['ranking'] == [] and dados['highlights'] is None


def test_painel_traz_partidas_e_semana_anterior(jogador, jogo):
    ana = jogador('ana')
    jogo(ana, 'm1')
    jogo(ana, 'm0', quando=limites()[0] - timedelta(hours=1), kills=30)
    painel = estatisticas.painel(ana)
    assert [m['match_id'] for m in painel['matches']] == ['m1']
    assert painel['previous']['kd'] == 2.0
    assert len(painel['available_weeks']) == 2
    assert estatisticas.painel(999) is None


def test_duplas_contam_so_o_mesmo_time(jogador, jogo):
    ana, bia = jogador('ana'), jogador('bia')
    for i, r in enumerate(['Vitória', 'Vitória', 'Derrota']):
        jogo(ana, f"j{i}", resultado=r)
        jogo(bia, f"j{i}", resultado=r)
    jogo(ana, 'contra', resultado='Vitória')
    jogo(bia, 'contra', resultado='Derrota')
    dupla, = estatisticas.duplas()
    # Sozinhos: ana 75% e bia 50%, média 62,5
    assert (dupla['partidas'], dupla['win_rate'], dupla['sinergia']) == (3, 66.7, 4.2)
    juntos = estatisticas.comparar(ana, bia)['juntos']
    assert juntos == {"mesmo_time": 3, "vitorias": 2, "a_venceu": 1, "b_venceu": 0}


def test_hall_da_fama(jogador, jogo):
    ana, bia = jogador('ana'), jogador('bia')
    antes = limites()[0] - timedelta(days=5)
    for h in range(3):
        jogo(ana, quando=antes + timedelta(hours=h), kills=25)
    jogo(bia, quando=antes, kills=40, resultado='Derrota', deaths=35)
    hall = estatisticas.hall_da_fama()
    assert hall['semanas'][0]['mvp']['nick'] == 'ana' and hall['semanas'][0]['pior']['nick'] == 'bia'
    assert hall['recordes'][0]['valor'] == 40
    assert hall['sequencias']['vitorias'][0] == {
        "id_player": ana, "nick": 'ana', "tipo": 'vitorias', "maior": 3, "atual": 3}


def test_desempenho_por_mapa_e_agente(jogador, jogo):
    ana = jogador('ana')
    jogo(ana, mapa='Bind')
    jogo(ana, mapa='Bind', resultado='Derrota')
    jogo(ana, mapa='Lotus', agente='Omen')
    dados = estatisticas.desempenho(ana, 'mes')
    assert [(m['nome'], m['partidas'], m['win_rate']) for m in dados['mapas']] == [('Bind', 2, 50.0), ('Lotus', 1, 100.0)]
    assert {a['nome'] for a in dados['agentes']} == {'Jett', 'Omen'}


def test_destaque_do_dia_exige_um_minimo_de_partidas(jogador, jogo):
    ana = jogador('ana')
    hoje = agora_brt().replace(hour=0, minute=0, second=0, microsecond=0)
    jogo(ana, quando=hoje)
    assert estatisticas.destaque_do_dia(hoje) is None
    jogo(ana, quando=hoje)
    jogo(ana, quando=hoje)
    assert estatisticas.destaque_do_dia(hoje)['nick'] == 'ana'
