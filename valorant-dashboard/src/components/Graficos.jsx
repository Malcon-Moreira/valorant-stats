import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts';
import { chaveDe, useAssets } from '../hooks/useValorantAssets';
import { comSinal, dataHora, textoSemana } from '../formato';

const EIXO = { stroke: '#a3afb9', fontSize: 13, tickLine: false, axisLine: false };
const GRADE = <CartesianGrid stroke="#2a3743" vertical={false} />;
const VERMELHO = '#ff4655';
const AZUL = '#3987e5';
const MARGEM = { top: 10, right: 8, left: -16, bottom: 0 };

function Dica({ active, payload, children }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="bg-fundo border border-linha rounded-lg px-3.5 py-2.5 text-sm shadow-xl">
      {children(payload[0].payload)}
    </div>
  );
}

function MarcaAgente({ x, y, payload, width, dados }) {
  // Com muitas partidas em uma tela estreita, o ícone encolhe para não encostar no vizinho
  const lado = Math.max(12, Math.min(22, (width / dados.length) - 3));
  const agente = dados[payload.index]?.agent;
  const icone = useAssets().agents[chaveDe(agente)]?.icon;
  return icone ? <image href={icone} x={x - lado / 2} y={y + 4} width={lado} height={lado}><title>{agente}</title></image> : null;
}

/** `partidas` da mais antiga para a mais nova. */
export function KillsMortes({ partidas }) {
  const dados = partidas.map((p) => ({ ...p, Kills: p.kills, Mortes: p.deaths }));
  return (
    <ResponsiveContainer width="100%" height={300}>
      <BarChart data={dados} margin={MARGEM} barGap={2}>
        {GRADE}
        <XAxis dataKey="match_id" {...EIXO} height={34} interval={dados.length > 14 ? 'preserveStartEnd' : 0} tick={<MarcaAgente dados={dados} />} />
        <YAxis {...EIXO} allowDecimals={false} />
        <Tooltip cursor={{ fill: '#ffffff0d' }} content={
          <Dica>{(p) => (
            <>
              <strong className="block">{p.agent} em {p.map}</strong>
              <span className="block text-suave">{dataHora(p.date).join(' ')} · {p.result}</span>
              {p.kills} kills · {p.deaths} mortes
            </>
          )}</Dica>
        } />
        <Legend formatter={(nome) => <span className="text-suave text-sm">{nome}</span>} />
        <Bar dataKey="Kills" fill={VERMELHO} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
        <Bar dataKey="Mortes" fill={AZUL} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  );
}

// `elo` soma 100 pontos por divisão, então cada linha da grade é uma divisão
export function EvolucaoElo({ pontos }) {
  const tiers = useAssets().tiers;
  const nomes = new Map(pontos.map((p) => [Math.floor(p.elo / 100), p.tier_nome]));
  const valores = pontos.map((p) => p.elo);
  const inicio = Math.floor(Math.min(...valores) / 100) * 100;
  const fim = Math.ceil((Math.max(...valores) + 1) / 100) * 100;
  const passo = Math.ceil((fim - inicio) / 500) * 100;
  const divisoes = [];
  for (let v = inicio; v <= fim; v += passo) divisoes.push(v);
  const nome = (v) => nomes.get(v / 100) || tiers[v / 100 + 3]?.name || '';

  return (
    <ResponsiveContainer width="100%" height={280}>
      <LineChart data={pontos} margin={{ ...MARGEM, left: 0 }}>
        {GRADE}
        <XAxis dataKey="data" {...EIXO} tickFormatter={(d) => dataHora(d)[0].slice(0, 5)} minTickGap={40} />
        <YAxis {...EIXO} width={84} domain={[inicio, fim]} ticks={divisoes} tickFormatter={nome} />
        <Tooltip content={
          <Dica>{(p) => (
            <>
              <strong className="block">{p.tier_nome} · {p.rr} RR</strong>
              <span className="text-suave">{dataHora(p.data).join(' ')}</span>
              {p.mudanca !== null && <span className="block">{comSinal(p.mudanca)} RR na partida</span>}
            </>
          )}</Dica>
        } />
        <Line dataKey="elo" type="linear" stroke={VERMELHO} strokeWidth={2} dot={false} activeDot={{ r: 5 }} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SaldoSemanal({ semanas }) {
  return (
    <ResponsiveContainer width="100%" height={280}>
      <BarChart data={semanas} margin={MARGEM}>
        {GRADE}
        <XAxis dataKey="semana" {...EIXO} tickFormatter={(s) => textoSemana(s).slice(0, 5)} />
        <YAxis {...EIXO} />
        <ReferenceLine y={0} stroke="#84929e" />
        <Tooltip cursor={{ fill: '#ffffff0d' }} content={
          <Dica>{(s) => (
            <>
              <strong className="block">{comSinal(s.saldo)} RR</strong>
              <span className="text-suave">{textoSemana(s.semana)} · {s.partidas} partidas</span>
            </>
          )}</Dica>
        } />
        <Bar dataKey="saldo" radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false}>
          {semanas.map((s) => <Cell key={s.semana} fill={s.saldo < 0 ? VERMELHO : AZUL} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
