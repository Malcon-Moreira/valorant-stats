"""Cliente da API da HenrikDev."""
import os
import time
from urllib.parse import quote

import requests

BASE = 'https://api.henrikdev.xyz/valorant'
REGIAO = 'na'
PLATAFORMA = 'pc'

_liberada_em = 0.0


class LimiteAtingido(Exception):
    """A API pediu para esperar (429)."""


class ApiIndisponivel(Exception):
    """A API falhou ou não respondeu."""


def _segundos_de_espera(res):
    for cabecalho in ('Retry-After', 'X-RateLimit-Reset'):
        try:
            return min(max(float(res.headers[cabecalho]), 1), 600)
        except (KeyError, ValueError):
            continue
    return 60


def pedir(caminho, timeout=15, **parametros):
    """Devolve o campo `data`, ou None se a API responder que não existe (404)."""
    global _liberada_em
    if time.monotonic() < _liberada_em:
        raise LimiteAtingido()
    try:
        res = requests.get(
            f"{BASE}/{caminho}", params=parametros, timeout=timeout,
            headers={"Authorization": os.getenv('API_KEY') or ''}
        )
        if res.status_code == 429:
            _liberada_em = time.monotonic() + _segundos_de_espera(res)
            raise LimiteAtingido()
        if res.status_code == 404:
            return None
        if res.status_code != 200:
            raise ApiIndisponivel(f"HTTP {res.status_code} em {caminho.split('/')[1]}")
        return res.json().get('data')
    except (requests.RequestException, ValueError) as e:
        raise ApiIndisponivel(type(e).__name__) from e


def _nome(nick, tag):
    return f"{quote(nick.strip(), safe='')}/{quote(tag.strip().lstrip('#'), safe='')}"


def conta(nick, tag):
    return pedir(f"v1/account/{_nome(nick, tag)}", timeout=10)


def ultimas_partidas(jogador, quantidade=10):
    if jogador.get('puuid'):
        caminho = f"v3/by-puuid/matches/{REGIAO}/{jogador['puuid']}"
    else:
        caminho = f"v3/matches/{REGIAO}/{_nome(jogador['nick'], jogador['tag'])}"
    return pedir(caminho, mode='competitive', size=quantidade) or []


def partida(match_id):
    return pedir(f"v2/match/{quote(match_id, safe='')}")


def historico_rr(jogador):
    """Últimas competitivas com o RR de cada uma, mais o nick atual da conta."""
    if jogador.get('puuid'):
        caminho = f"v2/by-puuid/mmr-history/{REGIAO}/{PLATAFORMA}/{jogador['puuid']}"
    else:
        caminho = f"v2/mmr-history/{REGIAO}/{PLATAFORMA}/{_nome(jogador['nick'], jogador['tag'])}"
    return pedir(caminho)


def elo_atual(jogador):
    if jogador.get('puuid'):
        caminho = f"v2/by-puuid/mmr/{REGIAO}/{jogador['puuid']}"
    else:
        caminho = f"v2/mmr/{REGIAO}/{_nome(jogador['nick'], jogador['tag'])}"
    dados = pedir(caminho, timeout=10)
    if not dados:
        return None
    atual = dados.get('current_data') or dados
    return {
        "tier": atual.get('currenttier') or 0,
        "tier_name": atual.get('currenttierpatched') or 'Unranked',
        "rr": atual.get('ranking_in_tier') or 0
    }
