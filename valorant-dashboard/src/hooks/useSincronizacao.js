import { useEffect, useState } from 'react';
import { api } from '../api';

/** Ao abrir o site, pede ao backend que busque partidas novas de quem está com dados velhos. */
export function useSincronizacao() {
  const [sincronizando, setSincronizando] = useState(true);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        for (let rodada = 0; rodada < 10 && ativo; rodada += 1) {
          const { status, novas_partidas: novas, restantes } = await api('/api/sync', { metodo: 'POST' });
          if (novas > 0 && ativo) setVersao((v) => v + 1);
          // Se a API limitou as chamadas, o próprio backend continua depois
          if (status !== 'ok' || !restantes) break;
        }
      } catch {
        // As telas mostram os próprios erros; aqui só faltou a atualização
      } finally {
        if (ativo) setSincronizando(false);
      }
    })();
    return () => { ativo = false; };
  }, []);

  return { sincronizando, versao };
}
