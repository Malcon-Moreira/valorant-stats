const soma = (lista, campo) => lista.reduce((total, p) => total + (p[campo] ?? 0), 0);

/** Vitórias sobre partidas decididas; empates não contam, como no backend. */
export const winRate = (partidas) => {
  const vitorias = partidas.filter((p) => p.result === 'Vitória').length;
  const decididas = partidas.filter((p) => p.result !== 'Empate').length;
  return decididas ? (vitorias / decididas) * 100 : 0;
};

export function resumir(partidas) {
  if (!partidas.length) return null;
  const mortes = soma(partidas, 'deaths');
  const comRodadas = partidas.filter((p) => p.rounds > 0);
  const comDano = comRodadas.filter((p) => p.damage !== null);
  const comAssists = partidas.filter((p) => p.assists !== null);
  return {
    kd: mortes ? soma(partidas, 'kills') / mortes : soma(partidas, 'kills'),
    hs_medio: soma(partidas, 'headshot_percent') / partidas.length,
    score_medio: soma(partidas, 'score') / partidas.length,
    win_rate: winRate(partidas),
    acs: comRodadas.length ? soma(comRodadas, 'score') / soma(comRodadas, 'rounds') : null,
    adr: comDano.length ? soma(comDano, 'damage') / soma(comDano, 'rounds') : null,
    media_assists: comAssists.length ? soma(comAssists, 'assists') / comAssists.length : null
  };
}

/** Mapa com o maior win rate; só entram mapas jogados o mínimo de vezes. */
export function melhorMapa(partidas, minimo = 2) {
  const porMapa = new Map();
  partidas.filter((p) => p.map && p.result !== 'Empate').forEach((p) => {
    porMapa.set(p.map, [...(porMapa.get(p.map) || []), p]);
  });
  const mapas = [...porMapa]
    .filter(([, lista]) => lista.length >= minimo)
    .map(([nome, lista]) => ({ nome, partidas: lista.length, taxa: winRate(lista) }))
    .filter((m) => m.taxa > 0)
    .sort((a, b) => b.taxa - a.taxa || b.partidas - a.partidas);
  return mapas[0] || null;
}

// A partir do Imortal o RR não zera a cada 100
export const TIER_IMORTAL = 24;

export function projetarElo(partidas, rank) {
  if (!partidas.length || !rank?.tier || rank.tier >= TIER_IMORTAL) return null;
  const comRr = partidas.filter((p) => p.rr !== null && p.rr !== undefined);
  let media;
  if (comRr.length >= 3) {
    media = soma(comRr, 'rr') / comRr.length;
  } else {
    // Sem o RR real das partidas, estima pelo K/D e pelo win rate
    const { kd } = resumir(partidas);
    const taxa = winRate(partidas) / 100;
    const ganho = Math.min(30, Math.max(14, 20 + (kd - 1) * 5));
    const perda = Math.min(26, Math.max(12, 18 - (kd - 1) * 4));
    media = taxa * ganho - (1 - taxa) * perda;
  }
  return {
    media,
    real: comRr.length >= 3,
    faltam: media > 0.5 ? Math.max(1, Math.ceil((100 - (rank.rr ?? 0)) / media)) : null
  };
}
