import os
import sys
from pathlib import Path

os.environ.setdefault('DATABASE', 'postgresql+psycopg://postgres@localhost:5432/teste')
os.environ['CHAVE_API'] = 'chave-de-teste-com-mais-de-32-caracteres'
os.environ['API_KEY'] = 'teste'
sys.path.insert(0, str(Path(__file__).parent.parent))

import pytest
from sqlalchemy import text

import app as aplicacao
import banco
import cache
import contas
import jogadores
import valorant_api

# O banco como estava antes das melhorias, para os testes passarem pela migração.
# Os DEFAULT das colunas obrigatórias só existem aqui, para encurtar os testes
ESQUEMA_ANTIGO = """
DROP SCHEMA public CASCADE; CREATE SCHEMA public;
CREATE TABLE player (
    id_player INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, nick TEXT NOT NULL, player_tag VARCHAR NOT NULL,
    email TEXT NOT NULL DEFAULT 'x' UNIQUE, password TEXT NOT NULL DEFAULT 'x', card_url VARCHAR(255), elo VARCHAR(50) DEFAULT 'Unranked',
    rr INTEGER DEFAULT 0, last_updated TIMESTAMP DEFAULT '2000-01-01'
);
CREATE TABLE stats (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, date {tipo_data}, week INTEGER NOT NULL DEFAULT 0, agent TEXT NOT NULL,
    kills INTEGER NOT NULL DEFAULT 0, deaths INTEGER NOT NULL DEFAULT 0, score INTEGER NOT NULL DEFAULT 0,
    headshot_percent NUMERIC NOT NULL DEFAULT 0,
    class TEXT NOT NULL, match_id TEXT NOT NULL, id_player INTEGER REFERENCES player ON DELETE CASCADE,
    result VARCHAR(50), map VARCHAR(50), enemy_avg_tier NUMERIC DEFAULT 0, UNIQUE (id_player, match_id)
);
"""


@pytest.fixture(params=['TIMESTAMP', 'TEXT'])
def db(request):
    """Banco limpo. A coluna `date` é testada como texto e como data."""
    # O esquema muda entre os testes, e as conexões guardam comandos preparados com os tipos antigos
    banco.engine.dispose()
    assert 'neon.tech' not in os.environ['DATABASE'], 'Os testes apagam o banco; use um banco local.'
    with banco.engine.begin() as conn:
        for comando in ESQUEMA_ANTIGO.format(tipo_data=request.param).split(';'):
            if comando.strip():
                conn.execute(text(comando))
    banco._pronto = False
    cache.limpar()
    jogadores._elos.clear()
    contas._liberadas.clear()
    valorant_api._liberada_em = 0.0
    for limitador in (aplicacao.erros_por_email, aplicacao.erros_por_ip,
                      aplicacao.codigos_por_email, aplicacao.cadastros_por_ip):
        limitador._registros.clear()

    def executar(sql, **parametros):
        with banco.engine.begin() as conn:
            r = conn.execute(text(sql), parametros)
            return [dict(l) for l in r.mappings()] if r.returns_rows else None
    return executar


@pytest.fixture
def jogador(db):
    def criar(nick, **extra):
        dados = {"puuid": None, "tier": None, "rr": None, **extra}
        with banco.conectar():
            pass
        return db("""
            INSERT INTO player (nick, player_tag, email, password, last_updated, puuid, tier, rr, situacao)
            VALUES (:nick, 'BR1', :email, 'x', '2000-01-01', :puuid, :tier, :rr, 'aprovada') RETURNING id_player
        """, nick=nick, email=f"{nick}@x.com", **dados)[0]['id_player']
    return criar


@pytest.fixture
def cliente(db):
    return aplicacao.app.test_client()


@pytest.fixture
def autorizado(cliente):
    import json
    from flask_jwt_extended import create_access_token

    def cabecalho(id_player):
        with aplicacao.app.app_context():
            token = create_access_token(identity=json.dumps({"id_player": id_player, "nick": "a", "tag": "b"}))
        return {"Authorization": f"Bearer {token}"}
    return cabecalho


def partida_bruta(match_id='m1', inicio=1798000000, red=('ana',), blue=('rival',), placar=(13, 7), agente='Waylay'):
    """Imita o JSON da API da HenrikDev."""
    def membro(nome, time):
        return {
            "puuid": f"p-{nome}", "name": nome, "tag": "BR1", "team": time, "character": agente, "currenttier": 15,
            "stats": {"score": 4400, "kills": 20, "deaths": 10, "assists": 5,
                      "headshots": 10, "bodyshots": 25, "legshots": 5},
            "damage_made": 3000, "damage_received": 2500, "assets": {"card": {"wide": f"https://x/{nome}.png"}}
        }
    kill = {"killer_puuid": f"p-{red[0]}", "victim_puuid": f"p-{blue[0]}"}
    volta = {"killer_puuid": f"p-{blue[0]}", "victim_puuid": f"p-{red[0]}"}
    return {
        "metadata": {"matchid": match_id, "game_start": inicio, "map": "Ascent", "rounds_played": sum(placar)},
        "players": {"all_players": [membro(n, 'Red') for n in red] + [membro(n, 'Blue') for n in blue]},
        "teams": {"red": {"rounds_won": placar[0], "has_won": placar[0] > placar[1]},
                  "blue": {"rounds_won": placar[1], "has_won": placar[1] > placar[0]}},
        "kills": [
            {**kill, "round": 0, "kill_time_in_round": 9000}, {**volta, "round": 0, "kill_time_in_round": 20000},
            {**volta, "round": 1, "kill_time_in_round": 5000}, {**kill, "round": 2, "kill_time_in_round": 1000}
        ]
    }


def historico_bruto(nome='ana', tier=15, ids=('m1',), nick=None):
    return {
        "account": {"puuid": f"p-{nome}", "name": nick or nome, "tag": "BR1"},
        "history": [{"match_id": m, "date": f"2026-12-23T0{i}:00:00Z", "tier": {"id": tier, "name": f"Tier {tier}"},
                     "rr": 40, "last_change": 18, "elo": 1240} for i, m in enumerate(reversed(ids))][::-1]
    }
