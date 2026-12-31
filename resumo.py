"""Textos enviados ao grupo do WhatsApp: semana, mês, dia e subidas de elo."""
from datetime import timedelta

import estatisticas
import whatsapp
from agentes import CLASSES
from imagem import gerar_imagem_leaderboard
from periodos import FORMATO, agora_brt, anterior, limites

MESES = ('janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto',
         'setembro', 'outubro', 'novembro', 'dezembro')


def _texto_placar(titulo, rotulo, dados):
    hl = dados['highlights']
    linhas = [
        f"🏆 *{titulo}* ({rotulo})\n",
        f"👑 *MVP:* {hl['mvp']['nick']} ({hl['mvp']['rating']} pts | K/D {hl['mvp']['kd']})",
        f"👎 *Fracassado:* {hl['worst']['nick']} ({hl['worst']['rating']} pts | K/D {hl['worst']['kd']})",
        f"🔫 *Kills/jogo:* {hl['top_kills']['nick']} ({hl['top_kills']['media_kills']})",
        f"🎯 *HS%:* {hl['top_hs']['nick']} ({hl['top_hs']['hs_medio']}%)",
        f"💀 *Mais mortes:* {hl['most_deaths']['nick']} ({hl['most_deaths']['total_deaths']})",
        f"🥇 *Mais vitórias:* {hl['most_wins']['nick']} ({hl['most_wins']['vitorias']})\n"
    ]
    melhores = dados['best_by_class']
    if melhores:
        linhas.append("🎭 *Melhores por Classe:*")
        linhas += [f"• *{c}:* {melhores[c]['nick']} ({melhores[c]['rating']} pts)" for c in CLASSES if c in melhores]
    return "\n".join(linhas)


def periodo_encerrado(periodo):
    """(chave de envio, início, fim) da última semana ou do último mês completo."""
    inicio = anterior(periodo, limites(periodo)[0])
    nome = 'mes' if periodo == 'month' else 'semana'
    return f"{nome}:{inicio.strftime(FORMATO)}", inicio, limites(periodo, inicio.strftime(FORMATO))[1]


def enviar_placar(periodo):
    """Envia o placar do período encerrado. Devolve False se não havia o que enviar."""
    chave, inicio, fim = periodo_encerrado(periodo)
    dados = estatisticas.leaderboard(periodo, inicio.strftime(FORMATO))
    if not dados['ranking']:
        return False
    mensal = periodo == 'month'
    if mensal:
        rotulo = f"{MESES[inicio.month - 1]} de {inicio.year}"
    else:
        rotulo = f"{inicio.strftime('%d/%m')} a {(fim - timedelta(days=1)).strftime('%d/%m')}"
    texto = _texto_placar(f"RESUMO {'MENSAL' if mensal else 'SEMANAL'} - VALOSTATS", rotulo, dados)
    return whatsapp.enviar_uma_vez(
        chave, whatsapp.grupo(), texto, gerar_imagem_leaderboard(dados, rotulo, mensal))


def enviar_destaque_do_dia():
    ontem = agora_brt().replace(hour=0, minute=0, second=0, microsecond=0) - timedelta(days=1)
    melhor = estatisticas.destaque_do_dia(ontem)
    if not melhor:
        return False
    partidas = f"{melhor['partidas']} partida{'s' if melhor['partidas'] > 1 else ''}"
    return whatsapp.enviar_uma_vez(
        f"dia:{ontem.strftime(FORMATO)}", whatsapp.grupo(),
        f"⭐ *Destaque de ontem ({ontem.strftime('%d/%m')}):* {melhor['nick']}\n"
        f"{partidas}, {melhor['vitorias']} vitória{'s' if melhor['vitorias'] != 1 else ''}, "
        f"K/D {melhor['kd']} e {melhor['media_kills']} kills por jogo."
    )


def enviar_subida(subida):
    return whatsapp.enviar_uma_vez(
        f"elo:{subida['id_player']}:{subida['match_id']}", whatsapp.grupo(),
        f"🚀 *{subida['nick']}* subiu para *{subida['tier_nome']}*!"
    )
