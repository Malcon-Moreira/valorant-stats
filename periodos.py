"""Semanas, meses e dias no horário de Brasília."""
from datetime import datetime, timedelta, timezone

BRT = timezone(timedelta(hours=-3))
FORMATO = '%Y-%m-%d'


def agora_brt():
    """Horário de Brasília sem fuso, no mesmo formato das datas gravadas no banco."""
    return datetime.now(BRT).replace(tzinfo=None)


def semana_atual():
    hoje = agora_brt()
    return (hoje - timedelta(days=hoje.weekday())).strftime(FORMATO)


def mes_atual():
    return agora_brt().replace(day=1).strftime(FORMATO)


def ler_data(texto):
    """Converte 'AAAA-MM-DD'; levanta ValueError se for inválida."""
    return datetime.strptime(texto, FORMATO)


def limites(periodo='week', referencia=None):
    """Devolve (início, fim) da semana ou do mês; o fim não faz parte do período."""
    if periodo == 'month':
        inicio = ler_data(referencia or mes_atual()).replace(day=1)
        return inicio, (inicio + timedelta(days=32)).replace(day=1)
    inicio = ler_data(referencia or semana_atual())
    # Qualquer dia da semana serve de referência
    inicio -= timedelta(days=inicio.weekday())
    return inicio, inicio + timedelta(days=7)


def anterior(periodo, inicio):
    """Início do período imediatamente anterior."""
    if periodo == 'month':
        return (inicio - timedelta(days=1)).replace(day=1)
    return inicio - timedelta(days=7)
