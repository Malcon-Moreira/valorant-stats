import { useState } from 'react';
import { Handshake } from 'lucide-react';
import { Jogador, Painel, Resposta, Selecao, Tabela, Titulo, Vazio, Variacao } from '../components/Interface';
import { numero, PERIODOS } from '../formato';
import { useDados } from '../hooks/useDados';

export default function Duplas() {
  const [periodo, setPeriodo] = useState('trimestre');
  const resposta = useDados(`/api/duplas?periodo=${periodo}`);
  return (
    <>
      <Titulo
        icone={Handshake}
        descricao="Quem ganha mais quando joga junto, com pelo menos 3 partidas no mesmo time."
        acao={<Selecao rotulo="Período" valor={periodo} aoMudar={setPeriodo} opcoes={PERIODOS} />}
      >
        Duplas
      </Titulo>
      <Resposta de={resposta}>
        {(duplas) => (duplas.length ? (
          <Painel semMargem>
            <Tabela
              linhas={duplas}
              chave={(d) => d.jogadores.map((j) => j.id_player).join('-')}
              colunas={[
                { titulo: 'Dupla', alinhar: 'left', valor: ({ jogadores: [a, b] }) => (
                  <span className="font-bold text-white">
                    <Jogador id={a.id_player} nick={a.nick} /> <span className="text-slate-500 font-normal">e</span> <Jogador id={b.id_player} nick={b.nick} />
                  </span>
                ) },
                { titulo: 'Partidas', valor: (d) => d.partidas },
                { titulo: 'Vitórias', extra: true, valor: (d) => d.vitorias },
                { titulo: 'Win rate', valor: (d) => <strong className="text-white">{numero(d.win_rate, 1)}%</strong> },
                { titulo: 'Sinergia', valor: (d) => <Variacao valor={d.sinergia} casas={1} /> }
              ]}
            />
            <p className="px-4 py-3 text-xs text-slate-400 border-t border-slate-800">
              Sinergia é a diferença, em pontos, entre o win rate da dupla e a média do win rate dos dois em todas as partidas.
            </p>
          </Painel>
        ) : <Vazio>Nenhuma dupla jogou 3 partidas juntas neste período.</Vazio>)}
      </Resposta>
    </>
  );
}
