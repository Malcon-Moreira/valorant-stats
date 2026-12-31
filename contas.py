"""Aprovação de contas novas e tela do admin."""
import time

import requests
from sqlalchemy import text

import email_api
import whatsapp
from banco import conectar, linha, linhas
from jogadores import Recusado, SemAcesso

# Por quanto tempo uma conta liberada não é conferida de novo no banco
LIBERADA_SEGUNDOS = 60

# ação: (situações em que vale, situação nova)
ACOES = {
    "aprovar": (['pendente'], 'aprovada'),
    "bloquear": (['aprovada'], 'bloqueada'),
    "liberar": (['bloqueada'], 'aprovada')
}

FEITO = {
    "aprovar": "conta aprovada.", "recusar": "pedido recusado.",
    "bloquear": "acesso removido.", "liberar": "acesso devolvido."
}

_liberadas = {}


def liberada(id_player):
    """A conta pode usar o site?"""
    if _liberadas.get(id_player, 0) > time.monotonic():
        return True
    with conectar() as conn:
        conta = linha(conn, "SELECT situacao FROM player WHERE id_player = :id", id=id_player)
    if not conta or conta['situacao'] != 'aprovada':
        return False
    _liberadas[id_player] = time.monotonic() + LIBERADA_SEGUNDOS
    return True


def exigir_admin(id_player):
    with conectar() as conn:
        if not linha(conn, "SELECT 1 AS um FROM player WHERE id_player = :id AND admin", id=id_player):
            raise SemAcesso("Só o admin pode abrir esta tela.")


def resumo(id_player):
    """Diz ao site se mostra a tela admin e quantos pedidos esperam resposta."""
    with conectar() as conn:
        return linha(conn, """
            SELECT admin, CASE WHEN admin THEN (SELECT COUNT(*) FROM player WHERE situacao = 'pendente') ELSE 0 END AS pendentes
            FROM player WHERE id_player = :id
        """, id=id_player)


def listar():
    with conectar() as conn:
        return linhas(conn, """
            SELECT id_player, TRIM(nick) AS nick, LTRIM(TRIM(player_tag), '#') AS tag, TRIM(email) AS email,
                   situacao, admin, puuid IS NOT NULL AS conferida,
                   TO_CHAR(pedido_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD HH24:MI:SS') AS pedido_em
            FROM player ORDER BY pedido_em DESC NULLS LAST, LOWER(TRIM(nick))
        """)


def mudar(id_player, acao):
    """Aprova, recusa, bloqueia ou libera uma conta. Devolve os dados dela."""
    with conectar() as conn:
        conta = linha(conn, """
            SELECT id_player, TRIM(nick) AS nick, TRIM(email) AS email, situacao, admin
            FROM player WHERE id_player = :id FOR UPDATE
        """, id=id_player)
        if not conta:
            raise Recusado("Esta conta não existe mais. Atualize a página.")
        if acao == 'recusar' and conta['situacao'] == 'pendente':
            # Apaga o pedido para que o nick e o e-mail possam ser cadastrados de novo
            conn.execute(text("DELETE FROM codigo_senha WHERE id_player = :id"), {"id": id_player})
            conn.execute(text("DELETE FROM player WHERE id_player = :id"), {"id": id_player})
        else:
            validas, nova = ACOES.get(acao, ([], None))
            if conta['admin'] or conta['situacao'] not in validas:
                raise Recusado("Esta ação não vale para a situação atual da conta. Atualize a página.")
            conn.execute(text("UPDATE player SET situacao = :s WHERE id_player = :id"), {"s": nova, "id": id_player})
    _liberadas.pop(id_player, None)
    return conta


# ---------- Avisos (opcionais: o pedido aparece na tela admin de qualquer forma) ----------

def avisar_admin(pedido):
    """Avisa no WhatsApp do admin e, se não der, por e-mail."""
    aviso = f"{pedido['nick']}#{pedido['tag']} pediu acesso ao ValoStats. Abra a tela Admin do site para aprovar ou recusar."
    try:
        if whatsapp.administrador():
            whatsapp.enviar_uma_vez(f"conta:{pedido['id_player']}", whatsapp.administrador(), f"🔔 {aviso}")
            return
    except Exception as e:
        print(f"[Contas] WhatsApp do admin não enviado: {type(e).__name__}")
    try:
        with conectar() as conn:
            admin = linha(conn, "SELECT TRIM(email) AS email FROM player WHERE admin")
        if admin:
            _email(admin['email'], "Novo pedido de acesso ao ValoStats", aviso)
    except Exception as e:
        print(f"[Contas] E-mail do admin não enviado: {type(e).__name__}")


def avisar_aprovada(conta):
    _email(conta['email'], "Sua conta no ValoStats foi aprovada",
           f"Oi, {conta['nick']}! Sua conta foi aprovada. Já pode entrar no site com seu e-mail e senha.")


def _email(destino, assunto, texto):
    if not email_api.configurado():
        return
    try:
        email_api.enviar(destino, assunto, texto)
    except requests.RequestException as e:
        print(f"[Contas] E-mail não enviado: {type(e).__name__}")
