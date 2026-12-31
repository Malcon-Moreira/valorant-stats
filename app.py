import json
import os
import threading
from datetime import timedelta

import requests
from flask import Flask, jsonify, request
from flask_cors import CORS
from flask_jwt_extended import JWTManager, create_access_token, get_jwt_identity, jwt_required
from sqlalchemy.exc import InterfaceError, OperationalError

import contas
import email_api
import estatisticas
import jogadores
import sincronizacao
import valorant_api
from jogadores import Recusado, SemAcesso
from limites import Limitador
from tarefas import avisar_subidas

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.getenv('CHAVE_API')
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(days=1)
jwt = JWTManager(app)
# max_age: o navegador guarda a permissão e deixa de fazer uma consulta extra antes de cada chamada
CORS(app, max_age=7200)

QUINZE_MINUTOS = 15 * 60
erros_por_email = Limitador(8, QUINZE_MINUTOS)
erros_por_ip = Limitador(40, QUINZE_MINUTOS)
codigos_por_email = Limitador(3, QUINZE_MINUTOS)
cadastros_por_ip = Limitador(10, 3600)


# ---------- Erros ----------

@app.errorhandler(OperationalError)
@app.errorhandler(InterfaceError)
def banco_fora(erro):
    print(f"[DB] Indisponível: {str(erro).splitlines()[0]}")
    return jsonify({"msg": "O serviço está fora do ar no momento. Tente de novo mais tarde."}), 503


@app.errorhandler(Recusado)
def pedido_recusado(erro):
    return jsonify({"msg": str(erro)}), 400


@app.errorhandler(SemAcesso)
def sem_acesso(erro):
    return jsonify({"msg": str(erro)}), 403


@app.errorhandler(ValueError)
def valor_invalido(erro):
    print(f"[API] Valor inválido em {request.path}: {erro}")
    return jsonify({"msg": "Pedido inválido."}), 400


# ---------- Ajudantes ----------

@jwt.token_in_blocklist_loader
def acesso_removido(_cabecalho, dados):
    """Confere em cada chamada se a conta continua liberada, mesmo com um login ainda válido."""
    return not contas.liberada(json.loads(dados['sub'])['id_player'])


def usuario():
    return json.loads(get_jwt_identity())['id_player']


def campos(*nomes):
    """Lê textos obrigatórios do corpo do pedido."""
    dados = request.get_json(silent=True)
    dados = dados if isinstance(dados, dict) else {}
    valores = [dados.get(n) for n in nomes]
    if not all(isinstance(v, str) and v.strip() for v in valores):
        raise Recusado("Preencha todos os campos.")
    return valores


def ip():
    # O Cloudflare, na frente do Render, preenche o primeiro; o outro pode ser forjado por quem chama
    return request.headers.get('CF-Connecting-IP') or request.headers.get('X-Forwarded-For', request.remote_addr or '').split(',')[0].strip()


def muitas_tentativas():
    return jsonify({"msg": "Muitas tentativas. Espere 15 minutos e tente de novo."}), 429


def ou_404(valor, msg="Jogador não encontrado"):
    return (jsonify(valor), 200) if valor is not None else (jsonify({"msg": msg}), 404)


# ---------- Conta ----------

@app.route('/health')
def health():
    """Resposta leve, sem banco, usada para acordar o Render e mantê-lo acordado."""
    return jsonify({"status": "ok"})


@app.route("/register", methods=["POST"])
def register():
    nick, tag, email, senha = campos('nick', 'tag', 'email', 'password')
    if cadastros_por_ip.bloqueado(ip()):
        return muitas_tentativas()
    cadastros_por_ip.registrar(ip())
    pedido = jogadores.registrar(nick, tag, email, senha)
    threading.Thread(target=contas.avisar_admin, args=(pedido,), daemon=True).start()
    return jsonify({"msg": "Pedido enviado. Você poderá entrar assim que o admin aprovar sua conta."}), 201


@app.route("/login", methods=["POST"])
def login():
    email, senha = campos('email', 'password')
    chave = email.strip().lower()
    if erros_por_email.bloqueado(chave) or erros_por_ip.bloqueado(ip()):
        return muitas_tentativas()
    conta = jogadores.entrar(email, senha)
    if not conta:
        erros_por_email.registrar(chave)
        erros_por_ip.registrar(ip())
        return jsonify({"msg": "Email ou senha incorretos"}), 401
    erros_por_email.esquecer(chave)
    return jsonify(access_token=create_access_token(identity=json.dumps(conta)))


@app.route("/senha/esqueci", methods=["POST"])
def esqueci_senha():
    email, = campos('email')
    if not email_api.configurado():
        return jsonify({"msg": "A recuperação por e-mail ainda não está ativa. Fale com quem administra o site."}), 503
    chave = email.strip().lower()
    if codigos_por_email.bloqueado(chave) or erros_por_ip.bloqueado(ip()):
        return muitas_tentativas()
    codigos_por_email.registrar(chave)
    erros_por_ip.registrar(ip())
    try:
        jogadores.pedir_codigo(email)
    except requests.RequestException as e:
        print(f"[Email] Falha no envio: {type(e).__name__}")
        return jsonify({"msg": "Não foi possível enviar o e-mail. Tente de novo mais tarde."}), 502
    return jsonify({"msg": "Se houver uma conta com este e-mail, o código chega em instantes."})


@app.route("/senha/redefinir", methods=["POST"])
def redefinir_senha():
    email, codigo, nova = campos('email', 'codigo', 'password')
    if erros_por_ip.bloqueado(ip()):
        return muitas_tentativas()
    erros_por_ip.registrar(ip())
    jogadores.redefinir_senha(email, codigo, nova)
    erros_por_email.esquecer(email.strip().lower())
    return jsonify({"msg": "Senha trocada. Entre com a nova senha."})


@app.route("/api/conta/senha", methods=["POST"])
@jwt_required()
def trocar_senha():
    atual, nova = campos('atual', 'password')
    chave = f"senha:{usuario()}"
    if erros_por_email.bloqueado(chave):
        return muitas_tentativas()
    erros_por_email.registrar(chave)
    jogadores.trocar_senha(usuario(), atual, nova)
    erros_por_email.esquecer(chave)
    return jsonify({"msg": "Senha trocada."})


@app.route("/api/conta")
@jwt_required()
def minha_conta():
    return jsonify(contas.resumo(usuario()))


# ---------- Admin ----------

@app.route("/api/admin/contas")
@jwt_required()
def listar_contas():
    contas.exigir_admin(usuario())
    return jsonify(contas.listar())


@app.route("/api/admin/contas/<int:id_player>", methods=["POST"])
@jwt_required()
def mudar_conta(id_player):
    contas.exigir_admin(usuario())
    acao, = campos('acao')
    conta = contas.mudar(id_player, acao)
    if acao == 'aprovar':
        threading.Thread(target=contas.avisar_aprovada, args=(conta,), daemon=True).start()
    return jsonify({"msg": f"{conta['nick']}: {contas.FEITO[acao]}"})


# ---------- Dados ----------

@app.route('/api/sync', methods=['POST'])
@jwt_required()
def sincronizar():
    """O site chama esta rota ao abrir; só trabalha se houver dados velhos."""
    resultado = sincronizacao.sincronizar_desatualizados(id_atual=usuario(), limite_segundos=8)
    if resultado['subidas']:
        threading.Thread(target=avisar_subidas, args=(resultado['subidas'],), daemon=True).start()
    return jsonify({k: resultado[k] for k in ('status', 'novas_partidas', 'restantes')})


@app.route('/api/jogadores')
@jwt_required()
def listar_jogadores():
    return jsonify({"eu": usuario(), "jogadores": jogadores.listar()})


@app.route('/api/matches')
@jwt_required()
def minhas_partidas():
    return ou_404(estatisticas.painel(usuario(), request.args.get('week')))


@app.route('/api/player/<int:id_player>')
@jwt_required()
def perfil(id_player):
    return ou_404(estatisticas.painel(id_player, request.args.get('week')))


@app.route('/api/player/<int:id_player>/rank')
@jwt_required()
def elo(id_player):
    return ou_404(jogadores.elo(id_player))


@app.route('/api/player/<int:id_player>/elo')
@jwt_required()
def evolucao_elo(id_player):
    return jsonify(estatisticas.evolucao_elo(id_player))


@app.route('/api/player/<int:id_player>/desempenho')
@jwt_required()
def desempenho(id_player):
    return jsonify(estatisticas.desempenho(id_player, request.args.get('periodo', 'tudo')))


@app.route('/api/comparar')
@jwt_required()
def comparar():
    a, b = int(request.args.get('a', '')), int(request.args.get('b', ''))
    return ou_404(estatisticas.comparar(a, b, request.args.get('periodo', 'tudo')))


@app.route('/api/leaderboard')
@jwt_required()
def leaderboard():
    periodo = request.args.get('period', 'week')
    return jsonify(estatisticas.leaderboard(periodo, request.args.get('month' if periodo == 'month' else 'week')))


@app.route('/api/duplas')
@jwt_required()
def duplas():
    return jsonify(estatisticas.duplas(request.args.get('periodo', 'tudo')))


@app.route('/api/hall')
@jwt_required()
def hall():
    return jsonify(estatisticas.hall_da_fama())


@app.route('/api/partida/<match_id>')
@jwt_required()
def partida(match_id):
    try:
        return ou_404(sincronizacao.buscar_placar(match_id), "Partida não encontrada")
    except (valorant_api.LimiteAtingido, valorant_api.ApiIndisponivel):
        return jsonify({"msg": "A API do Valorant está ocupada. Tente de novo em um minuto."}), 503


if __name__ == '__main__':
    app.run(debug=True, port=5000)
