import io
import os
import time
import urllib.parse
from datetime import datetime, timedelta
import traceback
from concurrent.futures import ThreadPoolExecutor
from contextlib import nullcontext
import bcrypt
import numpy as np
import pandas as pd
import requests
from dotenv import load_dotenv
from PIL import Image, ImageDraw, ImageFont
from sqlalchemy import create_engine, text

load_dotenv()

api_key = os.getenv('API_KEY')
DATABASE_URL = os.getenv('DATABASE')
# pool_recycle: descarta conexões antes de o Neon suspender o banco por inatividade (5 min).
engine = create_engine(DATABASE_URL, pool_pre_ping=True, pool_recycle=240)

# Um jogador só é atualizado de novo depois deste intervalo
SYNC_PROPRIO_MINUTOS = 5
SYNC_GERAL_MINUTOS = 60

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

# Cache em memória para rank ao vivo via API: {id_player: (expires_at, rank_dict)}
_RANK_CACHE = {}
RANK_CACHE_TTL_SECONDS = 300

# Cache em memória do leaderboard: {(período, semana, mês, semana e mês atuais): (expira_em, dados)}
_LEADERBOARD_CACHE = {}
LEADERBOARD_CACHE_TTL_SECONDS = 300
LEADERBOARD_CACHE_MAX = 50


# ==========================================
# UTILITÁRIOS DE PERÍODO (SEMANA E MÊS - BRT)
# ==========================================

def get_current_week_start():
    """Retorna a segunda-feira da semana atual no horário de Brasília (YYYY-MM-DD)."""
    agora_br = datetime.utcnow() - timedelta(hours=3)
    segunda = agora_br - timedelta(days=agora_br.weekday())
    return segunda.strftime('%Y-%m-%d')


def get_current_month_start():
    """Retorna o primeiro dia do mês atual no horário de Brasília (YYYY-MM-01)."""
    agora_br = datetime.utcnow() - timedelta(hours=3)
    return agora_br.replace(day=1).strftime('%Y-%m-%d')


def get_week_bounds(week_start=None):
    """Retorna (inicio_str, fim_str, ws) exatos de uma semana fixa."""
    ws = week_start or get_current_week_start()
    inicio_dt = datetime.strptime(ws, '%Y-%m-%d')
    fim_dt = inicio_dt + timedelta(days=7)
    return inicio_dt.strftime('%Y-%m-%d 00:00:00'), fim_dt.strftime('%Y-%m-%d 00:00:00'), ws


def get_period_bounds(period='week', week_start=None, month_start=None):
    """Retorna (inicio_str, fim_str, ref_label) para 'week' ou 'month'."""
    if period == 'month':
        ref = month_start or get_current_month_start()
        inicio_dt = datetime.strptime(ref[:7] + '-01', '%Y-%m-%d')
        if inicio_dt.month == 12:
            fim_dt = inicio_dt.replace(year=inicio_dt.year + 1, month=1, day=1)
        else:
            fim_dt = inicio_dt.replace(month=inicio_dt.month + 1, day=1)
        return inicio_dt.strftime('%Y-%m-%d 00:00:00'), fim_dt.strftime('%Y-%m-%d 00:00:00'), inicio_dt.strftime('%Y-%m-%d')

    return get_week_bounds(week_start)


def _conexao(conn=None):
    """Reaproveita a conexão recebida ou abre uma nova."""
    return nullcontext(conn) if conn is not None else engine.connect()


def get_available_periods(period='week', id_player=None, conn=None):
    trunc_unit = 'month' if period == 'month' else 'week'
    try:
        if id_player:
            query = text(f"""
                SELECT DISTINCT TO_CHAR(DATE_TRUNC('{trunc_unit}', CAST(date AS TIMESTAMP)), 'YYYY-MM-DD') as periodo
                FROM stats
                WHERE id_player = :id
                ORDER BY periodo DESC
            """)
            params = {"id": id_player}
        else:
            query = text(f"""
                SELECT DISTINCT TO_CHAR(DATE_TRUNC('{trunc_unit}', CAST(date AS TIMESTAMP)), 'YYYY-MM-DD') as periodo
                FROM stats
                ORDER BY periodo DESC
            """)
            params = {}

        with _conexao(conn) as c:
            rows = c.execute(query, params).fetchall()
            return [row[0] for row in rows if row[0]]
    except Exception as e:
        print(f"[DB] Erro ao buscar períodos ({period}): {e}")
        return []


def get_available_weeks(id_player=None, conn=None):
    return get_available_periods(period='week', id_player=id_player, conn=conn)


# ==========================================
# AUTENTICAÇÃO E PERFIL (COM ELO AO VIVO)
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


def reservar_proximo_jogador(id_atual=None):
    """
    Escolhe o próximo jogador com dados velhos e já marca como atualizado, em um
    só comando, para que dois acessos ao mesmo tempo não busquem o mesmo jogador.
    O jogador `id_atual` (quem abriu o site) tem prioridade e intervalo menor.
    """
    with engine.connect() as conn:
        row = conn.execute(text("""
            WITH alvo AS (
                SELECT id_player, last_updated
                FROM player
                WHERE last_updated IS NULL
                   OR last_updated < NOW() - make_interval(mins => :geral)
                   OR (id_player = :atual AND last_updated < NOW() - make_interval(mins => :proprio))
                ORDER BY (id_player = :atual) DESC, last_updated ASC NULLS FIRST
                LIMIT 1
                FOR UPDATE SKIP LOCKED
            )
            UPDATE player p
            SET last_updated = NOW()
            FROM alvo
            WHERE p.id_player = alvo.id_player
            RETURNING p.id_player, p.nick, p.player_tag, alvo.last_updated
        """), {
            "atual": id_atual if id_atual is not None else -1,
            "geral": SYNC_GERAL_MINUTOS,
            "proprio": SYNC_PROPRIO_MINUTOS
        }).fetchone()
        conn.commit()
    if not row:
        return None
    return {"id_player": row[0], "nick": row[1].strip(), "tag": row[2].strip().lstrip('#'), "anterior": row[3]}


def devolver_jogador(jogador):
    """Desfaz a reserva para que o jogador seja tentado de novo."""
    with engine.connect() as conn:
        conn.execute(
            text("UPDATE player SET last_updated = :anterior WHERE id_player = :id"),
            {"anterior": jogador["anterior"], "id": jogador["id_player"]}
        )
        conn.commit()


def contar_desatualizados():
    with engine.connect() as conn:
        return conn.execute(text("""
            SELECT COUNT(*) FROM player
            WHERE last_updated IS NULL OR last_updated < NOW() - make_interval(mins => :geral)
        """), {"geral": SYNC_GERAL_MINUTOS}).scalar()


def fetch_live_rank(id_player, nick, tag):
    """Busca o rank atual via API da HenrikDev sem salvar no banco (cache de 5 min)."""
    agora = datetime.utcnow()
    cached = _RANK_CACHE.get(id_player)
    if cached and cached[0] > agora:
        return cached[1]

    nick_seguro = urllib.parse.quote(nick.strip())
    tag_segura = urllib.parse.quote(tag.strip().lstrip('#'))
    url = f"https://api.henrikdev.xyz/valorant/v2/mmr/na/{nick_seguro}/{tag_segura}"
    headers = {"Authorization": api_key}

    rank_data = {
        "tier": 0,
        "tier_name": "Unranked",
        "rr": 0,
        "icon_url": None
    }

    try:
        res = requests.get(url, headers=headers, timeout=10)
        if res.status_code == 200:
            data = res.json().get('data', {})
            current = data.get('current_data') or data
            images = current.get('images') or {}
            rank_data = {
                "tier": current.get('currenttier') or 0,
                "tier_name": current.get('currenttierpatched') or "Unranked",
                "rr": current.get('ranking_in_tier') or 0,
                "icon_url": images.get('small') or images.get('large')
            }
            _RANK_CACHE[id_player] = (agora + timedelta(seconds=RANK_CACHE_TTL_SECONDS), rank_data)
    except Exception as e:
        print(f"[HenrikDev] Erro ao buscar rank ao vivo ({nick}#{tag}): {e}")

    return rank_data


def get_player_profile(id_player, conn=None, com_rank=True):
    try:
        with _conexao(conn) as c:
            query = text("SELECT id_player, nick, player_tag, card_url FROM player WHERE id_player = :id")
            row = c.execute(query, {"id": id_player}).fetchone()
            if row:
                nick = row[1]
                tag = row[2]
                return {
                    "id_player": row[0],
                    "nick": nick,
                    "tag": tag,
                    "card_url": row[3],
                    "rank": fetch_live_rank(row[0], nick, tag) if com_rank else None
                }
    except Exception as e:
        print(f"[DB] Erro ao buscar perfil: {e}")
    return None


def get_painel_jogador(id_player, week=None):
    """Perfil, partidas e semanas em uma só conexão, com o rank buscado em paralelo."""
    with ThreadPoolExecutor(max_workers=1) as executor:
        rank = None
        with engine.connect() as conn:
            profile = get_player_profile(id_player, conn=conn, com_rank=False)
            if profile:
                rank = executor.submit(fetch_live_rank, id_player, profile["nick"], profile["tag"])
            partidas = get_historico_partidas(id_player, week, conn=conn)
            semanas = get_available_weeks(id_player, conn=conn)
        if profile:
            profile["rank"] = rank.result()
    return profile, partidas, semanas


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
    """Atualiza apenas o card_url do jogador no banco (elo não é persistido)."""
    if not card_url:
        return
    try:
        with engine.connect() as conn:
            conn.execute(text("""
                UPDATE player
                SET card_url = :card
                WHERE id_player = :id
            """), {"card": card_url, "id": id_player})
            conn.commit()
    except Exception as e:
        print(f"[DB] Erro ao atualizar card_url: {e}")


def sync_matches_for_all_registered(matches_data, all_players_map):
    """
    Recebe o JSON de partidas de um jogador e salva as estatísticas de TODOS
    os jogadores cadastrados que apareceram nessas partidas (Upsert atômico),
    incluindo a média de tier do time adversário (enemy_avg_tier).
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

        match_start = datetime.utcfromtimestamp(game_start) - timedelta(hours=3)
        date_str = match_start.strftime('%Y-%m-%d %H:%M:%S')
        week_num = match_start.isocalendar()[1]
        mapa = metadata.get('map', 'Unknown')

        rondas_red = teams.get('red', {}).get('rounds_won', 0)
        rondas_blue = teams.get('blue', {}).get('rounds_won', 0)

        all_p_list = players_block.get('all_players', [])

        red_tiers = [
            p.get('currenttier') for p in all_p_list
            if p.get('team', '').lower() == 'red' and p.get('currenttier')
        ]
        blue_tiers = [
            p.get('currenttier') for p in all_p_list
            if p.get('team', '').lower() == 'blue' and p.get('currenttier')
        ]
        avg_red = round(sum(red_tiers) / len(red_tiers), 2) if red_tiers else 0.0
        avg_blue = round(sum(blue_tiers) / len(blue_tiers), 2) if blue_tiers else 0.0

        for p in all_p_list:
            chave = (p.get('name', '').lower().strip(), p.get('tag', '').lower().strip())
            if chave not in all_players_map:
                continue

            id_player = all_players_map[chave]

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

            if equipa == 'red':
                enemy_avg_tier = avg_blue
            elif equipa == 'blue':
                enemy_avg_tier = avg_red
            else:
                enemy_avg_tier = 0.0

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
                'map': mapa,
                'enemy_avg_tier': enemy_avg_tier
            })

    if not registros:
        return 0, cards_encontrados

    upsert_sql = text("""
        INSERT INTO stats (
            id_player, date, week, agent, kills, deaths, score,
            headshot_percent, class, match_id, result, map, enemy_avg_tier
        )
        VALUES (
            :id_player, :date, :week, :agent, :kills, :deaths, :score,
            :headshot_percent, :class, :match_id, :result, :map, :enemy_avg_tier
        )
        ON CONFLICT (id_player, match_id) DO NOTHING
    """)

    with engine.connect() as conn:
        # Envia todas as linhas de uma vez; rowcount soma só as que eram novas
        inseridos = conn.execute(upsert_sql, registros).rowcount
        conn.commit()

    return inseridos, cards_encontrados


def sincronizar_desatualizados(id_atual=None, limite_segundos=8, pausa=0):
    """
    Atualiza, um a um, os jogadores com dados velhos até acabar a fila ou o tempo.
    É chamada quando alguém abre o site e pelas tarefas do próprio backend (tarefas.py).
    """
    inicio = time.monotonic()
    novas_total = 0
    relatorio = []
    status = "ok"
    players_map = None

    while time.monotonic() - inicio < limite_segundos:
        jogador = reservar_proximo_jogador(id_atual)
        if not jogador:
            break
        if players_map is None:
            players_map = {
                (j['nick'].lower(), j['tag'].lower()): j['id_player'] for j in get_all_players()
            }

        nome = f"{jogador['nick']}#{jogador['tag']}"
        try:
            matches_data, status_code = fetch_latest_matches(jogador['nick'], jogador['tag'], size=10)
            if status_code == 429:
                devolver_jogador(jogador)
                relatorio.append({"jogador": nome, "status": "rate_limit_429"})
                status = "rate_limit"
                break
            if status_code == 200 and matches_data:
                novas, cards = sync_matches_for_all_registered(matches_data, players_map)
                update_player_profile(
                    jogador['id_player'], jogador['nick'], jogador['tag'], cards.get(jogador['id_player'])
                )
                novas_total += novas
                relatorio.append({"jogador": nome, "status": "atualizado", "novas_linhas_salvas": novas})
            else:
                relatorio.append({"jogador": nome, "status": "sem_dados", "http_status": status_code})
        except Exception as e:
            print(f"[Sync] Erro ao sincronizar {nome}: {e}")
            relatorio.append({"jogador": nome, "status": "erro"})

        if pausa:
            time.sleep(pausa)

    if novas_total:
        _LEADERBOARD_CACHE.clear()

    return {
        "status": status,
        "novas_partidas": novas_total,
        "restantes": contar_desatualizados(),
        "detalhes": relatorio
    }


# ==========================================
# CONSULTAS DO DASHBOARD E LEADERBOARD
# ==========================================

def get_historico_partidas(id_player, week_start=None, conn=None):
    inicio, fim, _ = get_week_bounds(week_start)
    try:
        query = text("""
            SELECT * FROM stats
            WHERE id_player = :id
              AND CAST(date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
            ORDER BY CAST(date AS TIMESTAMP) DESC
        """)
        with _conexao(conn) as c:
            df = pd.read_sql(query, c, params={"id": id_player, "inicio": inicio, "fim": fim})
        if df.empty:
            return []
        df['date'] = df['date'].astype(str)
        return df.to_dict(orient='records')
    except Exception as e:
        print(f"[DB] Erro ao ler histórico: {e}")
        return []


def reservar_resumo(semana):
    """Marca o resumo da semana como enviado. Devolve False se outro envio já o fez."""
    with engine.connect() as conn:
        conn.execute(text("""
            CREATE TABLE IF NOT EXISTS resumo_semanal (
                semana VARCHAR(10) PRIMARY KEY,
                enviado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )
        """))
        res = conn.execute(
            text("INSERT INTO resumo_semanal (semana) VALUES (:semana) ON CONFLICT DO NOTHING"),
            {"semana": semana}
        )
        conn.commit()
        return res.rowcount == 1


def liberar_resumo(semana):
    """Desfaz a marca quando o envio falhou, para permitir nova tentativa."""
    with engine.connect() as conn:
        conn.execute(text("DELETE FROM resumo_semanal WHERE semana = :semana"), {"semana": semana})
        conn.commit()


def _calcular_rating(df):
    """Fórmula unificada de Rating com K/D, Win Rate, Score, volume e peso pelo elo dos adversários."""
    for col in ['partidas', 'total_kills', 'total_deaths', 'vitorias']:
        df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0)

    for col in ['media_kills', 'score_medio', 'hs_medio']:
        df[col] = pd.to_numeric(df[col], errors='coerce').fillna(0.0)

    df['partidas'] = df['partidas'].astype(int)
    df['total_kills'] = df['total_kills'].astype(int)
    df['total_deaths'] = df['total_deaths'].astype(int)
    df['vitorias'] = df['vitorias'].astype(int)

    df['kd'] = df.apply(
        lambda r: round(r['total_kills'] / r['total_deaths'], 2) if r['total_deaths'] > 0 else float(r['total_kills']),
        axis=1
    )
    df['media_kills'] = df['media_kills'].round(1)
    df['score_medio'] = df['score_medio'].round(0).astype(int)
    df['hs_medio'] = df['hs_medio'].round(1)
    df['win_rate'] = df.apply(
        lambda r: round((r['vitorias'] / r['partidas']) * 100, 1) if r['partidas'] > 0 else 0.0,
        axis=1
    )

    if 'enemy_avg_medio' in df.columns:
        avg_enemy = pd.to_numeric(df['enemy_avg_medio'], errors='coerce').fillna(12.0)
    else:
        avg_enemy = pd.Series([12.0] * len(df), index=df.index)

    df['enemy_avg_medio'] = avg_enemy.round(1)
    fator_elo_inimigo = (1.0 + ((avg_enemy - 12.0) * 0.015)).clip(lower=0.80, upper=1.30)

    # Volume com retorno decrescente: ln(P + 1) * WR² * P / (P + 10)
    # win_rate está em 0-100, por isso a divisão para voltar a 0-1
    volume = (
        np.log1p(df['partidas']) *
        (df['win_rate'] / 100) ** 2 *
        (df['partidas'] / (df['partidas'] + 10))
    )

    base_rating = (
        (df['kd'] * 42) +
        (df['win_rate'] * 0.35) +
        (df['score_medio'] * 0.015) +
        (volume * 20) +
        (df['hs_medio'] * 0.2) +
        (df['media_kills'] * 0.8)
    )
    nota = base_rating * fator_elo_inimigo

    # Poucas partidas puxam a nota para a média do grupo (como 5 partidas "medianas" extras)
    peso_media = 5
    df['rating'] = (
        (df['partidas'] * nota + peso_media * nota.mean()) / (df['partidas'] + peso_media)
    ).round(1)
    return df


def get_leaderboard(week_start=None, period='week', month_start=None):
    # O período atual entra na chave para o cache não atravessar a virada da semana ou do mês
    chave = (period, week_start, month_start, get_current_week_start(), get_current_month_start())
    guardado = _LEADERBOARD_CACHE.get(chave)
    if guardado and guardado[0] > time.monotonic():
        return guardado[1]

    with engine.connect() as conn:
        dados = _montar_leaderboard(conn, week_start, period, month_start)

    # Resultado vazio não é guardado: pode ser uma falha momentânea do banco
    if dados.get('ranking'):
        if len(_LEADERBOARD_CACHE) >= LEADERBOARD_CACHE_MAX:
            _LEADERBOARD_CACHE.clear()
        _LEADERBOARD_CACHE[chave] = (time.monotonic() + LEADERBOARD_CACHE_TTL_SECONDS, dados)
    return dados


def _montar_leaderboard(conn, week_start, period, month_start):
    periodo_tipo = 'month' if period == 'month' else 'week'
    inicio, fim, ref_label = get_period_bounds(periodo_tipo, week_start=week_start, month_start=month_start)
    current_period = get_current_month_start() if periodo_tipo == 'month' else get_current_week_start()
    available_periods = get_available_periods(periodo_tipo, conn=conn)

    base_empty = {
        "period": periodo_tipo,
        "week_start": ref_label if periodo_tipo == 'week' else None,
        "month_start": ref_label if periodo_tipo == 'month' else None,
        "current_week": get_current_week_start(),
        "current_month": get_current_month_start(),
        "current_period": current_period,
        "available_weeks": available_periods if periodo_tipo == 'week' else [],
        "available_months": available_periods if periodo_tipo == 'month' else [],
        "available_periods": available_periods,
        "highlights": None,
        "best_by_class": {},
        "ranking": []
    }

    try:
        query_geral = text("""
            SELECT p.id_player, p.nick, p.player_tag,
                   COUNT(DISTINCT s.match_id) as partidas,
                   COALESCE(SUM(s.kills), 0) as total_kills,
                   COALESCE(AVG(s.kills), 0) as media_kills,
                   COALESCE(SUM(s.deaths), 0) as total_deaths,
                   COALESCE(AVG(s.score), 0) as score_medio,
                   COALESCE(AVG(s.headshot_percent), 0) as hs_medio,
                   COALESCE(SUM(CASE WHEN s.result = 'Vitória' THEN 1 ELSE 0 END), 0) as vitorias,
                   AVG(NULLIF(s.enemy_avg_tier, 0)) as enemy_avg_medio
            FROM player p
            JOIN stats s ON p.id_player = s.id_player
            WHERE CAST(s.date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(s.date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
            GROUP BY p.id_player, p.nick, p.player_tag
        """)
        df = pd.read_sql(query_geral, conn, params={"inicio": inicio, "fim": fim})
        if df.empty:
            return base_empty

        df = _calcular_rating(df)
        df = df.sort_values(by=['rating', 'kd', 'score_medio'], ascending=False).reset_index(drop=True)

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
                   COALESCE(SUM(s.kills), 0) as total_kills,
                   COALESCE(AVG(s.kills), 0) as media_kills,
                   COALESCE(SUM(s.deaths), 0) as total_deaths,
                   COALESCE(AVG(s.score), 0) as score_medio,
                   COALESCE(AVG(s.headshot_percent), 0) as hs_medio,
                   COALESCE(SUM(CASE WHEN s.result = 'Vitória' THEN 1 ELSE 0 END), 0) as vitorias,
                   AVG(NULLIF(s.enemy_avg_tier, 0)) as enemy_avg_medio
            FROM player p
            JOIN stats s ON p.id_player = s.id_player
            WHERE CAST(s.date AS TIMESTAMP) >= CAST(:inicio AS TIMESTAMP)
              AND CAST(s.date AS TIMESTAMP) < CAST(:fim AS TIMESTAMP)
              AND s.class IN ('Duelist', 'Initiator', 'Controller', 'Sentinel')
            GROUP BY p.id_player, p.nick, p.player_tag, s.class
        """)
        df_class = pd.read_sql(query_classe, conn, params={"inicio": inicio, "fim": fim})
        best_by_class = {}

        if not df_class.empty:
            df_class = _calcular_rating(df_class)
            for role in ['Duelist', 'Initiator', 'Controller', 'Sentinel']:
                sub = df_class[df_class['class'] == role]
                if not sub.empty:
                    best_by_class[role] = sub.loc[sub['rating'].idxmax()].to_dict()

        return {
            "period": periodo_tipo,
            "week_start": ref_label if periodo_tipo == 'week' else None,
            "month_start": ref_label if periodo_tipo == 'month' else None,
            "current_week": get_current_week_start(),
            "current_month": get_current_month_start(),
            "current_period": current_period,
            "available_weeks": available_periods if periodo_tipo == 'week' else [],
            "available_months": available_periods if periodo_tipo == 'month' else [],
            "available_periods": available_periods,
            "highlights": highlights,
            "best_by_class": best_by_class,
            "ranking": df.to_dict(orient='records')
        }
    except Exception as e:
        print(f"[Leaderboard] Erro ao gerar ranking ({periodo_tipo}): {e}")
        traceback.print_exc()
        return base_empty


# ==========================================
# GERAÇÃO DE IMAGEM DO PLACAR (WHATSAPP)
# ==========================================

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

    draw.rectangle([(0, 0), (largura, 100)], fill='#1f2326')
    draw.rectangle([(0, 96), (largura, 100)], fill='#ff4655')
    draw.text((40, 22), "VALOSTATS  |  PLACAR SEMANAL", fill='#ffffff', font=f_titulo)
    draw.text((40, 66), f"Período: {periodo_fmt} (Seg 00:00 - Dom 23:59)", fill='#94a3b8', font=f_sub)

    mvp = hl.get('mvp')
    worst = hl.get('worst')

    if mvp:
        draw.rounded_rectangle([(40, 125), (435, 220)], radius=10, fill='#1f2326', outline='#facc15', width=2)
        draw.text((60, 140), "MVP DA SEMANA", fill='#facc15', font=f_card_lbl)
        draw.text((60, 162), f"{mvp['nick']}#{mvp['player_tag']}", fill='#ffffff', font=f_card_val)
        draw.text((60, 192), f"Rating: {mvp['rating']}  •  K/D: {mvp['kd']}", fill='#94a3b8', font=f_card_lbl)

    if worst:
        draw.rounded_rectangle([(465, 125), (860, 220)], radius=10, fill='#1f2326', outline='#ef4444', width=2)
        draw.text((485, 140), "PIOR DA SEMANA", fill='#ef4444', font=f_card_lbl)
        draw.text((485, 162), f"{worst['nick']}#{worst['player_tag']}", fill='#ffffff', font=f_card_val)
        draw.text((485, 192), f"Rating: {worst['rating']}  •  K/D: {worst['kd']}", fill='#94a3b8', font=f_card_lbl)

    y = 250
    draw.rounded_rectangle([(40, y), (860, y + 44)], radius=8, fill='#161a1d')
    draw.text((60, y + 13), "RANK", fill='#94a3b8', font=f_th)
    draw.text((140, y + 13), "JOGADOR", fill='#94a3b8', font=f_th)
    draw.text((480, y + 13), "JOGOS", fill='#94a3b8', font=f_th)
    draw.text((575, y + 13), "K/D", fill='#94a3b8', font=f_th)
    draw.text((665, y + 13), "HS%", fill='#94a3b8', font=f_th)
    draw.text((760, y + 13), "RATING", fill='#94a3b8', font=f_th)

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