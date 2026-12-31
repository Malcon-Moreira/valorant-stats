import { useSearchParams } from 'react-router-dom';
import { Elo } from '../components/Visuais';
import { Avatar, Jogador, Painel, Resposta, Selecao, Titulo, Vazio } from '../components/Interface';
import { numero, PERIODOS } from '../formato';
import { useDados } from '../hooks/useDados';

const LINHAS = [
  ['Partidas', 'partidas', 0],
  ['K/D', 'kd', 2],
  ['Win rate', 'win_rate', 1, '%'],
  ['Kills por partida', 'media_kills', 1],
  ['Assistências por partida', 'media_assists', 1],
  ['Headshot', 'hs_medio', 1, '%'],
  ['ACS', 'acs', 0],
  ['Dano por rodada', 'adr', 0]
];

export default function Comparar() {
  const [params, setParams] = useSearchParams();
  const lista = useDados('/api/jogadores');
  return (
    <>
      <Titulo descricao="Escolha dois jogadores para ver os números lado a lado.">Comparar</Titulo>
      <Resposta de={lista}>
        {({ eu, jogadores }) => {
          const mudar = (campo, valor) => setParams({ ...Object.fromEntries(params), [campo]: valor }, { replace: true });
          const a = params.get('a') || String(eu);
          const outro = jogadores.find((j) => String(j.id_player) !== a);
          const b = params.get('b') || String(outro?.id_player ?? '');
          const periodo = params.get('periodo') || 'trimestre';
          const opcoes = jogadores.map((j) => [String(j.id_player), j.nick]);
          if (!outro) return <Vazio>É preciso ter pelo menos dois jogadores cadastrados.</Vazio>;
          return (
            <>
              <div className="grid grid-cols-2 sm:flex gap-2">
                <Selecao rotulo="Primeiro jogador" valor={a} aoMudar={(v) => mudar('a', v)} opcoes={opcoes} />
                <Selecao rotulo="Segundo jogador" valor={b} aoMudar={(v) => mudar('b', v)} opcoes={opcoes} />
                <Selecao rotulo="Período" valor={periodo} aoMudar={(v) => mudar('periodo', v)} opcoes={PERIODOS} className="col-span-2" />
              </div>
              {a === b
                ? <Vazio>Escolha dois jogadores diferentes.</Vazio>
                : <Resultado caminho={`/api/comparar?a=${a}&b=${b}&periodo=${periodo}`} />}
            </>
          );
        }}
      </Resposta>
    </>
  );
}

function Resultado({ caminho }) {
  const resposta = useDados(caminho);
  return (
    <Resposta de={resposta}>
      {({ jogadores: [a, b], juntos }) => (
        <>
          <Painel semMargem>
            <table className="w-full tabular-nums table-fixed">
              <thead>
                <tr className="border-b border-linha">
                  {[a, null, b].map((j, i) => (j ? (
                    <th key={j.id_player} scope="col" className="px-3 py-6 align-top font-normal">
                      <Avatar id={j.id_player} nick={j.nick} className="w-14 h-14 text-xl" />
                      <Jogador id={j.id_player} nick={j.nick} className="block mt-3 text-lg font-semibold break-words" />
                      {j.rank && (
                        <span className="flex flex-wrap items-center justify-center gap-1.5 mt-1 text-sm text-suave">
                          <Elo rank={j.rank} tamanho="w-6 h-6" />{j.rank.tier_name}
                        </span>
                      )}
                    </th>
                  ) : <td key={i} className="text-center text-suave">contra</td>))}
                </tr>
              </thead>
              <tbody className="divide-y divide-linha/60">
                {LINHAS.map(([titulo, campo, casas, sufixo = '']) => {
                  const [x, y] = [a.resumo?.[campo] ?? null, b.resumo?.[campo] ?? null];
                  if (x === null && y === null) return null;
                  // As barras crescem do centro para fora, na mesma escala
                  const maior = Math.max(x ?? 0, y ?? 0) || 1;
                  const celula = (v, rival, esquerda) => {
                    // Ter mais partidas não é ser melhor, por isso essa linha não tem vencedor
                    const venceu = campo !== 'partidas' && v !== null && rival !== null && v > rival;
                    return (
                      <td className="px-3 sm:px-6 py-3.5">
                        <span className={`placar block text-2xl sm:text-3xl ${esquerda ? 'text-right' : ''} ${venceu ? 'text-ganho' : ''}`}>
                          {v === null ? '–' : `${numero(v, casas)}${sufixo}`}
                          {venceu && <span className="sr-only"> (melhor)</span>}
                        </span>
                        <span aria-hidden="true" className={`flex h-1.5 mt-2 rounded-full bg-alto overflow-hidden ${esquerda ? 'justify-end' : ''}`}>
                          <span className={`rounded-full ${venceu ? 'bg-ganho' : 'bg-apagado'}`} style={{ width: `${((v ?? 0) / maior) * 100}%` }} />
                        </span>
                      </td>
                    );
                  };
                  return (
                    <tr key={campo}>
                      {celula(x, y, true)}
                      <th scope="row" className="px-1 text-center text-sm sm:text-base font-normal text-suave">{titulo}</th>
                      {celula(y, x, false)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Painel>
          <Painel titulo="Um com o outro">
            <dl className="grid sm:grid-cols-2 gap-6">
              <div>
                <dt className="text-suave">No mesmo time</dt>
                <dd className="mt-1"><span className="placar text-3xl">{juntos.vitorias}</span> {juntos.vitorias === 1 ? 'vitória' : 'vitórias'} em {juntos.mesmo_time} {juntos.mesmo_time === 1 ? 'partida' : 'partidas'}</dd>
              </div>
              <div>
                <dt className="text-suave">Em times opostos</dt>
                <dd className="mt-1">{a.nick} <span className="placar text-3xl mx-1">{juntos.a_venceu} × {juntos.b_venceu}</span> {b.nick}</dd>
              </div>
            </dl>
          </Painel>
        </>
      )}
    </Resposta>
  );
}
