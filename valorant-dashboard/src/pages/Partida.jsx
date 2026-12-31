import { useNavigate, useParams } from 'react-router-dom';
import { Agente, Elo, Mapa } from '../components/Visuais';
import { Jogador, Painel, Resposta, Tabela } from '../components/Interface';
import { dataHora, numero } from '../formato';
import { useDados } from '../hooks/useDados';

const TIMES = { red: 'Time vermelho', blue: 'Time azul' };

export default function Partida() {
  const { id } = useParams();
  const navegar = useNavigate();
  const resposta = useDados(`/api/partida/${id}`);
  return (
    <>
      <button type="button" onClick={() => navegar(-1)} className="text-sm text-[#ff4655] hover:underline font-semibold">← Voltar</button>
      <Resposta de={resposta}>
        {(p) => {
          const porTime = Object.keys(TIMES).map((time) => ({
            time,
            rodadas: p[`rodadas_${time}`],
            jogadores: p.jogadores.filter((j) => j.time === time).sort((x, y) => y.score - x.score)
          }));
          // Primeiro o time de quem é do site
          porTime.sort((x, y) => y.jogadores.filter((j) => j.id_player).length - x.jogadores.filter((j) => j.id_player).length);
          const [meu, rival] = porTime;
          return (
            <>
              <div className="bg-[#1f2326] rounded-xl border border-slate-800 p-4 sm:p-6 flex flex-wrap items-center justify-between gap-4">
                <h1 className="text-xl sm:text-2xl font-bold text-white"><Mapa nome={p.mapa} tamanho="w-20 h-12" /></h1>
                <p className="text-3xl font-bold text-white tabular-nums" aria-label={`Placar: ${meu.rodadas} a ${rival.rodadas}`}>
                  <span className={meu.rodadas > rival.rodadas ? 'text-emerald-400' : ''}>{meu.rodadas}</span>
                  <span className="text-slate-500 mx-2">×</span>
                  <span className={rival.rodadas > meu.rodadas ? 'text-emerald-400' : ''}>{rival.rodadas}</span>
                </p>
                <p className="text-slate-400">{dataHora(p.inicio).join(' às ')}</p>
              </div>
              {porTime.map(({ time, rodadas, jogadores }) => (
                <Painel key={time} titulo={`${TIMES[time]}: ${rodadas} rodadas`} semMargem>
                  <Tabela
                    linhas={jogadores}
                    chave={(j, i) => `${j.nick}#${j.tag}-${i}`}
                    colunas={[
                      { titulo: 'Jogador', alinhar: 'left', valor: (j) => (
                        <span className="inline-flex items-center gap-2">
                          <Agente nome={j.agente} tamanho="w-7 h-7" rotulo={false} />
                          <Jogador id={j.id_player} nick={j.nick} className={j.id_player ? 'font-bold text-white' : ''} />
                        </span>
                      ) },
                      { titulo: 'Elo', extra: true, valor: (j) => (j.tier ? <span className="inline-flex"><Elo rank={{ tier: j.tier }} tamanho="w-6 h-6" /></span> : '–') },
                      { titulo: 'K/D/A', valor: (j) => <span className="text-white font-semibold whitespace-nowrap">{j.kills}/{j.deaths}/{j.assists}</span> },
                      { titulo: 'ACS', valor: (j) => numero(p.rodadas ? j.score / p.rodadas : null) },
                      { titulo: 'ADR', extra: true, valor: (j) => numero(p.rodadas && j.damage !== null ? j.damage / p.rodadas : null) },
                      { titulo: 'HS', extra: true, valor: (j) => `${numero(j.hs, 1)}%` },
                      { titulo: 'First bloods', extra: true, valor: (j) => numero(j.first_bloods) },
                      { titulo: 'First deaths', extra: true, valor: (j) => numero(j.first_deaths) }
                    ]}
                  />
                </Painel>
              ))}
            </>
          );
        }}
      </Resposta>
    </>
  );
}
