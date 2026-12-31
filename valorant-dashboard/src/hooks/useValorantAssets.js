import { createContext, useContext, useEffect, useState } from 'react';

const CHAVE = 'valostats_imagens_v3';
const VALIDADE_MS = 7 * 24 * 60 * 60 * 1000;
const VAZIO = { agents: {}, roles: {}, maps: {}, tiers: {} };
const API = 'https://valorant-api.com/v1';

export const Assets = createContext(VAZIO);
export const chaveDe = (nome) => String(nome || '').toLowerCase().trim();
export const useAssets = () => useContext(Assets);

function montar(agentes, mapas, elos) {
  const assets = { agents: {}, roles: {}, maps: {}, tiers: {} };
  agentes.forEach(({ displayName, displayIcon, role }) => {
    assets.agents[chaveDe(displayName)] = { name: displayName, icon: displayIcon };
    if (role) assets.roles[chaveDe(role.displayName)] = { name: role.displayName, icon: role.displayIcon };
  });
  mapas.forEach(({ displayName, listViewIcon, splash }) => {
    assets.maps[chaveDe(displayName)] = { name: displayName, icon: listViewIcon || splash };
  });
  (elos.at(-1)?.tiers || []).forEach(({ tier, tierName, smallIcon, largeIcon }) => {
    // A API manda "PLATINUM 1"; aqui vira "Platinum 1", como no resto do site
    assets.tiers[tier] = { name: tierName[0] + tierName.slice(1).toLowerCase(), icon: smallIcon || largeIcon };
  });
  return assets;
}

function lerGuardado() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE)) || null;
  } catch {
    return null;
  }
}

/** Ícones de agentes, mapas e elos. Ficam guardados no navegador por uma semana. */
export function useValorantAssets() {
  const [guardado, setGuardado] = useState(lerGuardado);

  useEffect(() => {
    if (guardado && Date.now() - guardado.em < VALIDADE_MS) return undefined;
    let ativo = true;
    const buscar = async (caminho) => {
      const resposta = await fetch(`${API}/${caminho}`);
      if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
      return (await resposta.json()).data || [];
    };
    Promise.all(['agents?isPlayableCharacter=true', 'maps', 'competitivetiers'].map(buscar))
      .then((listas) => {
        const novo = { em: Date.now(), assets: montar(...listas) };
        if (ativo) setGuardado(novo);
        try {
          localStorage.setItem(CHAVE, JSON.stringify(novo));
        } catch {
          // Navegador sem espaço ou em modo restrito: só não guarda
        }
      })
      // Sem as imagens o site mostra os nomes
      .catch((erro) => console.error('Imagens do Valorant indisponíveis:', erro));
    return () => { ativo = false; };
  }, [guardado]);

  return guardado?.assets || VAZIO;
}
