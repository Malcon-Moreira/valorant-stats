"""Busca partidas e elo na API e grava no banco."""
import json
import time
from collections import Counter
from datetime import datetime, timezone

from sqlalchemy import text

import cache
import valorant_api
from agentes import classe_do_agente
from banco import conectar, linha, linhas
from periodos import BRT

# Um jogador só é atualizado de novo depois deste intervalo
SYNC_PROPRIO_MINUTOS = 5
SYNC_GERAL_MINUTOS = 60
# Depois disso, desiste de uma partida que a API não devolve
MAX_TENTATIVAS_PARTIDA = 3
TIER_MINIMO = 3


# ---------- Leitura do JSON da API ----------

def _numero(valor):
    return valor if isinstance(valor, (int, float)) else 0


def _primeiros_abates(kills):
    """Conta, por jogador, quem fez e quem sofreu o primeiro abate de cada round."""
    primeiro = {}
    for k in kills or []:
        if k.get('killer_puuid') == k.get('victim_puuid'):
            continue
        rodada, momento = k.get('round'), _numero(k.get('kill_time_in_round'))
        if rodada not in primeiro or momento < primeiro[rodada][0]:
            primeiro[rodada] = (momento, k.get('killer_puuid'), k.get('victim_puuid'))
    return Counter(p[1] for p in primeiro.values()), Counter(p[2] for p in primeiro.values())


def ler_partida(bruta):
    """Resume o JSON da API em um dicionário com o placar dos jogadores; None se vier incompleto."""
    meta, times = bruta.get('metadata') or {}, bruta.get('teams') or {}
    todos = (bruta.get('players') or {}).get('all_players') or []
    if not meta.get('matchid') or not meta.get('game_start') or not todos or not times:
        return None

    red, blue = times.get('red') or {}, times.get('blue') or {}
    rodadas_red, rodadas_blue = _numero(red.get('rounds_won')), _numero(blue.get('rounds_won'))
    fez, sofreu = _primeiros_abates(bruta.get('kills'))
    tem_kills = bool(bruta.get('kills'))

    jogadores = []
    for p in todos:
        s = p.get('stats') or {}
        tiros = [_numero(s.get(c)) for c in ('headshots', 'bodyshots', 'legshots')]
        jogadores.append({
            "puuid": p.get('puuid'), "nick": p.get('name') or '', "tag": p.get('tag') or '',
            "time": (p.get('team') or '').lower(), "agente": p.get('character') or 'Unknown',
            "tier": p.get('currenttier') or 0,
            "kills": _numero(s.get('kills')), "deaths": _numero(s.get('deaths')), "assists": _numero(s.get('assists')),
            "score": _numero(s.get('score')),
            "damage": p.get('damage_made'), "damage_received": p.get('damage_received'),
            "hs": round(tiros[0] / sum(tiros) * 100, 2) if sum(tiros) else 0.0,
            "first_bloods": fez[p.get('puuid')] if tem_kills else None,
            "first_deaths": sofreu[p.get('puuid')] if tem_kills else None,
            "card": (((p.get('assets') or {}).get('card')) or {}).get('wide')
        })
    return {
        "match_id": meta['matchid'],
        "inicio": datetime.fromtimestamp(meta['game_start'], BRT).strftime('%Y-%m-%d %H:%M:%S'),
        "mapa": meta.get('map') or 'Unknown',
        "rodadas": meta.get('rounds_played') or (rodadas_red + rodadas_blue) or None,
        "rodadas_red": rodadas_red, "rodadas_blue": rodadas_blue,
        "venceu": {"red": bool(red.get('has_won')), "blue": bool(blue.get('has_won'))},
        "jogadores": jogadores
    }


def _media_tier(jogadores, time_):
    tiers = [j['tier'] for j in jogadores if j['time'] == time_ and j['tier']]
    return round(sum(tiers) / len(tiers), 2) if tiers else 0.0


def linhas_de_stats(partida, cadastrados):
    """Uma linha por jogador cadastrado que esteve na partida."""
    registros = []
    for j in partida['jogadores']:
        for id_player in cadastrados.achar(j):
            if partida['venceu'].get(j['time']):
                resultado = 'Vitória'
            elif partida['rodadas_red'] == partida['rodadas_blue']:
                resultado = 'Empate'
            else:
                resultado = 'Derrota'
            rival = {'red': 'blue', 'blue': 'red'}.get(j['time'])
            registros.append({
                "id_player": id_player, "match_id": partida['match_id'], "date": partida['inicio'],
                "week": datetime.fromisoformat(partida['inicio']).isocalendar()[1],
                "agent": j['agente'], "class": classe_do_agente(j['agente']),
                "kills": j['kills'], "deaths": j['deaths'], "score": j['score'],
                "headshot_percent": j['hs'], "result": resultado, "map": partida['mapa'],
                "enemy_avg_tier": _media_tier(partida['jogadores'], rival) if rival else 0.0,
                "assists": j['assists'], "damage": j['damage'], "damage_received": j['damage_received'],
                "rounds": partida['rodadas'], "first_bloods": j['first_bloods'], "first_deaths": j['first_deaths']
            })
    return registros


class Cadastrados:
    """Encontra os jogadores do site dentro de uma partida, pelo PUUID ou pelo nick."""

    def __init__(self, jogadores):
        self.por_puuid, self.por_nome = {}, {}
        for j in jogadores:
            if j['puuid']:
                self.por_puuid.setdefault(j['puuid'], []).append(j['id_player'])
            else:
                self.por_nome.setdefault(self._nome(j['nick'], j['tag']), []).append(j['id_player'])

    @staticmethod
    def _nome(nick, tag):
        return nick.lower().strip(), tag.lower().strip().lstrip('#')

    def achar(self, jogador):
        return (self.por_puuid.get(jogador['puuid'], [])
                + self.por_nome.get(self._nome(jogador['nick'], jogador['tag']), []))


def carregar_cadastrados():
    with conectar() as conn:
        return Cadastrados(linhas(conn, "SELECT id_player, nick, player_tag AS tag, puuid FROM player WHERE situacao <> 'pendente'"))


# ---------- Gravação ----------

def salvar_partidas(brutas, cadastrados):
    """Grava o placar e as estatísticas. Devolve quantas linhas de jogador eram novas."""
    partidas = [p for p in map(ler_partida, brutas) if p]
    if not partidas:
        return 0
    registros = [r for p in partidas for r in linhas_de_stats(p, cadastrados)]
    cards = {}
    for p in partidas:
        for j in p['jogadores']:
            for id_player in cadastrados.achar(j) if j['card'] else ():
                cards.setdefault(id_player, (p['inicio'], j['card']))
                cards[id_player] = max(cards[id_player], (p['inicio'], j['card']))

    ids = [p['match_id'] for p in partidas]
    with conectar() as conn:
        existentes = {(r['id_player'], r['match_id']) for r in linhas(
            conn, "SELECT id_player, CAST(match_id AS TEXT) AS match_id FROM stats WHERE CAST(match_id AS TEXT) = ANY(:ids)",
            ids=ids
        )}
        conn.execute(text("""
            INSERT INTO partida (match_id, inicio, mapa, rodadas, rodadas_red, rodadas_blue, jogadores)
            VALUES (:match_id, :inicio, :mapa, :rodadas, :rodadas_red, :rodadas_blue, CAST(:jogadores AS JSONB))
            ON CONFLICT (match_id) DO NOTHING
        """), [{**{k: p[k] for k in ('match_id', 'inicio', 'mapa', 'rodadas', 'rodadas_red', 'rodadas_blue')},
                "jogadores": json.dumps([{k: v for k, v in j.items() if k != 'card'} for j in p['jogadores']])}
               for p in partidas])
        if registros:
            # Linhas antigas ganham só as colunas que ainda não tinham
            conn.execute(text("""
                INSERT INTO stats (
                    id_player, date, week, agent, kills, deaths, score, headshot_percent, class, match_id,
                    result, map, enemy_avg_tier, assists, damage, damage_received, rounds, first_bloods, first_deaths
                ) VALUES (
                    :id_player, :date, :week, :agent, :kills, :deaths, :score, :headshot_percent, :class, :match_id,
                    :result, :map, :enemy_avg_tier, :assists, :damage, :damage_received, :rounds,
                    :first_bloods, :first_deaths
                )
                ON CONFLICT (id_player, match_id) DO UPDATE SET
                    assists = EXCLUDED.assists, damage = EXCLUDED.damage,
                    damage_received = EXCLUDED.damage_received, rounds = EXCLUDED.rounds,
                    first_bloods = EXCLUDED.first_bloods, first_deaths = EXCLUDED.first_deaths
                WHERE stats.rounds IS NULL
            """), registros)
        for id_player, (_, card) in cards.items():
            conn.execute(text(
                "UPDATE player SET card_url = :card WHERE id_player = :id AND card_url IS DISTINCT FROM :card"
            ), {"card": card, "id": id_player})
        conn.execute(text("DELETE FROM partida_pendente WHERE match_id = ANY(:ids)"), {"ids": ids})
    cache.limpar()
    return sum((r['id_player'], r['match_id']) not in existentes for r in registros)


def _data_brt(iso):
    data = datetime.fromisoformat(iso.replace('Z', '+00:00'))
    if data.tzinfo is None:
        data = data.replace(tzinfo=timezone.utc)
    return data.astimezone(BRT).strftime('%Y-%m-%d %H:%M:%S')


def salvar_historico(jogador, historico):
    """
    Grava o RR de cada partida, o nick e o elo atuais. As partidas que ainda não temos
    entram na fila de busca. Devolve a subida de elo, se houve.
    """
    conta = historico.get('account') or {}
    entradas = [e for e in historico.get('history') or [] if e.get('match_id') and e.get('date')]
    registros = [{
        "id": jogador['id_player'], "match_id": e['match_id'], "data": _data_brt(e['date']),
        "tier": (e.get('tier') or {}).get('id'), "tier_nome": (e.get('tier') or {}).get('name'),
        "rr": e.get('rr'), "mudanca": e.get('last_change'), "elo": e.get('elo')
    } for e in entradas]
    atual = max(registros, key=lambda r: r['data']) if registros else None

    with conectar() as conn:
        antes = linha(conn, "SELECT tier FROM player WHERE id_player = :id FOR UPDATE", id=jogador['id_player'])
        if not antes:
            return None
        if conta.get('puuid') and conta.get('name') and conta.get('tag'):
            conn.execute(text("""
                UPDATE player SET puuid = :puuid, nick = :nick, player_tag = :tag WHERE id_player = :id
            """), {"puuid": conta['puuid'], "nick": conta['name'], "tag": conta['tag'], "id": jogador['id_player']})
        if registros:
            conn.execute(text("""
                INSERT INTO rr_historico (id_player, match_id, data, tier, tier_nome, rr, mudanca, elo)
                VALUES (:id, :match_id, :data, :tier, :tier_nome, :rr, :mudanca, :elo)
                ON CONFLICT (id_player, match_id) DO NOTHING
            """), registros)
            conn.execute(text("""
                INSERT INTO partida_pendente (match_id)
                SELECT m FROM UNNEST(CAST(:ids AS TEXT[])) AS m
                WHERE NOT EXISTS (SELECT 1 FROM partida WHERE partida.match_id = m)
                ON CONFLICT DO NOTHING
            """), {"ids": [r['match_id'] for r in registros]})
        if atual and atual['tier'] is not None:
            conn.execute(
                text("UPDATE player SET tier = :t, tier_nome = :n, rr = :r WHERE id_player = :id"),
                {"t": atual['tier'], "n": atual['tier_nome'], "r": atual['rr'], "id": jogador['id_player']}
            )

    subiu = atual and antes['tier'] and atual['tier'] and atual['tier'] > antes['tier'] >= TIER_MINIMO
    if not subiu:
        return None
    return {"id_player": jogador['id_player'], "nick": conta.get('name') or jogador['nick'],
            "tier": atual['tier'], "tier_nome": atual['tier_nome'], "match_id": atual['match_id']}


# ---------- Fila de jogadores ----------

def reservar_proximo_jogador(id_atual=None):
    """
    Escolhe o próximo jogador com dados velhos e já marca como atualizado, em um
    só comando, para que dois acessos ao mesmo tempo não busquem o mesmo jogador.
    O jogador `id_atual` (quem abriu o site) tem prioridade e intervalo menor.
    """
    with conectar() as conn:
        return linha(conn, """
            WITH alvo AS (
                SELECT id_player, last_updated FROM player
                WHERE situacao <> 'pendente' AND (
                    last_updated IS NULL
                    OR last_updated < NOW() - make_interval(mins => :geral)
                    OR (id_player = :atual AND last_updated < NOW() - make_interval(mins => :proprio)))
                ORDER BY (id_player = :atual) DESC, last_updated ASC NULLS FIRST
                LIMIT 1
                FOR UPDATE SKIP LOCKED
            )
            UPDATE player p SET last_updated = NOW()
            FROM alvo WHERE p.id_player = alvo.id_player
            RETURNING p.id_player, TRIM(p.nick) AS nick, LTRIM(TRIM(p.player_tag), '#') AS tag, p.puuid,
                      alvo.last_updated AS anterior
        """, atual=id_atual if id_atual is not None else -1, geral=SYNC_GERAL_MINUTOS, proprio=SYNC_PROPRIO_MINUTOS)


def _devolver(jogador):
    """Desfaz a reserva para que o jogador seja tentado de novo."""
    with conectar() as conn:
        conn.execute(text("UPDATE player SET last_updated = :anterior WHERE id_player = :id"),
                     {"anterior": jogador['anterior'], "id": jogador['id_player']})


def contar_desatualizados():
    with conectar() as conn:
        return linha(conn, """
            SELECT COUNT(*) AS n FROM player
            WHERE situacao <> 'pendente' AND (last_updated IS NULL OR last_updated < NOW() - make_interval(mins => :geral))
        """, geral=SYNC_GERAL_MINUTOS)['n']


def _sincronizar_jogador(jogador, cadastrados):
    """Devolve (partidas novas, subida de elo)."""
    subida, falha = None, None
    try:
        historico = valorant_api.historico_rr(jogador)
        if historico:
            subida = salvar_historico(jogador, historico)
            jogador['puuid'] = (historico.get('account') or {}).get('puuid') or jogador['puuid']
            if jogador['puuid']:
                ids = cadastrados.por_puuid.setdefault(jogador['puuid'], [])
                nome = cadastrados.por_nome.get(cadastrados._nome(jogador['nick'], jogador['tag']), [])
                if jogador['id_player'] in nome:
                    nome.remove(jogador['id_player'])
                if jogador['id_player'] not in ids:
                    ids.append(jogador['id_player'])
    except valorant_api.ApiIndisponivel as e:
        # O elo é um extra: as partidas ainda podem ser buscadas
        falha = e
    brutas = valorant_api.ultimas_partidas(jogador)
    if not brutas and falha:
        raise falha
    return salvar_partidas(brutas, cadastrados), subida


def sincronizar_desatualizados(id_atual=None, limite_segundos=8, pausa=0):
    """
    Atualiza, um a um, os jogadores com dados velhos até acabar a fila ou o tempo.
    É chamada quando alguém abre o site e pelas tarefas do próprio backend (tarefas.py).
    """
    inicio = time.monotonic()
    novas, subidas, status, cadastrados = 0, [], 'ok', None

    while time.monotonic() - inicio < limite_segundos:
        jogador = reservar_proximo_jogador(id_atual)
        if not jogador:
            break
        cadastrados = cadastrados or carregar_cadastrados()
        try:
            encontradas, subida = _sincronizar_jogador(jogador, cadastrados)
            novas += encontradas
            if subida:
                subidas.append(subida)
        except valorant_api.LimiteAtingido:
            _devolver(jogador)
            status = 'rate_limit'
            break
        except valorant_api.ApiIndisponivel as e:
            print(f"[Sync] {jogador['nick']}: {e}")
        if pausa:
            time.sleep(pausa)

    if novas:
        cache.limpar()
    return {"status": status, "novas_partidas": novas, "restantes": contar_desatualizados(), "subidas": subidas}


# ---------- Partidas que ficaram para trás ----------

def completar_partidas(maximo=20, pausa=2.5):
    """
    Busca, uma a uma, as partidas que a lista das 10 últimas não trouxe e as antigas
    que ainda não têm assistências, dano e placar. Devolve quantas linhas eram novas.
    """
    with conectar() as conn:
        fila = linhas(conn, """
            SELECT match_id FROM (
                SELECT match_id, 0 AS ordem, criada_em AS quando FROM partida_pendente WHERE tentativas < :max
                UNION ALL
                SELECT CAST(s.match_id AS TEXT), 1, MAX(CAST(s.date AS TIMESTAMP))
                FROM stats s
                WHERE s.rounds IS NULL
                  AND NOT EXISTS (SELECT 1 FROM partida_pendente pp WHERE pp.match_id = CAST(s.match_id AS TEXT))
                GROUP BY s.match_id
            ) f ORDER BY ordem, quando DESC LIMIT :limite
        """, max=MAX_TENTATIVAS_PARTIDA, limite=maximo)
    if not fila:
        return 0
    cadastrados, novas = carregar_cadastrados(), 0
    for item in fila:
        try:
            bruta = valorant_api.partida(item['match_id'])
        except valorant_api.LimiteAtingido:
            break
        except valorant_api.ApiIndisponivel as e:
            print(f"[Partidas] {e}")
            bruta = None
        if bruta and ler_partida(bruta):
            novas += salvar_partidas([bruta], cadastrados)
        else:
            with conectar() as conn:
                conn.execute(text("""
                    INSERT INTO partida_pendente (match_id, tentativas) VALUES (:id, 1)
                    ON CONFLICT (match_id) DO UPDATE SET tentativas = partida_pendente.tentativas + 1
                """), {"id": item['match_id']})
        time.sleep(pausa)
    return novas


def corrigir_classes():
    """Preenche a classe de partidas gravadas antes de o agente ser conhecido."""
    with conectar() as conn:
        for item in linhas(conn, "SELECT DISTINCT agent FROM stats WHERE class = 'Unknown' AND agent <> 'Unknown'"):
            classe = classe_do_agente(item['agent'])
            if classe != 'Unknown':
                conn.execute(text("UPDATE stats SET class = :c WHERE agent = :a AND class = 'Unknown'"),
                             {"c": classe, "a": item['agent']})


def buscar_placar(match_id):
    """Placar completo de uma partida; busca na API se ainda não estiver gravado."""
    sql = """
        SELECT match_id, TO_CHAR(inicio, 'YYYY-MM-DD HH24:MI:SS') AS inicio, mapa, rodadas,
               rodadas_red, rodadas_blue, jogadores
        FROM partida WHERE match_id = :id
    """
    with conectar() as conn:
        placar = linha(conn, sql, id=match_id)
        conhecida = placar or linha(
            conn, "SELECT 1 AS um FROM stats WHERE CAST(match_id AS TEXT) = :id LIMIT 1", id=match_id)
    # Só busca partidas que já são do site, para a rota não virar um atalho para a API
    if not conhecida:
        return None
    cadastrados = carregar_cadastrados()
    if not placar:
        bruta = valorant_api.partida(match_id)
        if not bruta:
            return None
        salvar_partidas([bruta], cadastrados)
        with conectar() as conn:
            placar = linha(conn, sql, id=match_id)
    # Quem é do site vira um link para o perfil; o identificador da Riot não sai daqui
    for j in placar['jogadores'] if placar else ():
        j['id_player'] = next(iter(cadastrados.achar(j)), None)
        j.pop('puuid', None)
    return placar
