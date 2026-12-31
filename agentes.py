"""Classe de cada agente. Agentes novos são consultados em valorant-api.com."""
import time

import requests

_POR_CLASSE = {
    'Duelist': ('Jett', 'Reyna', 'Raze', 'Phoenix', 'Yoru', 'Neon', 'Iso', 'Waylay', 'Hush'),
    'Initiator': ('Sova', 'Breach', 'Skye', 'KAY/O', 'Fade', 'Gekko', 'Tejo'),
    'Controller': ('Omen', 'Brimstone', 'Viper', 'Astra', 'Harbor', 'Clove', 'Miks'),
    'Sentinel': ('Sage', 'Cypher', 'Killjoy', 'Chamber', 'Deadlock', 'Vyse', 'Veto'),
}
CLASSES = tuple(_POR_CLASSE)
CLASSES_CONHECIDAS = {agente: classe for classe, agentes in _POR_CLASSE.items() for agente in agentes}

_consultadas = {}
_proxima_consulta = 0.0


def classe_do_agente(agente):
    global _proxima_consulta
    if agente in CLASSES_CONHECIDAS:
        return CLASSES_CONHECIDAS[agente]
    if agente not in _consultadas and time.monotonic() >= _proxima_consulta:
        _proxima_consulta = time.monotonic() + 3600
        try:
            res = requests.get(
                'https://valorant-api.com/v1/agents',
                params={'isPlayableCharacter': 'true', 'language': 'en-US'}, timeout=8
            )
            res.raise_for_status()
            for item in res.json().get('data') or []:
                classe = (item.get('role') or {}).get('displayName')
                if classe in CLASSES:
                    _consultadas[item['displayName']] = classe
        except (requests.RequestException, ValueError) as e:
            print(f"[Agentes] Não foi possível consultar as classes: {e}")
    return _consultadas.get(agente, 'Unknown')
