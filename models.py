import os
import time
import urllib.parse
from datetime import datetime, timedelta
import io
from PIL import Image, ImageDraw, ImageFont
import bcrypt
import numpy as np
import pandas as pd
import requests
from dotenv import load_dotenv
from sqlalchemy import create_engine, text

load_dotenv()

api_key = os.getenv('API_KEY')
DATABASE_URL = os.getenv('DATABASE')
engine = create_engine(DATABASE_URL, pool_pre_ping=True)

AGENT_CLASSES = {
    'Jett': 'Duelist', 'Reyna': 'Duelist', 'Raze': 'Duelist', 'Phoenix': 'Duelist', 'Yoru': 'Duelist',
    'Neon': 'Duelist', 'Iso': 'Duelist',
    'Sova': 'Initiator', 'Breach': 'Initiator', 'Skye': 'Initiator', 'KAY/O': 'Initiator', 'Fade': 'Initiator',
    'Gekko': 'Initiator', 'Tejo': 'Initiator',
    'Omen': 'Controller', 'Brimstone': 'Controller', 'Viper': 'Controller', 'Astra': 'Controller',
    'Harbor': 'Controller', 'Clove': 'Controller',
    'Sage': 'Sentinel', 'Cypher': 'Sentinel', 'Killjoy': 'Sentinel', 'Chamber': 'Sentinel', 'Deadlock': 'Sentinel',
    'Vyse': 'Sentinel'
}


# ==========================================
# UTILITÁRIOS DE SEMANA (SEG 00:00 - DOM 23:59 BRT)
# ==========================================

def get_current_week_start():
    """Retorna a segunda-feira da semana atual no horário de Brasília (YYYY-MM-DD)."""
    agora_br = datetime.utcnow() - timedelta(hours=3)
    segunda = agora_br - timedelta(days=agora_br.weekday())
    return segunda.strftime('%Y-%m-%d')


def get_week_bounds(week_start=None):
    """Retorna (inicio_str, fim_str) exatos de uma semana fixa."""
    ws = week_start or get_current_week_start()
    inicio_dt = datetime.strptime(ws, '%Y-%m-%d')
    fim_dt = inicio_dt + timedelta(days=7)
    return inicio_dt.strftime('%Y-%m-%d 00:00:00'), fim_dt.strftime('%Y-%m-%d 00:00:00'), ws


def get_available_weeks(id_player=None):
    try:
        if id_player:
            query = text("""
                SELECT DISTINCT TO_CHAR(DATE_TRUNC('week', CAST(date AS TIMESTAMP)), 'YYYY-MM-DD') as week_start
                FROM stats
                WHERE id_player = :id
                ORDER BY week_start DESC
            """)
            params = {"id": id_player}
        else:
            query = text("""
                SELECT DISTINCT TO_CHAR(DATE_TRUNC('week', CAST(date AS TIMESTAMP)), 'YYYY-MM-DD') as week_start
                FROM stats
                ORDER BY week_start DESC
            """)
            params = {}

        with engine.connect() as conn:
            rows = conn.execute(query, params).fetchall()
            return [row[0] for row in rows if row[0]]
    except Exception as e:
        print(f"[DB] Erro ao buscar semanas disponíveis: {e}")
        return []


# ==========================================
# AUTENTICAÇÃO E PERFIL
# ==========================================

def registrar_jogador(nick, tag, email, senha):
    hash_senha = bcrypt.hashpw(senha.encode('utf-8'), bcrypt.gensalt()).decode('utf-8')
    try:
        with engine.connect() as conn:
            query = text("""
                INSERT INTO player (nick, player_tag, email, password, last_updated)
                VALUES (:n, :t, :e, :p, '2000-01-01 00:00:00')
            """)
            conn.execute(query, {"n": nick.strip(), "t": tag.strip().lstrip('#'), "e": email.strip(), "p": hash_senha})
            conn.commit()
        return True
    except Exception as e:
        print(f"[Auth] Erro ao registrar: {e}")
        return False


def verificar_login(email, senha_tentativa):
    try:
        with engine.connect() as conn:
            query = text("SELECT id_player, nick, player_tag, password FROM player WHERE email = :e")
            result = conn.execute(query, {"e": email.strip()}).fetchone()
            if result and bcrypt.checkpw(senha_tentativa.encode('utf-8'), result[3].encode('utf-8')):
                return {"id_player": result[0], "nick": result[1], "tag": result[2]}
    except Exception as e:
        print(f"[Auth] Erro no login: {e}")
    return None


def get_all_players():
    try:
        with engine.connect() as conn:
            query = text("SELECT id_player, nick, player_tag FROM player ORDER BY id_player ASC")
            rows = conn.execute(query).fetchall()
            return [{"id_player": r[0], "nick": r[1].strip(), "tag": r[2].strip().lstrip('#')} for r in rows]
    except Exception as e:
        print(f"[DB] Erro ao buscar jogadores: {e}")
        return []


def get_players_to_update(limit=2):
    """Retorna os N jogadores que estão há mais tempo sem atualização."""
    try:
        with engine.connect() as conn:
            query = text("""
                SELECT id_player, nick, player_tag
                FROM player
                ORDER BY COALESCE(last_updated, '2000-01-01 00:00:00') ASC
                LIMIT :lim
            """)
            rows = conn.execute(query, {"lim": limit}).fetchall()
            return [{"id_player": r[0], "nick": r[1].strip(), "tag": r[2].strip().lstrip('#')} for r in rows]
    except Exception as e:
        print(f"[DB] Erro ao buscar fila de atualização: {e}")
        return []


def mark_player_updated(id_player):
    try:
        with engine.connect() as conn:
            conn.execute(
                text("UPDATE player SET last_updated = NOW() WHERE id_player = :id"),
                {"id": id_player}
            )
            conn.commit()
    except Exception as e:
        print(f"[DB] Erro ao marcar last_updated: {e}")


def get_player_profile(id_player):
    try:
        with engine.connect() as conn:
            query = text("SELECT id_player, nick, player_tag, card_url, elo, rr FROM player WHERE id_player = :id")
            row = conn.execute(query, {"id": id_player}).fetchone()
            if row:
                return {
                    "id_player": row[0],
                    "nick": row[1],
                    "tag": row[2],
                    "card_url": row[3],
                    "elo": row[4] or "Unranked",
                    "rr": row[5] or 0
                }
    except Exception as e:
        print(f"[DB] Erro ao buscar perfil: {e}")
    return None


# ==========================================
# COLETA DE DADOS (HENRIKDEV + UPSERT)
# ==========================================

def fetch_latest_matches(nick, tag, size=10):
    nick_seguro = urllib.parse.quote(nick.strip())
    tag_segura = urllib.parse.quote(tag.strip().lstrip('#'))
    url = f"https://api.henrikdev.xyz/valorant/v3/matches/na/{nick_seguro}/{tag_segura}?mode=competitive&size={size}"
    headers = {"Authorization": api_key}

    try:
        res = requests.get(url, headers=headers, timeout=15)
        if res.status_code == 200:
            return res.json().get('data', []), 200
        return [], res.status_code
    except Exception as e:
        print(f"[HenrikDev] Erro de rede em matches ({nick}#{tag}): {e}")
        return [], 500


def update_player_profile(id_player, nick, tag, card_url=None):
    nick_seguro = urllib.parse.quote(nick.strip())
    tag_segura = urllib.parse.quote(tag.strip().lstrip('#'))
    headers = {"Authorization": api_key}

    elo, rr = None, None
    try:
        mmr_url = f"https://api.henrikdev.xyz/valorant/v1/mmr/na/{nick_seguro}/{tag_segura}"
        res = requests.get(mmr_url, headers=headers, timeout=10)
        if res.status_code == 200:
            data = res.json().get('data', {})
            elo = data.get('currenttierpatched')
            rr = data.get('ranking_in_tier', 0)
    except Exception as e:
        print(f"[HenrikDev] Erro ao buscar MMR ({nick}#{tag}): {e}")

    try:
        with engine.connect() as conn:
            conn.execute(text("""
                UPDATE player
                SET card_url = COALESCE(:card, card_url),
                    elo = COALESCE(:elo, elo),
                    rr = COALESCE(:rr, rr)
                WHERE id_player = :id
            """), {"card": card_url, "elo": elo, "rr": rr, "id": id_player})
            conn.commit()
    except Exception as e:
        print(f"[DB] Erro ao atualizar perfil: {e}")


def sync_matches_for_all_registered(matches_data, all_players_map):
    """
    Recebe o JSON de partidas de um jogador e salva as estatísticas de TODOS
    os jogadores cadastrados que apareceram nessas partidas (Upsert atômico).
    """
    if not matches_data:
        return 0, {}

    registros = []
    cards_encontrados = {}

    for match in matches_data:
        metadata = match.get('metadata')
        players_block = match.get('players')
        teams = match.get('teams')
        if not metadata or not players_block or not teams:
            continue

        match_id = metadata.get('matchid')
        game_start = metadata.get('game_start')
        if not match_id or not game_start:
            continue

        # Converte para Horário de Brasília (UTC-3)
        match_start = datetime.utcfromtimestamp(game_start) - timedelta(hours=3)
        date_str = match_start.strftime('%Y-%m-%d %H:%M:%S')
        week_num = match_start.isocalendar()[1]
        mapa = metadata.get('map', 'Unknown')

        rondas_red = teams.get('red', {}).get('rounds_won', 0)
        rondas_blue = teams.get('blue', {}).get('rounds_won', 0)

        for p in players_block.get('all_players', []):
            chave = (p.get('name', '').lower().strip(), p.get('tag', '').lower().strip())
            if chave not in all_players_map:
                continue

            id_player = all_players_map[chave]

            # Guarda o card mais recente encontrado para esse jogador
            if id_player not in cards_encontrados:
                wide_card = p.get('assets', {}).get('card', {}).get('wide')
                if wide_card:
                    cards_encontrados[id_player] = wide_card

            stats_p = p.get('stats', {})
            headshots = stats_p.get('headshots', 0)
            bodyshots = stats_p.get('bodyshots', 0)
            legshots = stats_p.get('legshots', 0)
            total_shots = headshots + bodyshots + legshots

            equipa = p.get('team', '').lower()
            venceu = teams.get(equipa, {}).get('has_won', False)

            if venceu:
                resultado = 'Vitória'
            elif rondas_red == rondas_blue:
                resultado = 'Empate'
            else:
                resultado = 'Derrota'

            agent = p.get('character', 'Unknown')

            registros.append({
                'id_player': id_player,
                'match_id': match_id,
                'date': date_str,
                'week': week_num,
                'agent': agent,
                'class': AGENT_CLASSES.get(agent, 'Unknown'),
                'kills': stats_p.get('kills', 0),
                'deaths': stats_p.get('deaths', 0),
                'score': stats_p.get('score', 0),
                'headshot_percent': round((headshots / total_shots * 100), 2) if total_shots > 0 else 0.0,
                'result': resultado,
                'map': mapa
            })

    if not registros:
        return 0, cards_encontrados

    inseridos = 0
    upsert_sql = text("""
        INSERT INTO stats (
            id_player, date, week, agent, kills, deaths, score,
            headshot_percent, class, match_id, result, map
        )
        VALUES (
            :id_player, :date, :week, :agent, :kills, :deaths, :score,
            :headshot_percent, :class, :match_id, :result, :map
        )
        ON CONFLICT (id_player, match_id) DO NOTHING
    """)

    with engine.connect() as conn:
        for reg in registros:
            res = conn.execute(upsert_sql, reg)
            if res.rowcount > 0:
                inseridos += 1
        conn.commit()

    return inseridos, cards_encontrados


# ==========================================
# CONSULTAS DO DASHBOARD E LEADERBOARD
# ==========================================

def get_historico_partidas(id_player, week_start=None):
    inicio, fim, _ = get_week_bounds(week_start)
    try:
        query = text("""
            SELECT * FROM stats
            WHERE id_player = :id
              AND CAST(date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
            ORDER BY CAST(date AS TIMESTAMP) DESC
        """)
        df = pd.read_sql(query, engine, params={"id": id_player, "inicio": inicio, "fim": fim})
        if df.empty:
            return []
        df['date'] = df['date'].astype(str)
        return df.to_dict(orient='records')
    except Exception as e:
        print(f"[DB] Erro ao ler histórico: {e}")
        return []


def _calcular_rating(df):
    """Fórmula unificada de Rating (prioriza K/D, Score e desempenho em vitórias)."""
    df['kd'] = df.apply(
        lambda r: round(r['total_kills'] / r['total_deaths'], 2) if r['total_deaths'] > 0 else float(r['total_kills']),
        axis=1
    )
    df['media_kills'] = df['media_kills'].round(1)
    df['score_medio'] = df['score_medio'].round(0).astype(int)
    df['hs_medio'] = df['hs_medio'].round(1)
    df['win_rate'] = ((df['vitorias'] / df['partidas']) * 100).round(1)

    # Volume com retorno decrescente: ln(P + 1) * WR² * P / (P + 10)
    # O fator P / (P + 10) reduz a pontuação de quem jogou poucas partidas
    volume = (
        np.log1p(df['partidas']) *
        (df['vitorias'] / df['partidas']) ** 2 *
        (df['partidas'] / (df['partidas'] + 10))
    )

    df['rating'] = (
        (df['kd'] * 45) +
        (df['score_medio'] * 0.015) +
        (volume * 20) +
        (df['hs_medio'] * 0.2) +
        (df['media_kills'] * 0.8)
    ).round(1)
    return df


def get_leaderboard(week_start=None):
    inicio, fim, ws = get_week_bounds(week_start)
    current_week = get_current_week_start()
    available_weeks = get_available_weeks()

    base_empty = {
        "week_start": ws,
        "current_week": current_week,
        "available_weeks": available_weeks,
        "highlights": None,
        "best_by_class": {},
        "ranking": []
    }

    try:
        query_geral = text("""
            SELECT p.id_player, p.nick, p.player_tag,
                   COUNT(DISTINCT s.match_id) as partidas,
                   SUM(s.kills) as total_kills,
                   AVG(s.kills) as media_kills,
                   SUM(s.deaths) as total_deaths,
                   AVG(s.score) as score_medio,
                   AVG(s.headshot_percent) as hs_medio,
                   SUM(CASE WHEN s.result = 'Vitória' THEN 1 ELSE 0 END) as vitorias
            FROM player p
            JOIN stats s ON p.id_player = s.id_player
            WHERE CAST(s.date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(s.date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
            GROUP BY p.id_player, p.nick, p.player_tag
        """)
        df = pd.read_sql(query_geral, engine, params={"inicio": inicio, "fim": fim})
        if df.empty:
            return base_empty

        df = _calcular_rating(df)
        df = df.sort_values(by=['rating', 'kd', 'score_medio'], ascending=False)

        highlights = {
            "mvp": df.loc[df['rating'].idxmax()].to_dict(),
            "worst": df.loc[df['rating'].idxmin()].to_dict(),
            "top_kills": df.loc[df['media_kills'].idxmax()].to_dict(),
            "most_deaths": df.loc[df['total_deaths'].idxmax()].to_dict(),
            "top_hs": df.loc[df['hs_medio'].idxmax()].to_dict(),
            "most_wins": df.loc[df['vitorias'].idxmax()].to_dict(),
        }

        query_classe = text("""
            SELECT p.id_player, p.nick, p.player_tag, s.class,
                   COUNT(DISTINCT s.match_id) as partidas,
                   SUM(s.kills) as total_kills,
                   AVG(s.kills) as media_kills,
                   SUM(s.deaths) as total_deaths,
                   AVG(s.score) as score_medio,
                   AVG(s.headshot_percent) as hs_medio,
                   SUM(CASE WHEN s.result = 'Vitória' THEN 1 ELSE 0 END) as vitorias
            FROM player p
            JOIN stats s ON p.id_player = s.id_player
            WHERE CAST(s.date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(s.date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
              AND s.class IN ('Duelist', 'Initiator', 'Controller', 'Sentinel')
            GROUP BY p.id_player, p.nick, p.player_tag, s.class
        """)
        df_class = pd.read_sql(query_classe, engine, params={"inicio": inicio, "fim": fim})
        best_by_class = {}

        if not df_class.empty:
            df_class = _calcular_rating(df_class)
            for role in ['Duelist', 'Initiator', 'Controller', 'Sentinel']:
                sub = df_class[df_class['class'] == role]
                if not sub.empty:
                    best_by_class[role] = sub.loc[sub['rating'].idxmax()].to_dict()

        return {
            "week_start": ws,
            "current_week": current_week,
            "available_weeks": available_weeks,
            "highlights": highlights,
            "best_by_class": best_by_class,
            "ranking": df.to_dict(orient='records')
        }
    except Exception as e:
        print(f"[Leaderboard] Erro ao gerar ranking: {e}")
        return base_empty

def _get_font(size, bold=False):
    caminhos = [
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "arialbd.ttf" if bold else "arial.ttf"
    ]
    for caminho in caminhos:
        try:
            return ImageFont.truetype(caminho, size)
        except Exception:
            continue
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


def gerar_imagem_leaderboard(dados, periodo_fmt):
    ranking = dados.get('ranking', [])
    hl = dados.get('highlights', {})

    largura = 900
    altura_linha = 56
    altura = 340 + (len(ranking) * altura_linha)

    img = Image.new('RGB', (largura, altura), '#0f1923')
    draw = ImageDraw.Draw(img)

    f_titulo = _get_font(34, bold=True)
    f_sub = _get_font(18)
    f_card_lbl = _get_font(14, bold=True)
    f_card_val = _get_font(22, bold=True)
    f_th = _get_font(15, bold=True)
    f_td = _get_font(18)
    f_td_bold = _get_font(18, bold=True)

    # Cabeçalho
    draw.rectangle([(0, 0), (largura, 100)], fill='#1f2326')
    draw.rectangle([(0, 96), (largura, 100)], fill='#ff4655')
    draw.text((40, 22), "VALOSTATS  |  PLACAR SEMANAL", fill='#ffffff', font=f_titulo)
    draw.text((40, 66), f"Período: {periodo_fmt} (Seg 00:00 - Dom 23:59)", fill='#94a3b8', font=f_sub)

    # Cards de Destaque (MVP e Pior da Semana)
    mvp = hl.get('mvp')
    worst = hl.get('worst')

    if mvp:
        draw.rounded_rectangle([(40, 125), (435, 220)], radius=10, fill='#1f2326', outline='#facc15', width=2)
        draw.text((60, 140), "MVP DA SEMANA", fill='#facc15', font=f_card_lbl)
        draw.text((60, 162), f"{mvp['nick']}#{mvp['player_tag']}", fill='#ffffff', font=f_card_val)
        draw.text((60, 192), f"Rating: {mvp['rating']}  •  K/D: {mvp['kd']}", fill='#94a3b8', font=f_card_lbl)

    if worst:
        draw.rounded_rectangle([(465, 125), (860, 220)], radius=10, fill='#1f2326', outline='#ef4444', width=2)
        draw.text((485, 140), "LIXOSO DA SEMANA", fill='#ef4444', font=f_card_lbl)
        draw.text((485, 162), f"{worst['nick']}#{worst['player_tag']}", fill='#ffffff', font=f_card_val)
        draw.text((485, 192), f"Rating: {worst['rating']}  •  K/D: {worst['kd']}", fill='#94a3b8', font=f_card_lbl)

    # Cabeçalho da Tabela
    y = 250
    draw.rounded_rectangle([(40, y), (860, y + 44)], radius=8, fill='#161a1d')
    draw.text((60, y + 13), "RANK", fill='#94a3b8', font=f_th)
    draw.text((140, y + 13), "JOGADOR", fill='#94a3b8', font=f_th)
    draw.text((480, y + 13), "JOGOS", fill='#94a3b8', font=f_th)
    draw.text((575, y + 13), "K/D", fill='#94a3b8', font=f_th)
    draw.text((665, y + 13), "HS%", fill='#94a3b8', font=f_th)
    draw.text((760, y + 13), "RATING", fill='#94a3b8', font=f_th)

    # Linhas da Tabela
    y += 52
    for idx, p in enumerate(ranking, start=1):
        bg_row = '#1f2326' if idx % 2 == 1 else '#181c1f'
        draw.rounded_rectangle([(40, y), (860, y + 48)], radius=6, fill=bg_row)

        cor_rank = '#facc15' if idx == 1 else ('#cbd5e1' if idx == 2 else ('#d97706' if idx == 3 else '#64748b'))
        draw.text((65, y + 14), f"#{idx}", fill=cor_rank, font=f_td_bold)
        draw.text((140, y + 14), f"{p['nick']}#{p['player_tag']}"[:24], fill='#ffffff', font=f_td_bold)
        draw.text((495, y + 14), str(p['partidas']), fill='#cbd5e1', font=f_td)
        draw.text((575, y + 14), str(p['kd']), fill='#ffffff', font=f_td_bold)
        draw.text((665, y + 14), f"{p['hs_medio']}%", fill='#cbd5e1', font=f_td)
        draw.text((765, y + 14), str(p['rating']), fill='#ff4655', font=f_td_bold)

        y += altura_linha

    buffer = io.BytesIO()
    img.save(buffer, format='PNG')
    buffer.seek(0)
    return buffer