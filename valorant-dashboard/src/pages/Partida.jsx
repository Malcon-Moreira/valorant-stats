import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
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
      <button type="button" onClick={() => navegar(-1)} className="inline-flex items-center gap-2 text-suave hover:text-texto font-medium transition-colors"><ArrowLeft className="w-4 h-4" aria-hidden="true" />Voltar</button>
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
              <div className="painel p-5 sm:p-8 flex flex-wrap items-center justify-between gap-6">
                <div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight"><Mapa nome={p.mapa} tamanho="w-24 h-14 mr-2" /></h1>
                  <p className="text-suave mt-3">{dataHora(p.inicio).join(' às ')}</p>
                </div>
                <p className="placar text-6xl sm:text-7xl" aria-label={`Placar: ${meu.rodadas} a ${rival.rodadas}`}>
                  <span className={meu.rodadas > rival.rodadas ? 'text-ganho' : ''}>{meu.rodadas}</span>
                  <span className="text-apagado mx-3">×</span>
                  <span className={rival.rodadas > meu.rodadas ? 'text-ganho' : ''}>{rival.rodadas}</span>
                </p>
              </div>
              {porTime.map(({ time, rodadas, jogadores }) => (
                <Painel key={time} titulo={`${TIMES[time]}: ${rodadas} rodadas`} semMargem>
                  <Tabela
                    linhas={jogadores}
                    chave={(j, i) => `${j.nick}#${j.tag}-${i}`}
                    colunas={[
                      { titulo: 'Jogador', alinhar: 'left', valor: (j) => (
                        <span className="inline-flex items-center gap-3 align-middle">
                          <Agente nome={j.agente} tamanho="w-8 h-8" rotulo={false} />
                          <Jogador id={j.id_player} nick={j.nick} className={j.id_player ? 'font-semibold' : 'text-suave'} />
                        </span>
                      ) },
                      { titulo: 'Elo', extra: true, valor: (j) => (j.tier ? <span className="inline-flex"><Elo rank={{ tier: j.tier }} tamanho="w-6 h-6" /></span> : '–') },
                      { titulo: 'K/D/A', valor: (j) => <span className="font-semibold whitespace-nowrap">{j.kills}/{j.deaths}/{j.assists}</span> },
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
