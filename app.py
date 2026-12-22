import os
import json
from datetime import timedelta
from flask import Flask, jsonify, request
from flask_jwt_extended import JWTManager, create_access_token, jwt_required, get_jwt_identity
from flask_cors import CORS
from models import *
from resumo import enviar_resumo_semanal

app = Flask(__name__)
app.config["JWT_SECRET_KEY"] = os.getenv('CHAVE_API')
app.config["JWT_ACCESS_TOKEN_EXPIRES"] = timedelta(days=1)
jwt = JWTManager(app)
CORS(app)


@app.route("/register", methods=["POST"])
def register():
    data = request.json or {}
    if not all(k in data for k in ('nick', 'tag', 'email', 'password')):
        return jsonify({"msg": "Campos obrigatórios: nick, tag, email, password."}), 400

    sucesso = registrar_jogador(data['nick'], data['tag'], data['email'], data['password'])
    if sucesso:
        return jsonify({"msg": "Usuário criado com sucesso!"}), 201
    return jsonify({"msg": "Erro ao criar usuário ou email já existe."}), 400


@app.route('/health', methods=['GET'])
def health():
    """Resposta leve, sem banco, usada para manter o Render acordado."""
    return jsonify({"status": "ok"})


@app.route("/login", methods=["POST"])
def login():
    data = request.json or {}
    email = data.get("email", None)
    password = data.get("password", None)

    user = verificar_login(email, password)
    if not user:
        return jsonify({"msg": "Email ou senha incorretos"}), 401

    user_string = json.dumps(user)
    access_token = create_access_token(identity=user_string)

    return jsonify(access_token=access_token)


@app.route('/api/sync', methods=['POST'])
@jwt_required()
def sincronizar():
    """O site chama esta rota ao abrir; só trabalha se houver dados velhos."""
    user = json.loads(get_jwt_identity())
    resultado = sincronizar_desatualizados(id_atual=user['id_player'], limite_segundos=8)
    return jsonify({k: resultado[k] for k in ('status', 'novas_partidas', 'restantes')})


@app.route('/api/matches', methods=['GET'])
@jwt_required()
def listar_partidas():
    user_string = get_jwt_identity()
    user = json.loads(user_string)

    week = request.args.get('week')
    current_week = get_current_week_start()

    # Lê direto do Neon (a rota /api/sync mantém as partidas atualizadas)
    profile, partidas, available_weeks = get_painel_jogador(user['id_player'], week)

    return jsonify({
        "profile": profile,
        "matches": partidas,
        "week_start": week or current_week,
        "current_week": current_week,
        "available_weeks": available_weeks
    })


@app.route('/api/player/<int:id_player>', methods=['GET'])
@jwt_required()
def ver_perfil_jogador(id_player):
    week = request.args.get('week')
    current_week = get_current_week_start()
    profile, partidas, available_weeks = get_painel_jogador(id_player, week)
    if not profile:
        return jsonify({"msg": "Jogador não encontrado"}), 404

    return jsonify({
        "profile": profile,
        "matches": partidas,
        "week_start": week or current_week,
        "current_week": current_week,
        "available_weeks": available_weeks
    })


@app.route('/api/leaderboard', methods=['GET'])
@jwt_required()
def listar_leaderboard():
    period = request.args.get('period', 'week')
    week = request.args.get('week')
    month = request.args.get('month')
    ranking = get_leaderboard(week_start=week, period=period, month_start=month)
    return jsonify(ranking)


@app.route('/api/cron/update-all', methods=['GET', 'POST'])
def cron_update_all():
    cron_token = request.headers.get('Authorization')
    senha_cron = os.getenv('CRON_SECRET')

    if not senha_cron or cron_token != f"Bearer {senha_cron}":
        return jsonify({"erro": "Acesso negado. Token de Cron inválido."}), 401

    resultado = sincronizar_desatualizados(limite_segundos=12, pausa=1.5)

    return jsonify({
        "status": "sucesso",
        "processados": len(resultado["detalhes"]),
        "detalhes": resultado["detalhes"]
    }), 200


@app.route('/api/cron/weekly-report', methods=['GET', 'POST'])
def cron_weekly_report():
    cron_token = request.headers.get('Authorization')
    senha_cron = os.getenv('CRON_SECRET')

    if not senha_cron or cron_token != f"Bearer {senha_cron}":
        return jsonify({"erro": "Acesso negado. Token de Cron inválido."}), 401

    resultado, codigo = enviar_resumo_semanal()
    return jsonify(resultado), codigo


if __name__ == '__main__':
    app.run(debug=True, port=5000)
