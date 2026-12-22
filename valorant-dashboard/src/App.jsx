import React, { lazy, Suspense, useMemo, useRef, useState, useEffect } from 'react';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import Auth from './pages/Auth';
import {
  Crosshair, Target, Trophy, Swords, Crown,
  Calendar, User, Users, Filter, History, Activity, ThumbsDown, Skull
} from 'lucide-react';
import { API_URL } from './config';

// A biblioteca de gráficos é pesada; só é baixada quando há gráfico para mostrar
const MatchChart = lazy(() => import('./MatchChart'));

const PrivateRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  return token ? children : <Navigate to="/" />;
};

const VALORANT_API_CACHE_KEY = 'valostats_valorant_api_v1';
const VALORANT_API_TTL_MS = 24 * 60 * 60 * 1000;

const formatWeekRange = (weekStartStr) => {
  if (!weekStartStr) return '';
  const start = new Date(`${weekStartStr}T12:00:00`);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  const fmt = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
  return `${fmt(start)} a ${fmt(end)}`;
};

const formatMonthLabel = (monthStartStr) => {
  if (!monthStartStr) return '';
  const [year, month] = monthStartStr.split('-');
  const d = new Date(Number(year), Number(month) - 1, 1);
  return d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};

function useValorantAssets() {
  const [assets, setAssets] = useState({
    agents: {},
    roles: {},
    maps: {},
    tiers: {}
  });

  useEffect(() => {
    let active = true;

    const buildAssets = (agentsJson, mapsJson, tiersJson) => {
      const agents = {};
      const roles = {};
      const maps = {};
      const tiers = {};

      (agentsJson?.data || []).forEach((ag) => {
        if (!ag?.displayName) return;
        const key = ag.displayName.toLowerCase().trim();
        agents[key] = {
          name: ag.displayName,
          icon: ag.displayIcon || ag.bustPortrait || null,
          roleName: ag.role?.displayName || null,
          roleIcon: ag.role?.displayIcon || null
        };
        if (ag.role?.displayName && ag.role?.displayIcon) {
          roles[ag.role.displayName.toLowerCase().trim()] = {
            name: ag.role.displayName,
            icon: ag.role.displayIcon
          };
        }
      });

      (mapsJson?.data || []).forEach((mp) => {
        if (!mp?.displayName) return;
        const key = mp.displayName.toLowerCase().trim();
        maps[key] = {
          name: mp.displayName,
          icon: mp.listViewIcon || mp.splash || null
        };
      });

      const sets = tiersJson?.data || [];
      const latestSet = sets[sets.length - 1];
      (latestSet?.tiers || []).forEach((t) => {
        const icon = t?.smallIcon || t?.largeIcon || null;
        if (typeof t?.tier === 'number') {
          tiers[String(t.tier)] = { name: t.tierName || '', icon };
        }
        if (t?.tierName) {
          tiers[t.tierName.toLowerCase().trim()] = { name: t.tierName, icon };
        }
      });

      return { agents, roles, maps, tiers };
    };

    try {
      const raw = sessionStorage.getItem(VALORANT_API_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.ts && Date.now() - parsed.ts < VALORANT_API_TTL_MS && parsed?.data) {
          if (active) setAssets(parsed.data);
          return () => { active = false; };
        }
      }
    } catch (_) {
      // Ignora erro de acesso ao sessionStorage
    }

    Promise.all([
      fetch('https://valorant-api.com/v1/agents?isPlayableCharacter=true&language=en-US').then(r => r.ok ? r.json() : null),
      fetch('https://valorant-api.com/v1/maps?language=en-US').then(r => r.ok ? r.json() : null),
      fetch('https://valorant-api.com/v1/competitivetiers?language=en-US').then(r => r.ok ? r.json() : null)
    ])
      .then(([agentsJson, mapsJson, tiersJson]) => {
        if (!active) return;
        const built = buildAssets(agentsJson, mapsJson, tiersJson);
        setAssets(built);
        try {
          sessionStorage.setItem(VALORANT_API_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: built }));
        } catch (_) {
          // Ignora limite de quota do sessionStorage
        }
      })
      .catch((err) => {
        console.error('[Valorant-API] Erro ao carregar assets:', err);
      });

    return () => { active = false; };
  }, []);

  return assets;
}

function AgentVisual({ name, assets, sizeClass = 'w-6 h-6', showLabel = true }) {
  const item = assets?.agents?.[String(name || '').toLowerCase().trim()];
  if (!item?.icon) return <span>{name || '-'}</span>;

  return (
    <span className="inline-flex items-center gap-2" title={item.name}>
      <img
        src={item.icon}
        alt={item.name}
        className={`${sizeClass} rounded-full object-cover border border-slate-700 bg-slate-900 shrink-0`}
      />
      {showLabel && <span>{item.name}</span>}
    </span>
  );
}

function RoleVisual({ role, assets, sizeClass = 'w-4 h-4', showLabel = true }) {
  const item = assets?.roles?.[String(role || '').toLowerCase().trim()];
  if (!item?.icon) return <span>{role || '-'}</span>;

  return (
    <span className="inline-flex items-center gap-1.5" title={item.name}>
      <img
        src={item.icon}
        alt={item.name}
        className={`${sizeClass} object-contain shrink-0`}
      />
      {showLabel && <span>{item.name}</span>}
    </span>
  );
}

function MapVisual({ name, assets, imgClass = 'w-14 h-8', showLabel = true }) {
  const item = assets?.maps?.[String(name || '').toLowerCase().trim()];
  if (!item?.icon) return <span>{name || '-'}</span>;

  return (
    <span className="inline-flex items-center gap-2" title={item.name}>
      <img
        src={item.icon}
        alt={item.name}
        className={`${imgClass} rounded object-cover border border-slate-700 bg-slate-900 shrink-0`}
      />
      {showLabel && <span>{item.name}</span>}
    </span>
  );
}

function RankVisual({ rank, assets, sizeClass = 'w-8 h-8' }) {
  const byTier = rank?.tier !== undefined && rank?.tier !== null
    ? assets?.tiers?.[String(rank.tier)]
    : null;
  const byName = rank?.tier_name
    ? assets?.tiers?.[String(rank.tier_name).toLowerCase().trim()]
    : null;

  const iconUrl = rank?.icon_url || byTier?.icon || byName?.icon || null;
  const label = rank?.tier_name || byTier?.name || byName?.name || 'Unranked';

  if (!iconUrl) {
    return <span className="text-white font-semibold">{label}</span>;
  }

  return (
    <img
      src={iconUrl}
      alt={label}
      title={`${label}${typeof rank?.rr === 'number' ? ` (${rank.rr} RR)` : ''}`}
      className={`${sizeClass} object-contain shrink-0`}
    />
  );
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Auth />} />
        <Route path="/dashboard" element={
          <PrivateRoute>
            <ValorantDashboard />
          </PrivateRoute>
        } />
      </Routes>
    </HashRouter>
  );
}

function ValorantDashboard() {
  const assets = useValorantAssets();

  const [matches, setMatches] = useState([]);
  const [profile, setProfile] = useState(null);
  const [viewingFriend, setViewingFriend] = useState(false);

  // Controle de semanas do Perfil
  const [personalSubTab, setPersonalSubTab] = useState('current');
  const [personalCurrentWeek, setPersonalCurrentWeek] = useState('');
  const [personalPastWeeks, setPersonalPastWeeks] = useState([]);
  const [selectedPersonalWeek, setSelectedPersonalWeek] = useState('');

  // Controle de período e semanas/meses do Leaderboard
  const [leaderboardPeriod, setLeaderboardPeriod] = useState('week');
  const [selectedMonth, setSelectedMonth] = useState('');
  const [leaderboard, setLeaderboard] = useState({
    period: 'week',
    week_start: '',
    month_start: '',
    current_week: '',
    current_month: '',
    available_weeks: [],
    available_months: [],
    highlights: null,
    best_by_class: {},
    ranking: []
  });
  const [globalSubTab, setGlobalSubTab] = useState('current');
  const [selectedGlobalWeek, setSelectedGlobalWeek] = useState('');

  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('personal');
  const [roleFilter, setRoleFilter] = useState('All');

  // `loading` vale só para a primeira carga; depois a tela continua visível
  const [refreshing, setRefreshing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const pendingCount = useRef(0);
  const personalRequest = useRef(0);
  const leaderboardRequest = useRef(0);
  const currentView = useRef({ week: null, friendId: null, leaderboard: { period: 'week' } });

  const trackPending = async (work) => {
    pendingCount.current += 1;
    setRefreshing(true);
    try {
      return await work();
    } finally {
      pendingCount.current -= 1;
      if (pendingCount.current === 0) setRefreshing(false);
    }
  };

  const getHeaders = () => ({
    'Authorization': `Bearer ${localStorage.getItem('token')}`
  });

  const loadMyData = () => {
    const token = localStorage.getItem('token');
    if (!token || token === 'undefined' || token === 'null') {
      setLoading(false);
      return;
    }

    const personalId = ++personalRequest.current;
    const leaderboardId = ++leaderboardRequest.current;
    const lbWeek = globalSubTab === 'past' ? selectedGlobalWeek : '';
    currentView.current = {
      week: null,
      friendId: null,
      leaderboard: { period: leaderboardPeriod, weekStr: lbWeek, monthStr: selectedMonth }
    };
    const lbQuery = leaderboardPeriod === 'month'
      ? `?period=month${selectedMonth ? `&month=${selectedMonth}` : ''}`
      : `?period=week${globalSubTab === 'past' && selectedGlobalWeek ? `&week=${selectedGlobalWeek}` : ''}`;

    trackPending(() => Promise.all([
      fetch(`${API_URL}/api/matches`, { headers: getHeaders() }),
      fetch(`${API_URL}/api/leaderboard${lbQuery}`, { headers: getHeaders() })
    ])
      .then(async ([resMatches, resLeaderboard]) => {
        if (!resMatches.ok) throw new Error("Falha na autorização");
        const dataMatches = await resMatches.json();
        if (personalId !== personalRequest.current) return;

        setMatches(dataMatches.matches || []);
        setProfile(dataMatches.profile || null);
        setPersonalCurrentWeek(dataMatches.current_week || '');
        const pastPersonal = (dataMatches.available_weeks || []).filter(w => w !== dataMatches.current_week);
        setPersonalPastWeeks(pastPersonal);
        setPersonalSubTab('current');
        setSelectedPersonalWeek(pastPersonal[0] || '');
        setViewingFriend(false);
        setRoleFilter('All');

        if (resLeaderboard.ok) {
          const dataLeaderboard = await resLeaderboard.json();
          if (leaderboardId !== leaderboardRequest.current) return;
          setLeaderboard(dataLeaderboard);
          if (dataLeaderboard.current_month && !selectedMonth) {
            setSelectedMonth(dataLeaderboard.current_month);
          }
          const pastGlobal = (dataLeaderboard.available_weeks || []).filter(w => w !== dataLeaderboard.current_week);
          setSelectedGlobalWeek(lbWeek || pastGlobal[0] || '');
        }
      })
      .catch(error => {
        console.error("Erro no processo:", error);
      })
      .finally(() => setLoading(false)));
  };

  useEffect(() => {
    loadMyData();
  }, []);

  const fetchPersonalWeek = async (weekStr, friendId = null, silent = false) => {
    const requestId = ++personalRequest.current;
    try {
      const endpoint = friendId
        ? `${API_URL}/api/player/${friendId}${weekStr ? `?week=${weekStr}` : ''}`
        : `${API_URL}/api/matches${weekStr ? `?week=${weekStr}` : ''}`;

      const res = await fetch(endpoint, { headers: getHeaders() });
      if (res.ok) {
        const data = await res.json();
        // Se outra semana ou jogador foi escolhido nesse meio tempo, ignora esta resposta
        if (requestId !== personalRequest.current) return false;
        currentView.current = { ...currentView.current, week: weekStr || null, friendId };
        setMatches(data.matches || []);
        setProfile(data.profile || null);
        setPersonalCurrentWeek(data.current_week || '');
        const past = (data.available_weeks || []).filter(w => w !== data.current_week);
        setPersonalPastWeeks(past);
        if (!silent) setRoleFilter('All');
        return true;
      }
    } catch (error) {
      console.error("Erro ao carregar semana do perfil:", error);
    }
    return false;
  };

  const fetchLeaderboardData = async ({ period = 'week', weekStr = '', monthStr = '' }) => {
    const requestId = ++leaderboardRequest.current;
    try {
      const params = new URLSearchParams();
      params.set('period', period);
      if (period === 'month' && monthStr) {
        params.set('month', monthStr);
      } else if (period === 'week' && weekStr) {
        params.set('week', weekStr);
      }

      const res = await fetch(`${API_URL}/api/leaderboard?${params.toString()}`, {
        headers: getHeaders()
      });
      if (res.ok) {
        const data = await res.json();
        if (requestId !== leaderboardRequest.current) return;
        currentView.current = { ...currentView.current, leaderboard: { period, weekStr, monthStr } };
        setLeaderboard(data);
        if (period === 'month' && !monthStr && data.current_month) {
          setSelectedMonth(data.current_month);
        }
      }
    } catch (error) {
      console.error("Erro ao carregar leaderboard:", error);
    }
  };

  const showPersonalWeek = (weekStr, friendId) =>
    trackPending(() => fetchPersonalWeek(weekStr, friendId));

  const showLeaderboard = (options) =>
    trackPending(() => fetchLeaderboardData(options));

  // Recarrega o que está na tela sem interromper uma navegação em andamento
  const reloadCurrentView = async () => {
    if (pendingCount.current > 0) return;
    const { week, friendId, leaderboard: lb } = currentView.current;
    await Promise.all([
      week === undefined ? null : fetchPersonalWeek(week, friendId, true),
      fetchLeaderboardData(lb)
    ]);
  };

  // Ao abrir o site, pede ao backend que atualize os jogadores com dados velhos
  useEffect(() => {
    if (loading || !localStorage.getItem('token')) return undefined;
    let active = true;

    const sync = async () => {
      setSyncing(true);
      try {
        for (let round = 0; round < 10 && active; round += 1) {
          const res = await fetch(`${API_URL}/api/sync`, { method: 'POST', headers: getHeaders() });
          if (!res.ok || !active) break;
          const data = await res.json();
          if (data.novas_partidas > 0 && active) await reloadCurrentView();
          if (data.status !== 'ok' || !data.restantes) break;
        }
      } catch (error) {
        console.error('Erro ao atualizar partidas:', error);
      } finally {
        if (active) setSyncing(false);
      }
    };
    sync();

    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  const handlePersonalSubTabChange = (tab) => {
    setPersonalSubTab(tab);
    const friendId = viewingFriend ? profile?.id_player : null;
    if (tab === 'current') {
      showPersonalWeek(null, friendId);
    } else if (personalPastWeeks.length > 0) {
      const targetWeek = selectedPersonalWeek && personalPastWeeks.includes(selectedPersonalWeek)
        ? selectedPersonalWeek
        : personalPastWeeks[0];
      setSelectedPersonalWeek(targetWeek);
      showPersonalWeek(targetWeek, friendId);
    } else {
      // Sem semanas anteriores: nada para buscar nem para recarregar depois
      personalRequest.current += 1;
      currentView.current = { ...currentView.current, week: undefined };
      setMatches([]);
    }
  };

  const handleLeaderboardPeriodChange = (nextPeriod) => {
    setLeaderboardPeriod(nextPeriod);
    if (nextPeriod === 'month') {
      const targetMonth = selectedMonth || leaderboard.current_month || '';
      setSelectedMonth(targetMonth);
      showLeaderboard({ period: 'month', monthStr: targetMonth });
    } else {
      setGlobalSubTab('current');
      showLeaderboard({ period: 'week' });
    }
  };

  const handleGlobalSubTabChange = (tab) => {
    setGlobalSubTab(tab);
    const pastGlobal = (leaderboard.available_weeks || []).filter(w => w !== leaderboard.current_week);
    if (tab === 'current') {
      showLeaderboard({ period: 'week' });
    } else if (pastGlobal.length > 0) {
      const targetWeek = selectedGlobalWeek && pastGlobal.includes(selectedGlobalWeek)
        ? selectedGlobalWeek
        : pastGlobal[0];
      setSelectedGlobalWeek(targetWeek);
      showLeaderboard({ period: 'week', weekStr: targetWeek });
    }
  };

  const handleViewPlayer = async (idPlayer) => {
    if (!idPlayer) return;
    if (await showPersonalWeek(null, idPlayer)) {
      setViewingFriend(true);
      setPersonalSubTab('current');
      setActiveTab('personal');
    }
  };

  const globalPastWeeks = useMemo(() => {
    return (leaderboard.available_weeks || []).filter(w => w !== leaderboard.current_week);
  }, [leaderboard.available_weeks, leaderboard.current_week]);

  const monthOptions = useMemo(() => {
    const base = leaderboard.available_months || [];
    const current = leaderboard.current_month;
    if (current && !base.includes(current)) {
      return [current, ...base];
    }
    return base;
  }, [leaderboard.available_months, leaderboard.current_month]);

  const filteredMatches = useMemo(() => {
    if (roleFilter === 'All') return matches;
    return matches.filter(m => m.class === roleFilter);
  }, [matches, roleFilter]);

  const stats = useMemo(() => {
    if (!filteredMatches.length) return { kd: 0, hs: 0, score: 0 };

    let totalKills = 0, totalDeaths = 0, totalScore = 0, totalHs = 0;

    filteredMatches.forEach(m => {
      totalKills += m.kills;
      totalDeaths += m.deaths;
      totalScore += m.score;
      totalHs += m.headshot_percent;
    });

    return {
      kd: totalDeaths === 0 ? totalKills : (totalKills / totalDeaths).toFixed(2),
      hs: (totalHs / filteredMatches.length).toFixed(1),
      score: Math.round(totalScore / filteredMatches.length)
    };
  }, [filteredMatches]);

  const extraStats = useMemo(() => {
    if (!filteredMatches.length) return { winRate: 0, favoriteMap: 'N/A' };

    const vitorias = filteredMatches.filter(p => p.result === 'Vitória').length;
    const empates = filteredMatches.filter(p => p.result === 'Empate').length;
    const totalPartidasValidas = filteredMatches.length - empates;

    const winRate = totalPartidasValidas > 0
      ? ((vitorias / totalPartidasValidas) * 100).toFixed(1)
      : 0;

    const mapas = filteredMatches.filter(p => p.map).map(p => p.map);
    const mapaFavorito = mapas.length > 0
      ? mapas.sort((a, b) => mapas.filter(v => v === a).length - mapas.filter(v => v === b).length).pop()
      : 'N/A';

    return { winRate, favoriteMap: mapaFavorito };
  }, [filteredMatches]);

  const eloProjection = useMemo(() => {
    if (!profile || !filteredMatches.length) return null;
    const wr = parseFloat(extraStats.winRate) / 100;
    const kd = parseFloat(stats.kd);
    const rr = profile.rank?.rr ?? 0;

    const avgWinRR = Math.min(30, Math.max(14, 20 + (kd - 1) * 5));
    const avgLossRR = Math.min(26, Math.max(12, 18 - (kd - 1) * 4));
    const expectedRRPerMatch = (wr * avgWinRR) - ((1 - wr) * avgLossRR);

    if (expectedRRPerMatch > 0.5) {
      const matchesToRankUp = Math.ceil((100 - rr) / expectedRRPerMatch);
      return {
        status: 'up',
        text: `~${matchesToRankUp} partidas para subir de elo`,
        detail: `Média estimada de +${expectedRRPerMatch.toFixed(1)} RR por partida`
      };
    }
    return {
      status: 'down',
      text: 'Tendência de estagnação / queda',
      detail: `Média estimada de ${expectedRRPerMatch.toFixed(1)} RR por partida`
    };
  }, [profile, extraStats.winRate, stats.kd, filteredMatches.length]);

  const chartData = useMemo(() => {
    return [...filteredMatches].reverse().map((match, index) => ({
      name: `P${index + 1}`,
      agent: match.agent,
      Kills: match.kills,
      Deaths: match.deaths,
    }));
  }, [filteredMatches]);

  const getClassColor = (agentClass) => {
    switch (agentClass) {
      case 'Duelist': return 'text-orange-400 bg-orange-400/10 border-orange-400/20';
      case 'Sentinel': return 'text-slate-300 bg-slate-300/10 border-slate-300/20';
      case 'Controller': return 'text-purple-400 bg-purple-400/10 border-purple-400/20';
      case 'Initiator': return 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20';
      default: return 'text-gray-400 bg-gray-400/10 border-gray-400/20';
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0f1923] flex items-center justify-center">
        <h1 className="text-white text-2xl animate-pulse">Carregando dados do servidor...</h1>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0f1923] text-slate-200 font-sans selection:bg-[#ff4655] selection:text-white">
      <nav className="bg-[#1f2326] border-b border-slate-800 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="bg-[#ff4655] p-2 rounded-lg">
                <Swords className="w-6 h-6 text-white" />
              </div>
              <span className="font-bold text-xl tracking-wider text-white uppercase">
                Valo<span className="text-[#ff4655]">Stats</span>
              </span>
            </div>

            <div className="flex items-center gap-4">
              <button
                onClick={() => {
                  if (viewingFriend) loadMyData();
                  setActiveTab('personal');
                }}
                className={`px-4 py-2 rounded-md font-semibold transition-colors ${
                  activeTab === 'personal' ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Meu Perfil
              </button>
              <button
                onClick={() => setActiveTab('global')}
                className={`px-4 py-2 rounded-md font-semibold transition-colors ${
                  activeTab === 'global' ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                Leaderboard
              </button>
              <button
                onClick={() => {
                  localStorage.removeItem('token');
                  window.location.href = '/';
                }}
                className="text-slate-400 hover:text-white transition-colors ml-2"
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      </nav>

      {syncing && (
        <p role="status" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 text-sm text-slate-400 animate-pulse">
          Buscando partidas novas...
        </p>
      )}

      <main
        aria-busy={refreshing}
        className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8 transition-opacity ${refreshing ? 'opacity-50' : ''}`}
      >

        {/* ABA 1: PERFIL DO JOGADOR */}
        {activeTab === 'personal' && (
          <>
            {viewingFriend && (
              <button
                onClick={loadMyData}
                className="text-sm text-[#ff4655] hover:underline font-semibold"
              >
                ← Voltar para o meu perfil
              </button>
            )}

            {profile && (
              <div className="bg-[#1f2326] rounded-xl border border-slate-800 overflow-hidden shadow-lg flex flex-col md:flex-row items-center justify-between p-6 gap-6">
                <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left">
                  {profile.card_url && (
                    <img
                      src={profile.card_url}
                      alt="Player Card"
                      className="h-20 w-44 object-cover rounded-lg border border-slate-700"
                    />
                  )}
                  <div>
                    <h2 className="text-2xl font-bold text-white">
                      {profile.nick}
                      <span className="text-slate-500 text-lg font-normal">#{profile.tag}</span>
                    </h2>
                    <div className="flex items-center justify-center sm:justify-start gap-2.5 mt-2">
                      <RankVisual rank={profile.rank} assets={assets} sizeClass="w-8 h-8" />
                      <span className="text-[#ff4655] font-bold text-sm">
                        {profile.rank?.rr ?? 0} RR
                      </span>
                    </div>
                  </div>
                </div>

                {eloProjection && personalSubTab === 'current' && (
                  <div className={`px-4 py-3 rounded-lg border text-center md:text-right flex items-center gap-3 ${
                    eloProjection.status === 'up'
                      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                      : 'bg-red-500/10 border-red-500/30 text-red-400'
                  }`}>
                    <RankVisual rank={profile.rank} assets={assets} sizeClass="w-9 h-9" />
                    <div>
                      <p className="text-xs uppercase font-bold tracking-wider">Projeção de Elo</p>
                      <p className="text-base font-bold text-white mt-0.5">{eloProjection.text}</p>
                      <p className="text-xs opacity-80">{eloProjection.detail}</p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Sub-abas: Semana Atual vs Semanas Anteriores */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePersonalSubTabChange('current')}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 ${
                    personalSubTab === 'current'
                      ? 'bg-[#ff4655] text-white'
                      : 'bg-[#1f2326] text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <Calendar className="w-4 h-4" />
                  Semana Atual ({formatWeekRange(personalCurrentWeek)})
                </button>
                <button
                  onClick={() => handlePersonalSubTabChange('past')}
                  className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 ${
                    personalSubTab === 'past'
                      ? 'bg-[#ff4655] text-white'
                      : 'bg-[#1f2326] text-slate-400 hover:text-white border border-slate-800'
                  }`}
                >
                  <History className="w-4 h-4" />
                  Semanas Anteriores
                </button>
              </div>

              {personalSubTab === 'past' && personalPastWeeks.length > 0 && (
                <select
                  value={selectedPersonalWeek}
                  onChange={(e) => {
                    setSelectedPersonalWeek(e.target.value);
                    showPersonalWeek(e.target.value, viewingFriend ? profile?.id_player : null);
                  }}
                  className="bg-[#1f2326] border border-slate-700 rounded-lg px-3 py-2 text-sm font-semibold text-white outline-none cursor-pointer"
                >
                  {personalPastWeeks.map((w, idx) => (
                    <option key={w} value={w}>
                      {idx === 0 ? `Última Semana (${formatWeekRange(w)})` : `Semana de ${formatWeekRange(w)}`}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {personalSubTab === 'past' && personalPastWeeks.length === 0 ? (
              <div className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400">
                Nenhuma semana anterior registrada ainda.
              </div>
            ) : (
              <>
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-end gap-4">
                  <div>
                    <h1 className="text-3xl font-bold text-white tracking-wide uppercase">
                      {viewingFriend ? `Desempenho de ${profile?.nick}` : 'Seu Desempenho'}
                    </h1>
                    <p className="text-slate-400 mt-1">
                      Período: {formatWeekRange(personalSubTab === 'current' ? personalCurrentWeek : selectedPersonalWeek)} (Seg 00:00 – Dom 23:59)
                    </p>
                  </div>

                  <div className="flex items-center gap-2 bg-[#1f2326] p-1.5 rounded-lg border border-slate-800 w-fit">
                    <Filter className="w-4 h-4 text-slate-400 ml-2" />
                    <select
                      value={roleFilter}
                      onChange={(e) => setRoleFilter(e.target.value)}
                      className="bg-[#1f2326] text-sm font-semibold text-slate-300 outline-none p-1 cursor-pointer"
                    >
                      <option value="All">Todas as Classes</option>
                      <option value="Duelist">Duelist</option>
                      <option value="Initiator">Initiator</option>
                      <option value="Controller">Controller</option>
                      <option value="Sentinel">Sentinel</option>
                    </select>
                  </div>
                </div>

                {filteredMatches.length === 0 ? (
                  <div className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400">
                    Nenhuma partida registrada nesta semana.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-6">
                      <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-slate-400 text-sm font-medium uppercase tracking-wider">K/D Médio</p>
                            <h3 className="text-4xl font-bold text-white mt-2">{stats.kd}</h3>
                          </div>
                          <Crosshair className="w-6 h-6 text-[#ff4655]" />
                        </div>
                      </div>

                      <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-slate-400 text-sm font-medium uppercase tracking-wider">Headshot</p>
                            <h3 className="text-4xl font-bold text-white mt-2">{stats.hs}%</h3>
                          </div>
                          <Target className="w-6 h-6 text-[#ff4655]" />
                        </div>
                      </div>

                      <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-slate-400 text-sm font-medium uppercase tracking-wider">Score</p>
                            <h3 className="text-4xl font-bold text-white mt-2">{stats.score}</h3>
                          </div>
                          <Trophy className="w-6 h-6 text-[#ff4655]" />
                        </div>
                      </div>

                      <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-slate-400 text-sm font-medium uppercase tracking-wider">Win Rate</p>
                            <h3 className="text-4xl font-bold text-white mt-2">{extraStats.winRate}%</h3>
                          </div>
                          <Activity className="w-6 h-6 text-[#ff4655]" />
                        </div>
                      </div>

                      <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-6">
                        <div className="flex justify-between items-start">
                          <div>
                            <p className="text-slate-400 text-sm font-medium uppercase tracking-wider">Melhor Mapa</p>
                            <div className="mt-2.5 text-white font-bold">
                              <MapVisual name={extraStats.favoriteMap} assets={assets} imgClass="w-16 h-10" />
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="bg-[#1f2326] rounded-xl shadow-lg p-6 border border-slate-800">
                      <h2 className="text-xl font-bold text-white mb-6 flex items-center gap-2">
                        <Calendar className="w-5 h-5 text-[#ff4655]" />
                        Kills vs Mortes
                      </h2>
                      <div className="h-80 w-full">
                        <Suspense fallback={null}>
                          <MatchChart data={chartData} agents={assets?.agents} />
                        </Suspense>
                      </div>
                    </div>

                    <div className="bg-[#1f2326] rounded-xl shadow-lg border border-slate-800 overflow-hidden">
                      <div className="p-6 border-b border-slate-800">
                        <h2 className="text-xl font-bold text-white flex items-center gap-2">
                          <User className="w-5 h-5 text-[#ff4655]" />
                          Histórico de Partidas
                        </h2>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-[#161a1d] text-slate-400 text-sm uppercase tracking-wider">
                              <th className="p-4 font-medium">Data</th>
                              <th className="p-4 font-medium">Mapa</th>
                              <th className="p-4 font-medium">Agente</th>
                              <th className="p-4 font-medium text-center">Resultado</th>
                              <th className="p-4 font-medium text-center">K/D</th>
                              <th className="p-4 font-medium text-center">K/D Ratio</th>
                              <th className="p-4 font-medium text-center">Headshot %</th>
                              <th className="p-4 font-medium text-right">Score</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/50 text-sm">
                            {filteredMatches.map((match) => {
                              const kdRatio = match.deaths === 0 ? match.kills.toFixed(2) : (match.kills / match.deaths).toFixed(2);
                              const isPositive = match.kills >= match.deaths;

                              return (
                                <tr key={match.match_id} className="hover:bg-slate-800/30 transition-colors">
                                  <td className="p-4 whitespace-nowrap">
                                    <span className="text-slate-300 block">{match.date.split(' ')[0]}</span>
                                    <span className="text-slate-500 text-xs">{match.date.split(' ')[1]}</span>
                                  </td>
                                  <td className="p-4 text-slate-300 font-medium">
                                    <MapVisual name={match.map} assets={assets} imgClass="w-12 h-7" />
                                  </td>
                                  <td className="p-4">
                                    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold rounded-full border ${getClassColor(match.class)}`}>
                                      <AgentVisual name={match.agent} assets={assets} sizeClass="w-5 h-5" />
                                    </span>
                                  </td>
                                  <td className="p-4 text-center">
                                    <span className={`font-bold ${
                                      match.result === 'Vitória' ? 'text-emerald-400' :
                                      match.result === 'Derrota' ? 'text-red-400' : 'text-slate-400'
                                    }`}>
                                      {match.result || '-'}
                                    </span>
                                  </td>
                                  <td className="p-4 text-center">
                                    <span className="font-bold text-white">{match.kills}</span>
                                    <span className="text-slate-500 mx-1">/</span>
                                    <span className="font-bold text-slate-400">{match.deaths}</span>
                                  </td>
                                  <td className="p-4 text-center">
                                    <span className={`font-bold ${isPositive ? 'text-emerald-400' : 'text-red-400'}`}>
                                      {kdRatio}
                                    </span>
                                  </td>
                                  <td className="p-4 text-center text-slate-300">{match.headshot_percent}%</td>
                                  <td className="p-4 text-right font-bold text-white">{match.score}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </>
            )}
          </>
        )}

        {/* ABA 2: LEADERBOARD (SEMANAL E MENSAL) */}
        {activeTab === 'global' && (
          <div className="space-y-8">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold text-white tracking-wide uppercase flex items-center gap-3">
                  <Users className="text-[#ff4655]" />
                  {leaderboardPeriod === 'month' ? 'Placar de Líderes Mensal' : 'Placar de Líderes Semanal'}
                </h1>
                <p className="text-slate-400 mt-1">
                  {leaderboardPeriod === 'month'
                    ? `Período: ${formatMonthLabel(leaderboard.month_start || selectedMonth)}`
                    : `Período: ${formatWeekRange(leaderboard.week_start)} (Seg 00:00 – Dom 23:59)`}
                  {' '}• Clique em um jogador para ver seu perfil.
                </p>
              </div>

              {/* Alternador Semanal / Mensal */}
              <div className="flex items-center bg-[#1f2326] p-1 rounded-lg border border-slate-800 w-fit">
                <button
                  onClick={() => handleLeaderboardPeriodChange('week')}
                  className={`px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
                    leaderboardPeriod === 'week' ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Semanal
                </button>
                <button
                  onClick={() => handleLeaderboardPeriodChange('month')}
                  className={`px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
                    leaderboardPeriod === 'month' ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Mensal
                </button>
              </div>
            </div>

            {leaderboardPeriod === 'month' ? (
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <span className="text-sm text-slate-400 font-medium">
                  Mês selecionado: <strong className="text-white capitalize">{formatMonthLabel(leaderboard.month_start || selectedMonth)}</strong>
                </span>
                {monthOptions.length > 0 && (
                  <select
                    value={selectedMonth}
                    onChange={(e) => {
                      setSelectedMonth(e.target.value);
                      showLeaderboard({ period: 'month', monthStr: e.target.value });
                    }}
                    className="bg-[#1f2326] border border-slate-700 rounded-lg px-3 py-2 text-sm font-semibold text-white outline-none cursor-pointer capitalize"
                  >
                    {monthOptions.map((m) => (
                      <option key={m} value={m}>
                        {formatMonthLabel(m)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleGlobalSubTabChange('current')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 ${
                      globalSubTab === 'current'
                        ? 'bg-[#ff4655] text-white'
                        : 'bg-[#1f2326] text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    <Calendar className="w-4 h-4" />
                    Semana Atual ({formatWeekRange(leaderboard.current_week)})
                  </button>
                  <button
                    onClick={() => handleGlobalSubTabChange('past')}
                    className={`px-4 py-2 rounded-lg text-sm font-semibold transition-colors flex items-center gap-2 ${
                      globalSubTab === 'past'
                        ? 'bg-[#ff4655] text-white'
                        : 'bg-[#1f2326] text-slate-400 hover:text-white border border-slate-800'
                    }`}
                  >
                    <History className="w-4 h-4" />
                    Semanas Anteriores
                  </button>
                </div>

                {globalSubTab === 'past' && globalPastWeeks.length > 0 && (
                  <select
                    value={selectedGlobalWeek}
                    onChange={(e) => {
                      setSelectedGlobalWeek(e.target.value);
                      showLeaderboard({ period: 'week', weekStr: e.target.value });
                    }}
                    className="bg-[#1f2326] border border-slate-700 rounded-lg px-3 py-2 text-sm font-semibold text-white outline-none cursor-pointer"
                  >
                    {globalPastWeeks.map((w, idx) => (
                      <option key={w} value={w}>
                        {idx === 0 ? `Semana Recém-Encerrada (${formatWeekRange(w)})` : `Semana de ${formatWeekRange(w)}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {leaderboardPeriod === 'week' && globalSubTab === 'past' && globalPastWeeks.length === 0 ? (
              <div className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400">
                Nenhuma semana anterior registrada ainda.
              </div>
            ) : !leaderboard.highlights ? (
              <div className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400">
                Nenhuma partida registrada neste período ainda.
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  <div className="bg-[#1f2326] border-t-4 border-t-yellow-400 rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-yellow-400 text-xs font-bold uppercase tracking-wider">MVP</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.mvp.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.mvp.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          Rating: <strong className="text-white">{leaderboard.highlights.mvp.rating}</strong> • K/D: <strong className="text-white">{leaderboard.highlights.mvp.kd}</strong>
                        </p>
                      </div>
                      <Crown className="w-7 h-7 text-yellow-400" />
                    </div>
                  </div>

                  <div className="bg-[#1f2326] border-t-4 border-t-red-500 rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-red-400 text-xs font-bold uppercase tracking-wider">Fudido da Semana</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.worst.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.worst.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          Rating: <strong className="text-white">{leaderboard.highlights.worst.rating}</strong> • K/D: <strong className="text-white">{leaderboard.highlights.worst.kd}</strong>
                        </p>
                      </div>
                      <ThumbsDown className="w-7 h-7 text-red-400" />
                    </div>
                  </div>

                  <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-[#ff4655] text-xs font-bold uppercase tracking-wider">Média de Kills</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.top_kills.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.top_kills.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          Média: <strong className="text-white">{leaderboard.highlights.top_kills.media_kills}</strong> kills/jogo
                        </p>
                      </div>
                      <Crosshair className="w-7 h-7 text-[#ff4655]" />
                    </div>
                  </div>

                  <div className="bg-[#1f2326] border-t-4 border-t-emerald-400 rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-emerald-400 text-xs font-bold uppercase tracking-wider">Headshot %</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.top_hs.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.top_hs.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          HS Médio: <strong className="text-white">{leaderboard.highlights.top_hs.hs_medio}%</strong>
                        </p>
                      </div>
                      <Target className="w-7 h-7 text-emerald-400" />
                    </div>
                  </div>

                  <div className="bg-[#1f2326] border-t-4 border-t-slate-400 rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-slate-300 text-xs font-bold uppercase tracking-wider">Mais Mortes</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.most_deaths.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.most_deaths.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          Total: <strong className="text-white">{leaderboard.highlights.most_deaths.total_deaths}</strong> mortes
                        </p>
                      </div>
                      <Skull className="w-7 h-7 text-slate-400" />
                    </div>
                  </div>

                  <div className="bg-[#1f2326] border-t-4 border-t-amber-400 rounded-b-xl p-6 shadow-lg">
                    <div className="flex justify-between items-start">
                      <div>
                        <p className="text-amber-400 text-xs font-bold uppercase tracking-wider">Mais Vitórias</p>
                        <button
                          onClick={() => handleViewPlayer(leaderboard.highlights.most_wins.id_player)}
                          className="text-2xl font-bold text-white mt-1 hover:text-[#ff4655] transition-colors text-left"
                        >
                          {leaderboard.highlights.most_wins.nick}
                        </button>
                        <p className="text-slate-400 text-sm mt-1">
                          Vitórias: <strong className="text-white">{leaderboard.highlights.most_wins.vitorias}</strong>
                        </p>
                      </div>
                      <Trophy className="w-7 h-7 text-amber-400" />
                    </div>
                  </div>
                </div>

                {leaderboard.best_by_class && Object.keys(leaderboard.best_by_class).length > 0 && (
                  <div className="bg-[#1f2326] rounded-xl border border-slate-800 p-6 shadow-lg">
                    <h2 className="text-xl font-bold text-white mb-4">Melhores por Classe</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      {['Duelist', 'Initiator', 'Controller', 'Sentinel'].map((role) => {
                        const p = leaderboard.best_by_class[role];
                        if (!p) return null;
                        return (
                          <div key={role} className="bg-[#161a1d] border border-slate-800 rounded-lg p-4">
                            <div className="text-xs font-bold text-slate-300 uppercase">
                              <RoleVisual role={role} assets={assets} sizeClass="w-4 h-4" />
                            </div>
                            <button
                              onClick={() => handleViewPlayer(p.id_player)}
                              className="text-lg font-bold text-white mt-2 hover:text-[#ff4655] transition-colors block text-left"
                            >
                              {p.nick}#{p.player_tag}
                            </button>
                            <p className="text-xs text-slate-400 mt-1">
                              Rating: <strong className="text-[#ff4655]">{p.rating}</strong> • K/D: <strong className="text-white">{p.kd}</strong>
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="bg-[#1f2326] rounded-xl shadow-lg border border-slate-800 overflow-hidden">
                  <div className="p-6 border-b border-slate-800">
                    <h2 className="text-xl font-bold text-white">Ranking Geral</h2>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                      <tr className="bg-[#161a1d] text-slate-400 text-sm uppercase tracking-wider">
                        <th className="p-4 font-medium">#</th>
                        <th className="p-4 font-medium">Jogador</th>
                        <th className="p-4 font-medium text-center">Partidas</th>
                        <th className="p-4 font-medium text-center">Vitórias</th>
                        <th className="p-4 font-medium text-center">K/D</th>
                        <th className="p-4 font-medium text-center">Win Rate</th>
                        <th className="p-4 font-medium text-center">HS %</th>
                        <th className="p-4 font-medium text-right">Rating</th>
                      </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/50 text-sm">
                      {(leaderboard.ranking || []).map((row, idx) => (
                          <tr key={row.id_player} className="hover:bg-slate-800/30 transition-colors">
                            <td className="p-4 font-bold text-slate-300">#{idx + 1}</td>
                            <td className="p-4">
                              <button
                                  onClick={() => handleViewPlayer(row.id_player)}
                                  className="font-bold text-white hover:text-[#ff4655] transition-colors"
                              >
                                {row.nick}
                                <span className="text-slate-500 font-normal">#{row.player_tag}</span>
                              </button>
                            </td>
                            <td className="p-4 text-center text-slate-300">{row.partidas}</td>
                            <td className="p-4 text-center font-semibold text-emerald-400">{row.vitorias ?? 0}</td>
                            <td className="p-4 text-center font-bold text-white">{row.kd}</td>
                            <td className="p-4 text-center text-slate-300">{row.win_rate}%</td>
                            <td className="p-4 text-center text-slate-300">{row.hs_medio}%</td>
                            <td className="p-4 text-right font-bold text-[#ff4655]">{row.rating}</td>
                          </tr>
                      ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
