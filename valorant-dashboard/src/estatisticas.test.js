import assert from 'node:assert/strict';
import { test } from 'node:test';
import { melhorMapa, projetarElo, resumir, winRate } from './estatisticas.js';

const partida = (extra) => ({
  map: 'Bind', result: 'Vitória', kills: 20, deaths: 10, score: 4000, headshot_percent: 20,
  rounds: 20, damage: 3000, assists: 4, rr: null, ...extra
});

test('empates não entram no win rate', () => {
  assert.equal(winRate([partida(), partida({ result: 'Derrota' }), partida({ result: 'Empate' })]), 50);
  assert.equal(winRate([partida({ result: 'Empate' })]), 0);
});

test('melhor mapa é o de maior win rate, com pelo menos 2 partidas', () => {
  const lista = [
    partida(), partida(), partida({ result: 'Derrota' }),
    partida({ map: 'Lotus' }), partida({ map: 'Lotus' }),
    partida({ map: 'Split' })
  ];
  assert.deepEqual(melhorMapa(lista), { nome: 'Lotus', partidas: 2, taxa: 100 });
  assert.equal(melhorMapa([partida()]), null);
});

test('partidas antigas, sem rodadas nem dano, não distorcem ACS e ADR', () => {
  const r = resumir([partida(), partida({ rounds: null, damage: null, assists: null })]);
  assert.deepEqual([r.acs, r.adr, r.media_assists, r.kd], [200, 150, 4, 2]);
});

test('projeção usa o RR real e não existe do Imortal para cima', () => {
  const lista = [partida({ rr: 20 }), partida({ rr: 20 }), partida({ rr: -10 })];
  assert.deepEqual(projetarElo(lista, { tier: 12, rr: 50 }), { media: 10, real: true, faltam: 5 });
  assert.equal(projetarElo(lista, { tier: 25, rr: 50 }), null);
});
