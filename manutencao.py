"""Uso das cotas grátis e cópia de segurança do banco."""
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import requests
from sqlalchemy import text

import whatsapp
from banco import conectar, linha
from periodos import agora_brt

NEON = 'https://console.neon.tech/api/v2'
LIMITE_NEON_HORAS = 100
LIMITE_RENDER_HORAS = 750
ALERTA = 0.8

PREFIXO_BACKUP = 'backup-auto-'
DIAS_ENTRE_BACKUPS = 7
BACKUPS_MANTIDOS = 3


# ---------- Horas do Render ----------

class Relogio:
    """Soma o tempo ligado em memória e grava só quando o banco já está acordado."""

    def __init__(self):
        self._desde = time.monotonic()
        self._trava = threading.Lock()

    def gravar(self):
        with self._trava:
            minutos = int((time.monotonic() - self._desde) // 60)
            if not minutos:
                return
            with conectar() as conn:
                conn.execute(text("""
                    INSERT INTO uso_backend (mes, minutos) VALUES (:mes, :min)
                    ON CONFLICT (mes) DO UPDATE SET minutos = uso_backend.minutos + EXCLUDED.minutos
                """), {"mes": datetime.now(timezone.utc).strftime('%Y-%m'), "min": minutos})
            self._desde += minutos * 60


relogio = Relogio()


# ---------- API do Neon (opcional) ----------

def neon_configurado():
    return bool(os.getenv('NEON_API_KEY') and os.getenv('NEON_PROJECT_ID'))


def _neon(metodo, caminho='', **corpo):
    res = requests.request(
        metodo, f"{NEON}/projects/{os.getenv('NEON_PROJECT_ID')}{caminho}", timeout=20,
        headers={"Authorization": f"Bearer {os.getenv('NEON_API_KEY')}", "Accept": "application/json"}, **corpo
    )
    res.raise_for_status()
    return res.json()


def conferir_cotas():
    """Avisa uma vez por mês, por serviço, quando o uso passa de 80%."""
    mes = datetime.now(timezone.utc).strftime('%Y-%m')
    with conectar() as conn:
        uso = linha(conn, "SELECT minutos FROM uso_backend WHERE mes = :m", m=mes)
    usos = [('Render', (uso['minutos'] if uso else 0) / 60, LIMITE_RENDER_HORAS,
             'contando só este backend; o outro serviço da conta divide a mesma cota')]
    if neon_configurado():
        segundos = _neon('GET')['project'].get('compute_time_seconds') or 0
        usos.append(('Neon', segundos / 3600, LIMITE_NEON_HORAS, 'horas de computação do banco'))
    for servico, horas, limite, detalhe in usos:
        if horas < limite * ALERTA:
            continue
        aviso = f"⚠️ *{servico}:* {horas:.0f} de {limite} horas grátis usadas este mês ({detalhe})."
        print(f"[Cota] {aviso}")
        if whatsapp.administrador():
            whatsapp.enviar_uma_vez(f"cota:{servico}:{mes}", whatsapp.administrador(), aviso)


def _data(branch):
    return datetime.fromisoformat(branch['created_at'].replace('Z', '+00:00'))


def fazer_backup():
    """Cria uma cópia semanal do banco como branch do Neon e apaga as automáticas mais antigas."""
    if not neon_configurado():
        return None
    copias = sorted((b for b in _neon('GET', '/branches')['branches'] if b['name'].startswith(PREFIXO_BACKUP)),
                    key=_data)
    if copias and datetime.now(timezone.utc) - _data(copias[-1]) < timedelta(days=DIAS_ENTRE_BACKUPS):
        return None
    nome = PREFIXO_BACKUP + agora_brt().strftime('%Y-%m-%d')
    # Sem `endpoints`, a cópia não liga nenhum banco e não gasta horas
    _neon('POST', '/branches', json={"branch": {"name": nome}})
    for antiga in copias[:max(len(copias) + 1 - BACKUPS_MANTIDOS, 0)]:
        _neon('DELETE', f"/branches/{antiga['id']}")
    return nome
