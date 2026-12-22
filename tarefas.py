"""Tarefas que o próprio backend executa, sem depender de um agendador externo."""
import os
import threading
import time
from datetime import datetime, timedelta, timezone

import requests

from models import sincronizar_desatualizados
from resumo import enviar_resumo_semanal

BRT = timezone(timedelta(hours=-3))

# O Render dorme após 15 min sem visitas. As 750 horas grátis do mês são divididas
# entre todos os serviços da conta, por isso ele não fica acordado o dia inteiro.
HORA_ACORDAR = 11
HORA_DORMIR = 24
INTERVALO_SEGUNDOS = 600

# Rede de segurança para dias sem visitas: a API só devolve as 10 últimas partidas
INTERVALO_SYNC_SEGUNDOS = 6 * 3600

HORA_RESUMO = 8
MAX_TENTATIVAS_RESUMO = 3


class Tarefas:
    def __init__(self):
        self.ultimo_sync = None
        self.dia_resumo = None
        self.tentativas_resumo = 0

    def executar(self, agora):
        """Uma rodada; `agora` é o horário de Brasília."""
        # O ping vem primeiro para que uma falha nas outras tarefas não deixe o Render dormir
        if HORA_ACORDAR <= agora.hour < HORA_DORMIR:
            self._tentar(self._manter_acordado)
            self._tentar(self._sincronizar)
        if agora.weekday() == 0 and agora.hour >= HORA_RESUMO:
            self._tentar(self._resumo, agora.date())

    @staticmethod
    def _tentar(tarefa, *args):
        try:
            tarefa(*args)
        except Exception as e:
            print(f"[Tarefas] Erro em {tarefa.__name__}: {e}")

    def _manter_acordado(self):
        # Só visitas pelo endereço público contam para o Render; /health não usa o banco
        url = os.getenv('RENDER_EXTERNAL_URL')
        if url:
            requests.get(f"{url}/health", timeout=30)

    def _sincronizar(self):
        if self.ultimo_sync and time.monotonic() - self.ultimo_sync < INTERVALO_SYNC_SEGUNDOS:
            return
        self.ultimo_sync = time.monotonic()
        resultado = sincronizar_desatualizados(limite_segundos=180, pausa=1.5)
        print(f"[Tarefas] Sync: {resultado['status']}, restam {resultado['restantes']}")
        # A API limita as chamadas por minuto; continua a fila na próxima rodada
        if resultado['status'] == 'rate_limit':
            self.ultimo_sync = None

    def _resumo(self, dia):
        if self.dia_resumo != dia:
            self.dia_resumo = dia
            self.tentativas_resumo = 0
        if self.tentativas_resumo >= MAX_TENTATIVAS_RESUMO:
            return
        self.tentativas_resumo += 1
        # Garante que as partidas de domingo à noite entrem no resumo
        sincronizar_desatualizados(limite_segundos=180, pausa=1.5)
        resultado, _ = enviar_resumo_semanal()
        print(f"[Tarefas] Resumo semanal: {resultado.get('status', 'erro')}")
        if resultado.get('status') in ('sucesso', 'ja_enviado', 'ignorado'):
            self.tentativas_resumo = MAX_TENTATIVAS_RESUMO


def _loop():
    tarefas = Tarefas()
    time.sleep(20)
    while True:
        tarefas.executar(datetime.now(BRT))
        time.sleep(INTERVALO_SEGUNDOS)


def iniciar_tarefas():
    threading.Thread(target=_loop, name='tarefas', daemon=True).start()
