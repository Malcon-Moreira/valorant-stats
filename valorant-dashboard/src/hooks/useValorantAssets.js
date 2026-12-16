import { useEffect, useState } from 'react';

const CACHE_KEY = 'valostats_valorant_api_v1';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

export function useValorantAssets() {
  const [assets, setAssets] = useState({
    agents: {},
    roles: {},
    maps: {},
    tiers: {},
    loaded: false
  });

  useEffect(() => {
    let active = true;

    const hydrateFromData = (agentsRes, mapsRes, tiersRes) => {
      const agents = {};
      const roles = {};
      const maps = {};
      const tiers = {};

      (agentsRes?.data || []).forEach((ag) => {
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

      (mapsRes?.data || []).forEach((mp) => {
        if (!mp?.displayName) return;
        const key = mp.displayName.toLowerCase().trim();
        maps[key] = {
          name: mp.displayName,
          icon: mp.listViewIcon || mp.splash || null,
          splash: mp.splash || null
        };
      });

      const tierSets = tiersRes?.data || [];
      const latestSet = tierSets[tierSets.length - 1];
      (latestSet?.tiers || []).forEach((t) => {
        const icon = t?.smallIcon || t?.largeIcon || null;
        if (typeof t?.tier === 'number') {
          tiers[String(t.tier)] = {
            name: t.tierName || '',
            icon
          };
        }
        if (t?.tierName) {
          tiers[t.tierName.toLowerCase().trim()] = {
            name: t.tierName,
            icon
          };
        }
      });

      return { agents, roles, maps, tiers, loaded: true };
    };

    try {
      const rawCache = sessionStorage.getItem(CACHE_KEY);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed?.savedAt && Date.now() - parsed.savedAt < CACHE_TTL_MS && parsed?.payload) {
          if (active) setAssets(parsed.payload);
          return () => { active = false; };
        }
      }
    } catch (_) {
      // Ignora erro de storage
    }

    Promise.all([
      fetch('https://valorant-api.com/v1/agents?isPlayableCharacter=true&language=en-US').then(r => r.ok ? r.json() : null),
      fetch('https://valorant-api.com/v1/maps?language=en-US').then(r => r.ok ? r.json() : null),
      fetch('https://valorant-api.com/v1/competitivetiers?language=en-US').then(r => r.ok ? r.json() : null)
    ])
      .then(([agentsJson, mapsJson, tiersJson]) => {
        if (!active) return;
        const payload = hydrateFromData(agentsJson, mapsJson, tiersJson);
        setAssets(payload);
        try {
          sessionStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), payload }));
        } catch (_) {
          // Ignora quota de storage
        }
      })
      .catch((err) => {
        console.error('[Valorant-API] Falha ao carregar assets:', err);
        if (active) setAssets(prev => ({ ...prev, loaded: true }));
      });

    return () => { active = false; };
  }, []);

  return assets;
}
