import { chaveDe, useAssets } from '../hooks/useValorantAssets';

function Visual({ item, nome, className, rotulo }) {
  if (!item?.icon) return <span>{nome || '–'}</span>;
  return (
    <span className="inline-flex items-center gap-2" title={item.name}>
      <img src={item.icon} alt={rotulo ? '' : item.name} loading="lazy" className={`shrink-0 ${className}`} />
      {rotulo && <span>{item.name}</span>}
    </span>
  );
}

export function Agente({ nome, tamanho = 'w-6 h-6', rotulo = true }) {
  const item = useAssets().agents[chaveDe(nome)];
  const className = `${tamanho} rounded-full object-cover border border-slate-700 bg-slate-900`;
  return <Visual {...{ item, nome, rotulo, className }} />;
}

export function Classe({ nome, tamanho = 'w-4 h-4' }) {
  const item = useAssets().roles[chaveDe(nome)];
  return <Visual {...{ item, nome }} rotulo className={`${tamanho} object-contain`} />;
}

export function Mapa({ nome, tamanho = 'w-12 h-7', rotulo = true }) {
  const item = useAssets().maps[chaveDe(nome)];
  const className = `${tamanho} rounded object-cover border border-slate-700 bg-slate-900`;
  return <Visual {...{ item, nome, rotulo, className }} />;
}

export function Elo({ rank, tamanho = 'w-8 h-8' }) {
  const item = useAssets().tiers[rank?.tier];
  const nome = rank?.tier_name || item?.name || 'Sem elo';
  if (!item?.icon) return <span className="text-white font-semibold">{nome}</span>;
  return <img src={item.icon} alt={nome} title={nome} loading="lazy" className={`${tamanho} object-contain shrink-0`} />;
}

const CORES_CLASSE = {
  Duelist: 'text-orange-400 bg-orange-400/10 border-orange-400/20',
  Sentinel: 'text-slate-300 bg-slate-300/10 border-slate-300/20',
  Controller: 'text-purple-400 bg-purple-400/10 border-purple-400/20',
  Initiator: 'text-emerald-400 bg-emerald-400/10 border-emerald-400/20'
};

export function SeloAgente({ nome, classe }) {
  const cor = CORES_CLASSE[classe] || 'text-gray-400 bg-gray-400/10 border-gray-400/20';
  return (
    <span className={`inline-flex items-center px-2.5 py-1 text-xs font-semibold rounded-full border whitespace-nowrap ${cor}`}>
      <Agente nome={nome} tamanho="w-5 h-5" />
    </span>
  );
}
