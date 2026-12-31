import { useSearchParams } from 'react-router-dom';
import { Scale } from 'lucide-react';
import { Elo } from '../components/Visuais';
import { Jogador, Painel, Resposta, Selecao, Titulo, Vazio } from '../components/Interface';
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
      <Titulo icone={Scale} descricao="Escolha dois jogadores para ver os números lado a lado.">Comparar</Titulo>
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
              <div className="flex flex-wrap items-center gap-2">
                <Selecao rotulo="Primeiro jogador" valor={a} aoMudar={(v) => mudar('a', v)} opcoes={opcoes} />
                <span className="text-slate-400">e</span>
                <Selecao rotulo="Segundo jogador" valor={b} aoMudar={(v) => mudar('b', v)} opcoes={opcoes} />
                <Selecao rotulo="Período" valor={periodo} aoMudar={(v) => mudar('periodo', v)} opcoes={PERIODOS} />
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
            <table className="w-full text-sm sm:text-base tabular-nums table-fixed">
              <thead className="bg-[#161a1d]">
                <tr>
                  {[a, null, b].map((j, i) => (j ? (
                    <th key={j.id_player} scope="col" className="p-4 align-top">
                      <Jogador id={j.id_player} nick={j.nick} className="font-bold text-white break-words" />
                      <span className="flex justify-center mt-2 text-xs">{j.rank && <Elo rank={j.rank} />}</span>
                    </th>
                  ) : <td key={i} />))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/50">
                {LINHAS.map(([titulo, campo, casas, sufixo = '']) => {
                  const [x, y] = [a.resumo?.[campo] ?? null, b.resumo?.[campo] ?? null];
                  if (x === null && y === null) return null;
                  const celula = (v, rival) => (
                    // Ter mais partidas não é ser melhor, por isso essa linha não tem vencedor
                    <td className={`p-3 text-center ${campo !== 'partidas' && v !== null && rival !== null && v > rival ? 'text-emerald-400 font-bold' : 'text-slate-300'}`}>
                      {v === null ? '–' : `${numero(v, casas)}${sufixo}`}
                    </td>
                  );
                  return (
                    <tr key={campo}>
                      {celula(x, y)}
                      <th scope="row" className="p-3 text-center text-xs sm:text-sm font-medium text-slate-400">{titulo}</th>
                      {celula(y, x)}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Painel>
          <Painel titulo="Um com o outro">
            <ul className="space-y-1 text-slate-300">
              <li>No mesmo time: {juntos.mesmo_time} partidas e {juntos.vitorias} vitórias.</li>
              <li>Em times opostos: {a.nick} venceu {juntos.a_venceu} e {b.nick} venceu {juntos.b_venceu}.</li>
            </ul>
          </Painel>
        </>
      )}
    </Resposta>
  );
}
