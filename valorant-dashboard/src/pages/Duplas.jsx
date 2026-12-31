import { useState } from 'react';
import { Avatar, Jogador, Medida, Nota, Painel, Resposta, Selecao, Tabela, Titulo, Vazio, Variacao } from '../components/Interface';
import { numero, PERIODOS } from '../formato';
import { useDados } from '../hooks/useDados';

export default function Duplas() {
  const [periodo, setPeriodo] = useState('trimestre');
  const resposta = useDados(`/api/duplas?periodo=${periodo}`);
  return (
    <>
      <Titulo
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
                  <span className="inline-flex items-center gap-3">
                    <span className="hidden sm:flex -space-x-2.5">
                      {[a, b].map((j) => <Avatar key={j.id_player} id={j.id_player} nick={j.nick} className="w-9 h-9 text-sm ring-2 ring-painel" />)}
                    </span>
                    <span className="font-semibold">
                      <Jogador id={a.id_player} nick={a.nick} /> <span className="text-suave font-normal">e</span> <Jogador id={b.id_player} nick={b.nick} />
                    </span>
                  </span>
                ) },
                { titulo: 'Partidas', valor: (d) => d.partidas },
                { titulo: 'Vitórias', extra: true, valor: (d) => d.vitorias },
                { titulo: 'Win rate', valor: (d) => <Medida parte={d.win_rate / 100}>{numero(d.win_rate, 1)}%</Medida> },
                { titulo: 'Sinergia', valor: (d) => <Variacao valor={d.sinergia} casas={1} /> }
              ]}
            />
            <Nota>
              Sinergia é a diferença, em pontos, entre o win rate da dupla e a média do win rate dos dois em todas as partidas.
            </Nota>
          </Painel>
        ) : <Vazio>Nenhuma dupla jogou 3 partidas juntas neste período.</Vazio>)}
      </Resposta>
    </>
  );
}
