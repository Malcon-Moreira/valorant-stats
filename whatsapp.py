"""Mensagens no WhatsApp pela Green-API, cada uma enviada no máximo uma vez."""
import os

import requests
from sqlalchemy import text

from banco import conectar, linha


class NaoEnviada(Exception):
    """A mensagem com certeza não saiu; pode ser tentada de novo."""


def grupo():
    return os.getenv('WHATSAPP_GROUP_ID')


def administrador():
    """Conversa que recebe avisos técnicos, como o de cota (opcional)."""
    return os.getenv('WHATSAPP_ADMIN_ID')


def _url(metodo, midia=False):
    base = (midia and os.getenv('GREEN_API_MEDIA_URL')) or os.getenv('GREEN_API_URL')
    instancia, token = os.getenv('GREEN_API_ID'), os.getenv('GREEN_API_TOKEN')
    if not all([base, instancia, token]):
        raise NaoEnviada("Variáveis da Green-API não configuradas no Render.")
    return f"{base.rstrip('/')}/waInstance{instancia}/{metodo}/{token}"


def _postar(url, **corpo):
    try:
        res = requests.post(url, timeout=20, **corpo)
    except requests.exceptions.ReadTimeout:
        # A mensagem pode ter saído; melhor não arriscar um envio repetido
        print("[WhatsApp] A Green-API não respondeu a tempo.")
        return
    except requests.RequestException as e:
        # O texto do erro traz a URL com o token, por isso só o tipo é registrado
        raise NaoEnviada(type(e).__name__) from None
    if res.status_code != 200:
        raise NaoEnviada(f"HTTP {res.status_code}")


def ja_enviada(chave):
    with conectar() as conn:
        return linha(conn, "SELECT 1 AS um FROM envio WHERE chave = :c", c=chave) is not None


def enviar_uma_vez(chave, destino, mensagem, imagem=None):
    """Devolve False se a mensagem já tinha sido enviada. Levanta NaoEnviada se falhar."""
    if not destino:
        raise NaoEnviada("Destino não configurado.")
    with conectar() as conn:
        nova = conn.execute(
            text("INSERT INTO envio (chave) VALUES (:c) ON CONFLICT DO NOTHING"), {"c": chave}
        ).rowcount == 1
    if not nova:
        return False
    try:
        if imagem:
            _postar(_url('sendFileByUpload', midia=True), data={"chatId": destino, "caption": mensagem[:1020]},
                    files={"file": ("placar.png", imagem, "image/png")})
        else:
            _postar(_url('sendMessage'), json={"chatId": destino, "message": mensagem})
    except NaoEnviada:
        with conectar() as conn:
            conn.execute(text("DELETE FROM envio WHERE chave = :c"), {"c": chave})
        raise
    return True
