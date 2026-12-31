from datetime import datetime, timedelta, timezone

import pytest

import manutencao
import resumo
import tarefas
import whatsapp
from periodos import agora_brt


@pytest.fixture
def grupo(monkeypatch):
    enviadas = []
    for nome, valor in (('GREEN_API_URL', 'https://x'), ('GREEN_API_ID', '1'), ('GREEN_API_TOKEN', 't'),
                        ('WHATSAPP_GROUP_ID', 'g'), ('WHATSAPP_ADMIN_ID', 'adm')):
        monkeypatch.setenv(nome, valor)
    monkeypatch.setattr(whatsapp, '_postar', lambda url, **corpo: enviadas.append((url, corpo)))
    monkeypatch.setattr(tarefas, 'sincronizar_desatualizados', lambda **k: {"status": 'ok', "restantes": 0, "subidas": []})
    monkeypatch.setattr(tarefas, 'completar_partidas', lambda: 0)
    return enviadas


def _partida(db, id_player, quando, m):
    db("""INSERT INTO stats (id_player, date, agent, class, kills, deaths, score, headshot_percent, match_id, result, map)
          VALUES (:id, :q, 'Jett', 'Duelist', 20, 10, 4000, 20, :m, 'Vitória', 'Bind')""",
       id=id_player, q=quando.strftime('%Y-%m-%d %H:%M:%S'), m=m)


@pytest.mark.parametrize('hora, ligado', [(13, False), (14, True), (23, True), (0, True), (2, True), (3, False)])
def test_janela_atravessa_a_meia_noite(hora, ligado):
    assert tarefas.dentro_da_janela(hora) is ligado


def test_resumo_da_semana_sai_uma_vez_e_em_qualquer_dia(db, jogador, grupo):
    ana = jogador('ana')
    agora = agora_brt()
    _partida(db, ana, agora - timedelta(days=agora.weekday() + 1), 'm1')
    quarta = datetime(2026, 12, 30, 9)
    t = tarefas.Tarefas()
    t._mensagens(quarta.replace(day=30))
    assert len(grupo) == 1 and 'RESUMO SEMANAL' in grupo[0][1]['data']['caption']
    t._mensagens(quarta)
    tarefas.Tarefas()._mensagens(quarta)
    assert len(grupo) == 1


def test_falha_no_envio_permite_tentar_de_novo(db, jogador, grupo, monkeypatch):
    ana = jogador('ana')
    agora = agora_brt()
    _partida(db, ana, agora - timedelta(days=agora.weekday() + 1), 'm1')

    def falhar(url, **corpo):
        raise whatsapp.NaoEnviada('HTTP 500')
    monkeypatch.setattr(whatsapp, '_postar', falhar)
    t, dia = tarefas.Tarefas(), datetime(2026, 12, 30, 9)
    for _ in range(5):
        t._mensagens(dia)
    assert db("SELECT * FROM envio") == []
    monkeypatch.setattr(whatsapp, '_postar', lambda url, **corpo: grupo.append((url, corpo)))
    t._mensagens(dia)
    assert grupo == []  # 3 tentativas por dia
    t._mensagens(dia + timedelta(days=1))
    assert len(grupo) == 1


def test_resumo_enviado_antes_da_migracao_nao_se_repete(db):
    db("CREATE TABLE resumo_semanal (semana VARCHAR(10) PRIMARY KEY, enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW())")
    db("INSERT INTO resumo_semanal (semana) VALUES ('2026-12-14')")
    assert whatsapp.ja_enviada('semana:2026-12-14') and not whatsapp.ja_enviada('semana:2026-12-21')


def test_placar_mensal_e_subida(db, jogador, grupo):
    ana = jogador('ana')
    _partida(db, ana, agora_brt().replace(day=1) - timedelta(days=1), 'm1')
    assert resumo.enviar_placar('month') is True
    assert 'RESUMO MENSAL' in grupo[0][1]['data']['caption']
    subida = {"id_player": ana, "nick": 'ana', "tier_nome": 'Gold 1', "match_id": 'm1'}
    assert resumo.enviar_subida(subida) is True and resumo.enviar_subida(subida) is False


def test_aviso_de_cota(db, grupo, monkeypatch):
    whatsapp.ja_enviada('x')
    mes = datetime.now(timezone.utc).strftime('%Y-%m')
    db("INSERT INTO uso_backend VALUES (:m, 610 * 60)", m=mes)
    manutencao.conferir_cotas()
    manutencao.conferir_cotas()
    assert len(grupo) == 1 and '610 de 750' in grupo[0][1]['json']['message']


def test_backup_semanal(monkeypatch):
    agora = datetime.now(timezone.utc)
    branches = [{"id": f"b{d}", "name": f"backup-auto-{d}", "created_at": (agora - timedelta(days=d)).isoformat()}
                for d in (28, 21, 14, 8)] + [{"id": "main", "name": "production", "created_at": agora.isoformat()}]
    chamadas = []

    def neon(metodo, caminho='', **corpo):
        chamadas.append((metodo, caminho))
        return {"branches": branches}
    monkeypatch.setattr(manutencao, '_neon', neon)
    assert manutencao.fazer_backup() is None and not chamadas
    monkeypatch.setenv('NEON_API_KEY', 'k')
    monkeypatch.setenv('NEON_PROJECT_ID', 'p')
    assert manutencao.fazer_backup().startswith('backup-auto-')
    assert chamadas[1:] == [('POST', '/branches'), ('DELETE', '/branches/b28'), ('DELETE', '/branches/b21')]
