"""Contas: cadastro, login, senha e perfil."""
import hashlib
import hmac
import os
import secrets
import time

import bcrypt
from sqlalchemy import text

import email_api
import valorant_api
from banco import conectar, linha, linhas

SENHA_MINIMA = 8
# O bcrypt só considera os primeiros 72 bytes e recusa senhas maiores
SENHA_MAXIMA_BYTES = 72
CODIGO_MINUTOS = 15
CODIGO_TENTATIVAS = 5
ELO_SEGUNDOS = 300

_elos = {}


class Recusado(Exception):
    """Pedido que a pessoa pode corrigir; a mensagem é mostrada a ela."""


class SemAcesso(Exception):
    """Senha certa, mas a conta não está liberada."""


AVISOS = {
    "pendente": "Sua conta ainda aguarda a aprovação do admin. Tente entrar mais tarde.",
    "bloqueada": "O acesso desta conta foi removido. Fale com quem administra o site."
}


def _hash(senha):
    if len(senha) < SENHA_MINIMA:
        raise Recusado(f"A senha precisa ter pelo menos {SENHA_MINIMA} caracteres.")
    if len(senha.encode()) > SENHA_MAXIMA_BYTES:
        raise Recusado("A senha é longa demais.")
    return bcrypt.hashpw(senha.encode(), bcrypt.gensalt()).decode()


def _confere(senha, guardada):
    try:
        return bcrypt.checkpw(senha.encode(), guardada.strip().encode())
    except ValueError:
        return False


def _por_email(conn, email):
    return linha(conn, """
        SELECT id_player, nick, player_tag AS tag, email, password, situacao
        FROM player WHERE LOWER(TRIM(email)) = LOWER(:email)
        ORDER BY (email = :email) DESC, id_player LIMIT 1
    """, email=email.strip())


def registrar(nick, tag, email, senha):
    """Cria a conta pendente, sem acesso até o admin aprovar. Devolve os dados do pedido."""
    nick, tag, email = nick.strip(), tag.strip().lstrip('#').strip(), email.strip()
    if not nick or not tag or '@' not in email:
        raise Recusado("Preencha nick, tag e um e-mail válido.")
    senha_hash = _hash(senha)

    puuid = None
    try:
        conta = valorant_api.conta(nick, tag)
        if conta is None:
            raise Recusado(f"Não encontramos {nick}#{tag} no Valorant. Confira o nick e a tag.")
        puuid = conta.get('puuid')
        nick, tag = conta.get('name') or nick, conta.get('tag') or tag
    except (valorant_api.LimiteAtingido, valorant_api.ApiIndisponivel) as e:
        # Não impede o cadastro: a sincronização descobre o identificador depois
        print(f"[Cadastro] Nick não conferido: {str(e) or 'limite da API'}")

    with conectar() as conn:
        # Um cadastro por vez, para dois pedidos simultâneos não criarem a mesma conta
        conn.execute(text("SELECT pg_advisory_xact_lock(726355)"))
        if _por_email(conn, email):
            raise Recusado("Já existe uma conta com este e-mail.")
        if linha(conn, """
            SELECT 1 AS um FROM player
            WHERE puuid = :puuid OR (LOWER(TRIM(nick)) = LOWER(:nick) AND LOWER(LTRIM(TRIM(player_tag), '#')) = LOWER(:tag))
            LIMIT 1
        """, puuid=puuid, nick=nick, tag=tag):
            raise Recusado(f"{nick}#{tag} já está cadastrado.")
        id_player = conn.execute(text("""
            INSERT INTO player (nick, player_tag, email, password, last_updated, puuid, situacao, pedido_em)
            VALUES (:nick, :tag, :email, :senha, '2000-01-01 00:00:00', :puuid, 'pendente', NOW())
            RETURNING id_player
        """), {"nick": nick, "tag": tag, "email": email, "senha": senha_hash, "puuid": puuid}).scalar()
    return {"id_player": id_player, "nick": nick, "tag": tag}


def entrar(email, senha):
    with conectar() as conn:
        conta = _por_email(conn, email)
    if conta and _confere(senha, conta['password']):
        # Só depois da senha certa, para não revelar a situação da conta a outra pessoa
        if conta['situacao'] != 'aprovada':
            raise SemAcesso(AVISOS[conta['situacao']])
        return {"id_player": conta['id_player'], "nick": conta['nick'], "tag": conta['tag']}
    return None


def _gravar_senha(conn, id_player, senha_hash):
    conn.execute(text("UPDATE player SET password = :s WHERE id_player = :id"), {"s": senha_hash, "id": id_player})
    conn.execute(text("DELETE FROM codigo_senha WHERE id_player = :id"), {"id": id_player})


def trocar_senha(id_player, atual, nova):
    nova_hash = _hash(nova)
    with conectar() as conn:
        conta = linha(conn, "SELECT password FROM player WHERE id_player = :id", id=id_player)
        if not conta or not _confere(atual, conta['password']):
            raise Recusado("A senha atual está incorreta.")
        _gravar_senha(conn, id_player, nova_hash)


def _hash_codigo(id_player, codigo):
    chave = (os.getenv('CHAVE_API') or '').encode()
    return hmac.new(chave, f"{id_player}:{codigo}".encode(), hashlib.sha256).hexdigest()


def pedir_codigo(email):
    """Envia um código por e-mail. Não revela se a conta existe."""
    with conectar() as conn:
        conta = _por_email(conn, email)
        if not conta:
            return
        codigo = f"{secrets.randbelow(10 ** 6):06d}"
        conn.execute(text("""
            INSERT INTO codigo_senha (id_player, codigo_hash, expira_em)
            VALUES (:id, :hash, NOW() + make_interval(mins => :min))
            ON CONFLICT (id_player) DO UPDATE
            SET codigo_hash = EXCLUDED.codigo_hash, expira_em = EXCLUDED.expira_em, tentativas = 0
        """), {"id": conta['id_player'], "hash": _hash_codigo(conta['id_player'], codigo), "min": CODIGO_MINUTOS})
    email_api.enviar(
        conta['email'].strip(), "Código para trocar sua senha do ValoStats",
        f"Seu código é {codigo}. Ele vale por {CODIGO_MINUTOS} minutos.\n\n"
        "Se você não pediu a troca, ignore este e-mail."
    )


def redefinir_senha(email, codigo, nova):
    nova_hash = _hash(nova)
    with conectar() as conn:
        conta = _por_email(conn, email)
        # A tentativa é contada antes da comparação e fica gravada mesmo se o código estiver errado
        pedido = conta and conn.execute(text("""
            UPDATE codigo_senha SET tentativas = tentativas + 1
            WHERE id_player = :id AND expira_em > NOW() AND tentativas < :max
            RETURNING codigo_hash
        """), {"id": conta['id_player'], "max": CODIGO_TENTATIVAS}).scalar()
        certo = bool(pedido) and hmac.compare_digest(pedido, _hash_codigo(conta['id_player'], codigo.strip()))
        if certo:
            _gravar_senha(conn, conta['id_player'], nova_hash)
    if not certo:
        raise Recusado("Código incorreto ou vencido. Peça um novo código.")


def listar():
    with conectar() as conn:
        return linhas(conn, "SELECT id_player, TRIM(nick) AS nick, TRIM(player_tag) AS tag FROM player WHERE situacao <> 'pendente' ORDER BY LOWER(nick)")


def buscar(conn, id_player):
    return linha(conn, """
        SELECT id_player, TRIM(nick) AS nick, LTRIM(TRIM(player_tag), '#') AS tag, card_url, puuid, tier, tier_nome, rr
        FROM player WHERE id_player = :id
    """, id=id_player)


def elo_guardado(jogador):
    if jogador.get('tier') is None:
        return None
    return {"tier": jogador['tier'], "tier_name": jogador['tier_nome'], "rr": jogador['rr']}


def elo(id_player):
    """Elo ao vivo; se a API falhar, o último conhecido. Devolve None se o jogador não existe."""
    guardado = _elos.get(id_player)
    if guardado and guardado[0] > time.monotonic():
        return guardado[1]
    with conectar() as conn:
        jogador = buscar(conn, id_player)
    if not jogador:
        return None
    try:
        atual = valorant_api.elo_atual(jogador)
    except (valorant_api.LimiteAtingido, valorant_api.ApiIndisponivel) as e:
        print(f"[Elo] {jogador['nick']}: {str(e) or 'limite da API'}")
        atual = None
    if not atual:
        return {"rank": elo_guardado(jogador), "ao_vivo": False}
    resposta = {"rank": atual, "ao_vivo": True}
    _elos[id_player] = (time.monotonic() + ELO_SEGUNDOS, resposta)
    # O tier só é gravado pela sincronização, que é quem percebe a subida de elo
    if jogador['tier'] is None or (jogador['tier'] == atual['tier'] and jogador['rr'] != atual['rr']):
        with conectar() as conn:
            conn.execute(
                text("UPDATE player SET tier = :t, tier_nome = :n, rr = :r WHERE id_player = :id"),
                {"t": atual['tier'], "n": atual['tier_name'], "r": atual['rr'], "id": id_player}
            )
    return resposta
