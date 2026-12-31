"""Envio de e-mail pela API da Brevo (o Render grátis bloqueia as portas de SMTP)."""
import os

import requests


def configurado():
    return bool(os.getenv('BREVO_API_KEY') and os.getenv('EMAIL_REMETENTE'))


def enviar(destino, assunto, texto):
    res = requests.post(
        'https://api.brevo.com/v3/smtp/email', timeout=15,
        headers={"api-key": os.getenv('BREVO_API_KEY'), "accept": "application/json"},
        json={
            "sender": {"name": "ValoStats", "email": os.getenv('EMAIL_REMETENTE')},
            "to": [{"email": destino}], "subject": assunto, "textContent": texto
        }
    )
    res.raise_for_status()
