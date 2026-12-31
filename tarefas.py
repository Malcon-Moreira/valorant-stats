"""Tarefas que o próprio backend executa, sem depender de um agendador externo."""
import os
import threading
import time
from datetime import timedelta

import requests

import manutencao
import resumo
import whatsapp
from periodos import agora_brt
from sincronizacao import completar_partidas, corrigir_classes, sincronizar_desatualizados

# O Render dorme após 15 min sem visitas. As 750 horas grátis do mês são divididas
# entre todos os serviços da conta, por isso ele não fica acordado o dia inteiro.
# A janela atravessa a meia-noite porque o grupo usa o site de madrugada.
HORA_ACORDAR = 14
HORA_DORMIR = 3
INTERVALO_SEGUNDOS = 600

# Rede de segurança para dias sem visitas: a API só devolve as 10 últimas partidas
INTERVALO_SYNC_SEGUNDOS = 6 * 3600
INTERVALO_MANUTENCAO_SEGUNDOS = 24 * 3600

HORA_MENSAGENS = 8
MAX_TENTATIVAS_POR_DIA = 3


def dentro_da_janela(hora):
    return hora >= HORA_ACORDAR or hora < HORA_DORMIR


def avisar_subidas(subidas):
    for subida in subidas:
        try:
            resumo.enviar_subida(subida)
        except Exception as e:
            print(f"[Tarefas] Subida de elo não avisada: {type(e).__name__}")


class Tarefas:
    def __init__(self):
        self.proximo_sync = 0.0
        self.proxima_manutencao = 0.0
        self.concluidas = set()
        self.tentativas = {}

    def executar(self, agora):
        """Uma rodada; `agora` é o horário de Brasília."""
        # O ping vem primeiro para que uma falha nas outras tarefas não deixe o Render dormir
        if dentro_da_janela(agora.hour):
            self._tentar(self._manter_acordado)
            self._tentar(self._sincronizar)
        if agora.hour >= HORA_MENSAGENS:
            self._tentar(self._mensagens, agora)
        self._tentar(self._manutencao)

    @staticmethod
    def _tentar(tarefa, *args):
        try:
            tarefa(*args)
        except Exception as e:
            # Só a primeira linha: os erros do banco são longos e repetem o endereço do servidor
            print(f"[Tarefas] Erro em {tarefa.__name__}: {type(e).__name__}: {str(e).splitlines()[0] if str(e) else ''}")

    def _manter_acordado(self):
        # Só visitas pelo endereço público contam para o Render; /health não usa o banco
        url = os.getenv('RENDER_EXTERNAL_URL')
        if url:
            requests.get(f"{url}/health", timeout=30)

    def _sincronizar(self):
        if time.monotonic() < self.proximo_sync:
            return
        # Se der erro (por exemplo, banco fora do ar), tenta de novo em meia hora
        self.proximo_sync = time.monotonic() + 1800
        resultado = sincronizar_desatualizados(limite_segundos=240, pausa=3)
        print(f"[Tarefas] Sync: {resultado['status']}, restam {resultado['restantes']}")
        avisar_subidas(resultado['subidas'])
        # A API limita as chamadas por minuto; continua a fila na próxima rodada
        if resultado['status'] == 'rate_limit' or resultado['restantes']:
            self.proximo_sync = 0.0
            return
        corrigir_classes()
        completar_partidas()
        manutencao.relogio.gravar()
        self.proximo_sync = time.monotonic() + INTERVALO_SYNC_SEGUNDOS

    def _mensagens(self, agora):
        for periodo in ('week', 'month'):
            chave = resumo.periodo_encerrado(periodo)[0]
            # O mês só interessa nos primeiros dias; a semana pode sair até o domingo seguinte
            if periodo == 'week' or agora.day <= 7:
                self._uma_vez(chave, agora, lambda p=periodo: resumo.enviar_placar(p))
        if agora.hour >= HORA_ACORDAR:
            self._uma_vez(f"dia:{agora - timedelta(days=1):%Y-%m-%d}", agora, resumo.enviar_destaque_do_dia)

    def _uma_vez(self, chave, agora, enviar):
        """Tenta até conseguir, no máximo 3 vezes por dia. A memória evita acordar o banco à toa."""
        contador = (chave, agora.date())
        if chave in self.concluidas or self.tentativas.get(contador, 0) >= MAX_TENTATIVAS_POR_DIA:
            return
        self.tentativas = {c: n for c, n in self.tentativas.items() if c[1] == agora.date()}
        self.tentativas[contador] = self.tentativas.get(contador, 0) + 1
        try:
            if not whatsapp.ja_enviada(chave):
                # Garante que as últimas partidas do período entrem na mensagem
                sincronizado = sincronizar_desatualizados(limite_segundos=240, pausa=3)
                avisar_subidas(sincronizado['subidas'])
                if sincronizado['restantes'] and self.tentativas[contador] < MAX_TENTATIVAS_POR_DIA:
                    return
                completar_partidas()
                print(f"[Tarefas] {chave}: {'enviado' if enviar() else 'nada a enviar'}")
            self.concluidas.add(chave)
        except whatsapp.NaoEnviada as e:
            print(f"[Tarefas] {chave} não enviado: {e}")

    def _manutencao(self):
        if time.monotonic() < self.proxima_manutencao:
            return
        self.proxima_manutencao = time.monotonic() + INTERVALO_MANUTENCAO_SEGUNDOS
        self._tentar(manutencao.conferir_cotas)
        copia = manutencao.fazer_backup()
        if copia:
            print(f"[Tarefas] Cópia do banco criada: {copia}")


def _loop():
    tarefas = Tarefas()
    time.sleep(20)
    while True:
        tarefas.executar(agora_brt())
        time.sleep(INTERVALO_SEGUNDOS)


def iniciar_tarefas():
    threading.Thread(target=_loop, name='tarefas', daemon=True).start()
