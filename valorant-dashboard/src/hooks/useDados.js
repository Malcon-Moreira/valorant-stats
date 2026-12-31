import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, memoria } from '../api';

/** Muda quando chegam partidas novas, e então as telas abertas se atualizam. */
export const Versao = createContext(0);

/**
 * Busca `caminho` na API. Enquanto a resposta não chega, devolve o que já se sabe:
 * a resposta guardada desse caminho ou a do caminho anterior (com `carregando`).
 */
export function useDados(caminho) {
  const versao = useContext(Versao);
  const [tentativa, setTentativa] = useState(0);
  const [estado, setEstado] = useState({ caminho: null, dados: null, erro: null });

  useEffect(() => {
    if (!caminho) return undefined;
    let ativo = true;
    api(caminho).then(
      (dados) => {
        memoria.set(caminho, dados);
        if (ativo) setEstado({ caminho, dados, erro: null });
      },
      // Uma falha ao atualizar não apaga o que já está na tela
      (erro) => ativo && setEstado({ caminho, dados: memoria.get(caminho) ?? null, erro })
    );
    return () => { ativo = false; };
  }, [caminho, versao, tentativa]);

  const tentarDeNovo = useCallback(() => {
    setEstado((atual) => ({ ...atual, caminho: null, erro: null }));
    setTentativa((n) => n + 1);
  }, []);

  if (estado.caminho === caminho) return { ...estado, carregando: false, tentarDeNovo };
  const guardado = caminho ? memoria.get(caminho) : null;
  return { dados: guardado ?? estado.dados, erro: null, carregando: Boolean(caminho) && !guardado, tentarDeNovo };
}
