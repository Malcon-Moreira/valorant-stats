import { chaveDe, useAssets } from '../hooks/useValorantAssets';

function Visual({ item, nome, className, rotulo }) {
  if (!item?.icon) return <span>{nome || '–'}</span>;
  return (
    <span className="inline-flex items-center gap-2 align-middle" title={item.name}>
      <img src={item.icon} alt={rotulo ? '' : item.name} loading="lazy" className={`shrink-0 ${className}`} />
      {rotulo && <span>{item.name}</span>}
    </span>
  );
}

export function Agente({ nome, tamanho = 'w-6 h-6', rotulo = true }) {
  const item = useAssets().agents[chaveDe(nome)];
  const className = `${tamanho} rounded-full object-cover bg-alto`;
  return <Visual {...{ item, nome, rotulo, className }} />;
}

export function Classe({ nome, tamanho = 'w-4 h-4' }) {
  const item = useAssets().roles[chaveDe(nome)];
  return <Visual {...{ item, nome }} rotulo className={`${tamanho} object-contain`} />;
}

export function Mapa({ nome, tamanho = 'w-12 h-7', rotulo = true }) {
  const item = useAssets().maps[chaveDe(nome)];
  const className = `${tamanho} rounded-md object-cover bg-alto`;
  return <Visual {...{ item, nome, rotulo, className }} />;
}

export function Elo({ rank, tamanho = 'w-8 h-8' }) {
  const item = useAssets().tiers[rank?.tier];
  const nome = rank?.tier_name || item?.name || 'Sem elo';
  if (!item?.icon) return <span className="font-semibold">{nome}</span>;
  return <img src={item.icon} alt={nome} title={nome} loading="lazy" className={`${tamanho} object-contain shrink-0`} />;
}

/** Agente com a classe embaixo. */
export const AgenteClasse = ({ nome, classe }) => (
  <span className="inline-flex items-center gap-2.5 align-middle">
    <Agente nome={nome} tamanho="w-8 h-8" rotulo={false} />
    <span className="leading-tight">
      <span className="block font-medium">{nome}</span>
      {classe && <span className="block text-sm text-suave">{classe}</span>}
    </span>
  </span>
);
