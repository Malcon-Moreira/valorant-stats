"""Resumo semanal enviado ao grupo do WhatsApp pela Green-API."""
import os
from datetime import datetime, timedelta

import requests

from models import (
    gerar_imagem_leaderboard, get_current_week_start, get_leaderboard, liberar_resumo, reservar_resumo
)


def enviar_resumo_semanal():
    """Envia o resumo da semana passada, no máximo uma vez. Devolve (resultado, código HTTP)."""
    segunda_atual = datetime.strptime(get_current_week_start(), '%Y-%m-%d')
    segunda_passada_dt = segunda_atual - timedelta(days=7)
    domingo_passado_dt = segunda_atual - timedelta(days=1)

    semana_passada_str = segunda_passada_dt.strftime('%Y-%m-%d')
    periodo_fmt = f"{segunda_passada_dt.strftime('%d/%m')} a {domingo_passado_dt.strftime('%d/%m')}"

    dados = get_leaderboard(week_start=semana_passada_str, period='week')

    if not dados.get('highlights') or not dados.get('ranking'):
        return {
            "status": "ignorado",
            "msg": f"Nenhuma partida registrada na semana {periodo_fmt}."
        }, 200

    hl = dados['highlights']
    best_class = dados.get('best_by_class', {})

    linhas = [
        f"🏆 *RESUMO SEMANAL - VALOSTATS* ({periodo_fmt})\n",
        f"👑 *MVP:* {hl['mvp']['nick']} ({hl['mvp']['rating']} pts | K/D {hl['mvp']['kd']})",
        f"👎 *Fracassado:* {hl['worst']['nick']} ({hl['worst']['rating']} pts | K/D {hl['worst']['kd']})",
        f"🔫 *Kills/jogo:* {hl['top_kills']['nick']} ({hl['top_kills']['media_kills']})",
        f"🎯 *HS%:* {hl['top_hs']['nick']} ({hl['top_hs']['hs_medio']}%)",
        f"💀 *Mais mortes:* {hl['most_deaths']['nick']} ({hl['most_deaths']['total_deaths']})",
        f"🥇 *Mais vitórias:* {hl['most_wins']['nick']} ({hl['most_wins']['vitorias']})\n"
    ]

    if best_class:
        linhas.append("🎭 *Melhores por Classe:*")
        for role in ['Duelist', 'Initiator', 'Controller', 'Sentinel']:
            if role in best_class:
                p = best_class[role]
                linhas.append(f"• *{role}:* {p['nick']} ({p['rating']} pts)")

    mensagem = "\n".join(linhas)[:1020]
    img_buffer = gerar_imagem_leaderboard(dados, periodo_fmt)

    media_url = os.getenv('GREEN_API_MEDIA_URL') or os.getenv('GREEN_API_URL')
    id_instance = os.getenv('GREEN_API_ID')
    api_token = os.getenv('GREEN_API_TOKEN')
    group_id = os.getenv('WHATSAPP_GROUP_ID')

    if not all([media_url, id_instance, api_token, group_id]):
        return {"erro": "Variáveis da Green-API não configuradas no Render."}, 500

    url_envio = f"{media_url}/waInstance{id_instance}/sendFileByUpload/{api_token}"
    data_payload = {
        "chatId": group_id,
        "caption": mensagem
    }
    files_payload = {
        "file": ("placar_semanal.png", img_buffer, "image/png")
    }

    if not reservar_resumo(semana_passada_str):
        return {"status": "ja_enviado", "msg": f"O resumo de {periodo_fmt} já foi enviado."}, 200

    try:
        res = requests.post(url_envio, data=data_payload, files=files_payload, timeout=20)
    except requests.exceptions.ReadTimeout:
        # A mensagem pode ter saído; melhor não arriscar um envio repetido
        return {"status": "erro", "motivo": "A Green-API não respondeu a tempo."}, 500
    except Exception as e:
        liberar_resumo(semana_passada_str)
        return {"status": "erro", "motivo": str(e)}, 500

    if res.status_code != 200:
        liberar_resumo(semana_passada_str)
        return {"status": "erro", "detalhe": res.text}, res.status_code
    return {"status": "sucesso", "msg": "Imagem e resumo enviados no WhatsApp!"}, 200
