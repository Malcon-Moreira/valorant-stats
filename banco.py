"""Conexão com o Postgres (Neon) e criação das tabelas e colunas que o app usa."""
import os
import threading
from contextlib import contextmanager
from decimal import Decimal

from dotenv import load_dotenv
from sqlalchemy import create_engine, text

from agentes import CLASSES_CONHECIDAS

load_dotenv()

# pool_recycle: descarta conexões antes de o Neon suspender o banco por inatividade (5 min).
engine = create_engine(os.getenv('DATABASE'), pool_pre_ping=True, pool_recycle=240)

VERSAO_ESQUEMA = 2

# Só acrescenta: nenhuma coluna ou linha existente é apagada
MIGRACAO = """
CREATE TABLE IF NOT EXISTS esquema (versao INTEGER PRIMARY KEY, aplicado_em TIMESTAMPTZ NOT NULL DEFAULT NOW());

ALTER TABLE player
    ADD COLUMN IF NOT EXISTS puuid TEXT,
    ADD COLUMN IF NOT EXISTS tier INTEGER,
    ADD COLUMN IF NOT EXISTS tier_nome TEXT,
    ADD COLUMN IF NOT EXISTS rr INTEGER;

ALTER TABLE stats
    ADD COLUMN IF NOT EXISTS assists INTEGER,
    ADD COLUMN IF NOT EXISTS damage INTEGER,
    ADD COLUMN IF NOT EXISTS damage_received INTEGER,
    ADD COLUMN IF NOT EXISTS rounds INTEGER,
    ADD COLUMN IF NOT EXISTS first_bloods INTEGER,
    ADD COLUMN IF NOT EXISTS first_deaths INTEGER;
CREATE INDEX IF NOT EXISTS stats_match_id_idx ON stats (match_id);

-- Placar completo, com os 10 jogadores
CREATE TABLE IF NOT EXISTS partida (
    match_id TEXT PRIMARY KEY,
    inicio TIMESTAMP NOT NULL,
    mapa TEXT,
    rodadas INTEGER,
    rodadas_red INTEGER,
    rodadas_blue INTEGER,
    jogadores JSONB NOT NULL
);

-- Partidas que ainda precisam ser buscadas uma a uma
CREATE TABLE IF NOT EXISTS partida_pendente (
    match_id TEXT PRIMARY KEY,
    tentativas INTEGER NOT NULL DEFAULT 0,
    criada_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rr_historico (
    id_player INTEGER NOT NULL,
    match_id TEXT NOT NULL,
    data TIMESTAMP NOT NULL,
    tier INTEGER,
    tier_nome TEXT,
    rr INTEGER,
    mudanca INTEGER,
    elo INTEGER,
    PRIMARY KEY (id_player, match_id)
);

-- Mensagens já enviadas no WhatsApp, para nunca repetir
CREATE TABLE IF NOT EXISTS envio (chave TEXT PRIMARY KEY, enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW());
CREATE TABLE IF NOT EXISTS resumo_semanal (semana VARCHAR(10) PRIMARY KEY, enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW());
INSERT INTO envio (chave, enviado_em)
    SELECT 'semana:' || semana, enviado_em FROM resumo_semanal ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS uso_backend (mes TEXT PRIMARY KEY, minutos INTEGER NOT NULL DEFAULT 0);

CREATE TABLE IF NOT EXISTS codigo_senha (
    id_player INTEGER PRIMARY KEY,
    codigo_hash TEXT NOT NULL,
    expira_em TIMESTAMPTZ NOT NULL,
    tentativas INTEGER NOT NULL DEFAULT 0
);

-- Quem já tinha conta continua com acesso, e as novas nascem pendentes
ALTER TABLE player
    ADD COLUMN IF NOT EXISTS situacao TEXT NOT NULL DEFAULT 'aprovada',
    ADD COLUMN IF NOT EXISTS admin BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS pedido_em TIMESTAMPTZ;
ALTER TABLE player ALTER COLUMN situacao SET DEFAULT 'pendente';

-- No máximo um admin
CREATE UNIQUE INDEX IF NOT EXISTS player_admin_unico ON player (admin) WHERE admin;
"""

_trava = threading.Lock()
_pronto = False


def _garantir_esquema():
    global _pronto
    if _pronto:
        return
    with _trava:
        if _pronto:
            return
        with engine.begin() as conn:
            existe = conn.execute(text("SELECT to_regclass('esquema') IS NOT NULL")).scalar()
            versao = conn.execute(text("SELECT MAX(versao) FROM esquema")).scalar() if existe else None
            if (versao or 0) < VERSAO_ESQUEMA:
                conn.execute(text("SET LOCAL lock_timeout = '10s'"))
                conn.execute(text("SELECT pg_advisory_xact_lock(726354)"))
                for comando in MIGRACAO.split(';'):
                    if comando.strip():
                        conn.execute(text(comando))
                # Agentes lançados depois da lista antiga ficaram gravados sem classe
                conn.execute(
                    text("UPDATE stats SET class = :classe WHERE agent = :agente AND class = 'Unknown'"),
                    [{"agente": a, "classe": c} for a, c in CLASSES_CONHECIDAS.items()]
                )
                conn.execute(
                    text("INSERT INTO esquema (versao) VALUES (:v) ON CONFLICT DO NOTHING"), {"v": VERSAO_ESQUEMA}
                )
        _pronto = True


@contextmanager
def conectar():
    """Abre uma transação: confirma no fim ou desfaz tudo se houver erro."""
    _garantir_esquema()
    with engine.begin() as conn:
        yield conn


def _simples(valor):
    return float(valor) if isinstance(valor, Decimal) else valor


def linhas(conn, sql, **parametros):
    """Executa um SELECT e devolve uma lista de dicionários."""
    resultado = conn.execute(text(sql), parametros)
    return [{k: _simples(v) for k, v in linha.items()} for linha in resultado.mappings()]


def linha(conn, sql, **parametros):
    encontradas = linhas(conn, sql, **parametros)
    return encontradas[0] if encontradas else None
