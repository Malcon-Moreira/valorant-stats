import { useEffect, useState } from 'react';

/** Aviso que só aparece se a espera passar de alguns segundos. */
export function useDemora(esperando, segundos = 4) {
  const [demorou, setDemorou] = useState(false);
  useEffect(() => {
    if (!esperando) return undefined;
    const relogio = setTimeout(() => setDemorou(true), segundos * 1000);
    return () => { clearTimeout(relogio); setDemorou(false); };
  }, [esperando, segundos]);
  return demorou;
}
