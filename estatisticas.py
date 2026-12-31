"""Consultas do painel, do ranking e das comparações."""
import math
from itertools import groupby

import cache
import jogadores
from agentes import CLASSES
from banco import conectar, linha, linhas
from periodos import agora_brt, anterior, ler_data, limites, mes_atual, semana_atual, FORMATO

CACHE_SEGUNDOS = 300
# Duração de uma partida comum, usada para comparar scores de partidas com tamanhos diferentes
RODADAS_PADRAO = 22

DATA = "CAST(s.date AS TIMESTAMP)"
AGREGADOS = f"""
    COUNT(*) AS partidas,
    COALESCE(SUM(s.kills), 0) AS total_kills, COALESCE(AVG(s.kills), 0) AS media_kills,
    COALESCE(SUM(s.deaths), 0) AS total_deaths,
    COALESCE(AVG(s.score), 0) AS score_medio,
    COALESCE(AVG(COALESCE(s.score * {RODADAS_PADRAO}.0 / NULLIF(s.rounds, 0), s.score)), 0) AS score_ajustado,
    COALESCE(AVG(s.headshot_percent), 0) AS hs_medio,
    COUNT(*) FILTER (WHERE s.result = 'Vitória') AS vitorias,
    COUNT(*) FILTER (WHERE s.result = 'Empate') AS empates,
    AVG(NULLIF(s.enemy_avg_tier, 0)) AS enemy_avg_medio,
    AVG(s.assists) AS media_assists,
    SUM(s.score) FILTER (WHERE s.rounds > 0) * 1.0 / NULLIF(SUM(s.rounds), 0) AS acs,
    SUM(s.damage) FILTER (WHERE s.rounds > 0) * 1.0
        / NULLIF(SUM(s.rounds) FILTER (WHERE s.damage IS NOT NULL), 0) AS adr,
    SUM(s.first_bloods) AS first_bloods, SUM(s.first_deaths) AS first_deaths
"""


def taxa_vitorias(vitorias, partidas, empates):
    """Win rate sem contar empates, a mesma regra em todas as telas."""
    decididas = partidas - empates
    return round(vitorias / decididas * 100, 1) if decididas > 0 else 0.0


def _completar(r):
    """Arredonda e calcula o que depende de mais de uma coluna."""
    for coluna in ('total_kills', 'total_deaths'):
        r[coluna] = int(r[coluna])
    r['kd'] = round(r['total_kills'] / r['total_deaths'], 2) if r['total_deaths'] else float(r['total_kills'])
    r['win_rate'] = taxa_vitorias(r['vitorias'], r['partidas'], r['empates'])
    r['media_kills'], r['hs_medio'] = round(r['media_kills'], 1), round(r['hs_medio'], 1)
    r['score_medio'] = round(r['score_medio'])
    for coluna in ('media_assists', 'acs', 'adr'):
        r[coluna] = round(r[coluna], 1) if r[coluna] is not None else None
    return r


def calcular_rating(registros):
    """Rating com K/D, win rate, score, volume e peso pelo elo dos adversários."""
    notas = []
    for r in map(_completar, registros):
        elo_rival = 12.0 if r['enemy_avg_medio'] is None else r['enemy_avg_medio']
        r['enemy_avg_medio'] = round(elo_rival, 1)
        fator_rival = min(max(1 + (elo_rival - 12) * 0.015, 0.80), 1.30)
        n = r['partidas']
        # Volume com retorno decrescente: ln(P + 1) * WR² * P / (P + 10)
        volume = math.log1p(n) * (r['win_rate'] / 100) ** 2 * n / (n + 10)
        notas.append(fator_rival * (
            r['kd'] * 42 + r['win_rate'] * 0.35 + round(r['score_ajustado']) * 0.015
            + volume * 20 + r['hs_medio'] * 0.2 + r['media_kills'] * 0.8
        ))
    # Poucas partidas puxam a nota para a média do grupo (como 5 partidas "medianas" extras)
    peso_media, media = 5, sum(notas) / len(notas) if notas else 0
    for r, nota in zip(registros, notas):
        r['rating'] = round((r['partidas'] * nota + peso_media * media) / (r['partidas'] + peso_media), 1)
    return registros


def _ordenar(registros):
    return sorted(registros, key=lambda r: (r['rating'], r['kd'], r['score_medio']), reverse=True)


def _ranking(conn, inicio, fim):
    return _ordenar(calcular_rating(linhas(conn, f"""
        SELECT p.id_player, TRIM(p.nick) AS nick, TRIM(p.player_tag) AS player_tag, {AGREGADOS}
        FROM player p JOIN stats s ON p.id_player = s.id_player
        WHERE {DATA} >= :inicio AND {DATA} < :fim
        GROUP BY p.id_player, p.nick, p.player_tag
    """, inicio=inicio, fim=fim)))


def periodos_disponiveis(conn, periodo, id_player=None):
    unidade = 'month' if periodo == 'month' else 'week'
    filtro = "WHERE s.id_player = :id" if id_player else ""
    return [r['p'] for r in linhas(conn, f"""
        SELECT DISTINCT TO_CHAR(DATE_TRUNC('{unidade}', {DATA}), 'YYYY-MM-DD') AS p
        FROM stats s {filtro} ORDER BY p DESC
    """, **({"id": id_player} if id_player else {})) if r['p']]


# ---------- Ranking ----------

def leaderboard(periodo='week', referencia=None):
    periodo = 'month' if periodo == 'month' else 'week'
    inicio, fim = limites(periodo, referencia)
    # O período atual entra na chave para o cache não atravessar a virada da semana ou do mês
    chave = ('ranking', periodo, inicio, semana_atual(), mes_atual())
    return cache.lembrar(chave, CACHE_SEGUNDOS, lambda: _montar_leaderboard(periodo, inicio, fim))


def _montar_leaderboard(periodo, inicio, fim):
    with conectar() as conn:
        disponiveis = periodos_disponiveis(conn, periodo)
        ranking = _ranking(conn, inicio, fim)
        passado = {r['id_player']: (i, r['rating'])
                   for i, r in enumerate(_ranking(conn, anterior(periodo, inicio), inicio), 1)} if ranking else {}
        por_classe = calcular_rating(linhas(conn, f"""
            SELECT p.id_player, TRIM(p.nick) AS nick, TRIM(p.player_tag) AS player_tag, s.class, {AGREGADOS}
            FROM player p JOIN stats s ON p.id_player = s.id_player
            WHERE {DATA} >= :inicio AND {DATA} < :fim AND s.class = ANY(:classes)
            GROUP BY p.id_player, p.nick, p.player_tag, s.class
        """, inicio=inicio, fim=fim, classes=list(CLASSES))) if ranking else []

    for r in ranking:
        r['posicao_anterior'], r['rating_anterior'] = passado.get(r['id_player'], (None, None))

    destaques = None
    if ranking:
        def maior(campo):
            return max(ranking, key=lambda r: r[campo])
        destaques = {
            "mvp": ranking[0], "worst": ranking[-1], "top_kills": maior('media_kills'),
            "most_deaths": maior('total_deaths'), "top_hs": maior('hs_medio'), "most_wins": maior('vitorias')
        }
    referencia = inicio.strftime(FORMATO)
    return {
        "period": periodo,
        "week_start": referencia if periodo == 'week' else None,
        "month_start": referencia if periodo == 'month' else None,
        "current_week": semana_atual(), "current_month": mes_atual(),
        "available_periods": disponiveis,
        "highlights": destaques,
        "best_by_class": {
            c: _ordenar([r for r in por_classe if r['class'] == c])[0]
            for c in CLASSES if any(r['class'] == c for r in por_classe)
        },
        "ranking": ranking
    }


# ---------- Perfil ----------

def _resumo(conn, id_player, inicio=None, fim=None):
    filtros = ["s.id_player = :id"]
    parametros = {"id": id_player}
    if inicio:
        filtros.append(f"{DATA} >= :inicio")
        parametros["inicio"] = inicio
    if fim:
        filtros.append(f"{DATA} < :fim")
        parametros["fim"] = fim
    r = linha(conn, f"SELECT {AGREGADOS} FROM stats s WHERE {' AND '.join(filtros)}", **parametros)
    return _completar(r) if r['partidas'] else None


def painel(id_player, semana=None):
    """Perfil, partidas da semana e resumo da semana anterior. O elo ao vivo vem em outra rota."""
    inicio, fim = limites('week', semana)
    with conectar() as conn:
        perfil = jogadores.buscar(conn, id_player)
        if not perfil:
            return None
        partidas = linhas(conn, f"""
            SELECT CAST(s.match_id AS TEXT) AS match_id, TO_CHAR({DATA}, 'YYYY-MM-DD HH24:MI:SS') AS date,
                   s.agent, s.class, s.map, s.result, s.kills, s.deaths, s.assists, s.score,
                   s.headshot_percent, s.rounds, s.damage, s.first_bloods, h.mudanca AS rr
            FROM stats s
            LEFT JOIN rr_historico h ON h.id_player = s.id_player AND h.match_id = CAST(s.match_id AS TEXT)
            WHERE s.id_player = :id AND {DATA} >= :inicio AND {DATA} < :fim
            ORDER BY {DATA} DESC
        """, id=id_player, inicio=inicio, fim=fim)
        return {
            "profile": {
                "id_player": perfil['id_player'], "nick": perfil['nick'], "tag": perfil['tag'],
                "card_url": perfil['card_url'], "rank": jogadores.elo_guardado(perfil)
            },
            "matches": partidas,
            "previous": _resumo(conn, id_player, anterior('week', inicio), inicio),
            "week_start": inicio.strftime(FORMATO),
            "current_week": semana_atual(),
            "available_weeks": periodos_disponiveis(conn, 'week', id_player)
        }


def _desde(periodo):
    """Converte 'mes', 'trimestre' ou 'tudo' na data inicial."""
    dias = {'mes': 30, 'trimestre': 90}.get(periodo)
    if not dias:
        return ler_data('2000-01-01')
    hoje = agora_brt().replace(hour=0, minute=0, second=0, microsecond=0)
    return hoje.fromordinal(hoje.toordinal() - dias)


def desempenho(id_player, periodo='tudo'):
    """Rendimento por mapa e por agente."""
    desde = _desde(periodo)
    with conectar() as conn:
        def por(coluna):
            return [_completar(r) for r in linhas(conn, f"""
                SELECT s.{coluna} AS nome, {AGREGADOS} FROM stats s
                WHERE s.id_player = :id AND {DATA} >= :desde
                GROUP BY s.{coluna} ORDER BY COUNT(*) DESC, nome
            """, id=id_player, desde=desde)]
        return {"total": _resumo(conn, id_player, desde), "mapas": por('map'), "agentes": por('agent')}


def evolucao_elo(id_player):
    with conectar() as conn:
        pontos = linhas(conn, """
            SELECT match_id, TO_CHAR(data, 'YYYY-MM-DD HH24:MI:SS') AS data, tier, tier_nome, rr, mudanca, elo
            FROM rr_historico WHERE id_player = :id ORDER BY data DESC LIMIT 200
        """, id=id_player)
        semanas = linhas(conn, """
            SELECT TO_CHAR(DATE_TRUNC('week', data), 'YYYY-MM-DD') AS semana,
                   COALESCE(SUM(mudanca), 0) AS saldo, COUNT(*) AS partidas
            FROM rr_historico WHERE id_player = :id GROUP BY 1 ORDER BY 1 DESC LIMIT 12
        """, id=id_player)
    return {"partidas": pontos[::-1], "semanas": semanas[::-1]}


def comparar(a, b, periodo='tudo'):
    desde = _desde(periodo)
    with conectar() as conn:
        lados = []
        for id_player in (a, b):
            perfil = jogadores.buscar(conn, id_player)
            if not perfil:
                return None
            lados.append({
                "id_player": id_player, "nick": perfil['nick'], "tag": perfil['tag'], "card_url": perfil['card_url'],
                "rank": jogadores.elo_guardado(perfil), "resumo": _resumo(conn, id_player, desde)
            })
        juntos = linha(conn, f"""
            SELECT COUNT(*) FILTER (WHERE s.result = o.result) AS mesmo_time,
                   COUNT(*) FILTER (WHERE s.result = o.result AND s.result = 'Vitória') AS vitorias,
                   COUNT(*) FILTER (WHERE s.result = 'Vitória' AND o.result = 'Derrota') AS a_venceu,
                   COUNT(*) FILTER (WHERE s.result = 'Derrota' AND o.result = 'Vitória') AS b_venceu
            FROM stats s JOIN stats o ON o.match_id = s.match_id AND o.id_player = :b
            WHERE s.id_player = :a AND {DATA} >= :desde
        """, a=a, b=b, desde=desde)
    return {"jogadores": lados, "juntos": juntos}


# ---------- Grupo ----------

def duplas(periodo='tudo', minimo=3):
    return cache.lembrar(('duplas', periodo, agora_brt().date()), CACHE_SEGUNDOS, lambda: _montar_duplas(periodo, minimo))


def _montar_duplas(periodo, minimo):
    # Mesmo resultado na mesma partida quer dizer mesmo time (só o empate deixa dúvida)
    desde = _desde(periodo)
    with conectar() as conn:
        pares = linhas(conn, f"""
            SELECT s.id_player AS a, o.id_player AS b, COUNT(*) AS partidas,
                   COUNT(*) FILTER (WHERE s.result = 'Vitória') AS vitorias,
                   COUNT(*) FILTER (WHERE s.result = 'Empate') AS empates
            FROM stats s JOIN stats o
              ON o.match_id = s.match_id AND o.id_player > s.id_player AND o.result = s.result
            WHERE {DATA} >= :desde GROUP BY 1, 2 HAVING COUNT(*) >= :minimo
        """, desde=desde, minimo=minimo)
        individuais = {r['id_player']: r for r in linhas(conn, f"""
            SELECT p.id_player, TRIM(p.nick) AS nick, COUNT(*) AS partidas,
                   COUNT(*) FILTER (WHERE s.result = 'Vitória') AS vitorias,
                   COUNT(*) FILTER (WHERE s.result = 'Empate') AS empates
            FROM player p JOIN stats s ON s.id_player = p.id_player
            WHERE {DATA} >= :desde GROUP BY p.id_player, p.nick
        """, desde=desde)}
    resposta = []
    for par in pares:
        lados = [individuais[par['a']], individuais[par['b']]]
        juntos = taxa_vitorias(par['vitorias'], par['partidas'], par['empates'])
        media = sum(taxa_vitorias(j['vitorias'], j['partidas'], j['empates']) for j in lados) / 2
        resposta.append({
            "jogadores": [{"id_player": j['id_player'], "nick": j['nick']} for j in lados],
            "partidas": par['partidas'], "vitorias": par['vitorias'],
            "win_rate": juntos, "sinergia": round(juntos - media, 1)
        })
    return sorted(resposta, key=lambda d: (d['win_rate'], d['partidas']), reverse=True)


def hall_da_fama():
    return cache.lembrar(('hall', semana_atual()), 1800, _montar_hall)


def _recorde(conn, titulo, expressao, unidade, filtro="TRUE"):
    r = linha(conn, f"""
        SELECT p.id_player, TRIM(p.nick) AS nick, {expressao} AS valor, CAST(s.match_id AS TEXT) AS match_id,
               s.agent, s.map, TO_CHAR({DATA}, 'YYYY-MM-DD') AS data
        FROM stats s JOIN player p ON p.id_player = s.id_player
        WHERE {expressao} IS NOT NULL AND {filtro} ORDER BY {expressao} DESC, {DATA} LIMIT 1
    """)
    return {"titulo": titulo, "unidade": unidade, **r} if r else None


def _montar_hall():
    atual = ler_data(semana_atual())
    with conectar() as conn:
        registros = linhas(conn, f"""
            SELECT TO_CHAR(DATE_TRUNC('week', {DATA}), 'YYYY-MM-DD') AS semana, p.id_player,
                   TRIM(p.nick) AS nick, {AGREGADOS}
            FROM player p JOIN stats s ON p.id_player = s.id_player
            WHERE {DATA} < :atual GROUP BY 1, p.id_player, p.nick ORDER BY 1
        """, atual=atual)
        recordes = [r for r in (
            _recorde(conn, 'Mais kills em uma partida', 's.kills', 'kills'),
            _recorde(conn, 'Mais assistências em uma partida', 's.assists', 'assistências'),
            _recorde(conn, 'Maior ACS', 'ROUND(s.score * 1.0 / NULLIF(s.rounds, 0))', 'ACS'),
            _recorde(conn, 'Mais first bloods em uma partida', 's.first_bloods', 'first bloods'),
            _recorde(conn, 'Maior headshot % (10+ kills)', 's.headshot_percent', '%', 's.kills >= 10'),
            _recorde(conn, 'Mais mortes em uma partida', 's.deaths', 'mortes')
        ) if r]
        resultados = linhas(conn, f"""
            SELECT s.id_player, TRIM(p.nick) AS nick, s.result FROM stats s JOIN player p ON p.id_player = s.id_player
            ORDER BY s.id_player, {DATA}
        """)

    semanas, contagem = [], {}
    for semana, grupo in groupby(registros, key=lambda r: r['semana']):
        ordem = _ordenar(calcular_rating(list(grupo)))
        mvp, pior = ordem[0], ordem[-1] if len(ordem) > 1 else None
        semanas.append({"semana": semana, **{
            papel: j and {"id_player": j['id_player'], "nick": j['nick'], "rating": j['rating'], "kd": j['kd']}
            for papel, j in (('mvp', mvp), ('pior', pior))
        }})
        for papel, j in (('mvps', mvp), ('piores', pior)):
            if j:
                contagem.setdefault(j['id_player'], {"id_player": j['id_player'], "nick": j['nick'], "mvps": 0, "piores": 0})[papel] += 1

    sequencias = []
    for id_player, grupo in groupby(resultados, key=lambda r: r['id_player']):
        grupo = list(grupo)
        for tipo, alvo in (('vitorias', 'Vitória'), ('derrotas', 'Derrota')):
            maior = seguida = 0
            for r in grupo:
                seguida = seguida + 1 if r['result'] == alvo else 0
                maior = max(maior, seguida)
            sequencias.append({"id_player": id_player, "nick": grupo[0]['nick'], "tipo": tipo,
                               "maior": maior, "atual": seguida})
    return {
        "semanas": semanas[::-1],
        "contagem": sorted(contagem.values(), key=lambda c: (c['mvps'], -c['piores']), reverse=True),
        "recordes": recordes,
        "sequencias": {tipo: sorted((s for s in sequencias if s['tipo'] == tipo and s['maior']),
                                    key=lambda s: s['maior'], reverse=True)[:5] for tipo in ('vitorias', 'derrotas')}
    }


def destaque_do_dia(dia, minimo=3):
    """Quem teve o melhor dia; None se o grupo jogou pouco."""
    with conectar() as conn:
        ranking = _ranking(conn, dia, dia.fromordinal(dia.toordinal() + 1))
    if sum(r['partidas'] for r in ranking) < minimo:
        return None
    return ranking[0]
