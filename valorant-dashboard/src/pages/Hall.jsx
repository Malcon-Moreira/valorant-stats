import { Link } from 'react-router-dom';
import { Award, Crown, Flame, History, Medal } from 'lucide-react';
import { Jogador, Painel, Resposta, Tabela, Titulo, Vazio } from '../components/Interface';
import { Agente } from '../components/Visuais';
import { dataHora, numero, textoSemana } from '../formato';
import { useDados } from '../hooks/useDados';

export default function Hall() {
  const resposta = useDados('/api/hall');
  return (
    <>
      <Titulo icone={Medal} descricao="Os MVPs, os recordes e as sequências do grupo. A semana em andamento só entra quando acaba.">Hall da Fama</Titulo>
      <Resposta de={resposta}>
        {({ semanas, contagem, recordes, sequencias }) => (recordes.length ? (
          <>
            <Painel titulo="Recordes" icone={Award}>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {recordes.map((r) => (
                  <div key={r.titulo} className="bg-[#161a1d] border border-slate-800 rounded-lg p-4">
                    <p className="text-xs font-bold text-slate-400 uppercase">{r.titulo}</p>
                    <p className="text-2xl font-bold text-white mt-1">
                      {numero(r.valor)}{r.unidade === '%' ? '%' : <span className="text-sm text-slate-400 font-medium"> {r.unidade}</span>}
                    </p>
                    <Jogador id={r.id_player} nick={r.nick} className="font-bold text-[#ff4655] hover:text-white" />
                    <Link to={`/partida/${r.match_id}`} className="flex items-center gap-1.5 text-xs text-slate-400 mt-1 hover:text-white">
                      <Agente nome={r.agent} tamanho="w-5 h-5" /> em {r.map}, {dataHora(r.data)[0]}
                    </Link>
                  </div>
                ))}
              </div>
            </Painel>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 sm:gap-8">
              <Painel titulo="Quem mais foi MVP" icone={Crown} semMargem>
                <Tabela
                  linhas={contagem}
                  chave={(c) => c.id_player}
                  colunas={[
                    { titulo: 'Jogador', alinhar: 'left', valor: (c) => <Jogador id={c.id_player} nick={c.nick} className="font-bold text-white" /> },
                    { titulo: 'MVP', valor: (c) => <strong className="text-yellow-400">{c.mvps}</strong> },
                    { titulo: 'Fudido', valor: (c) => <span className="text-red-400">{c.piores}</span> }
                  ]}
                />
              </Painel>
              <Painel titulo="Maiores sequências" icone={Flame} semMargem>
                <Tabela
                  linhas={[...sequencias.vitorias, ...sequencias.derrotas]}
                  chave={(s) => `${s.tipo}-${s.id_player}`}
                  colunas={[
                    { titulo: 'Jogador', alinhar: 'left', valor: (s) => <Jogador id={s.id_player} nick={s.nick} className="font-bold text-white" /> },
                    { titulo: 'Sequência', valor: (s) => (
                      <span className={s.tipo === 'vitorias' ? 'text-emerald-400' : 'text-red-400'}>
                        {s.maior} {s.tipo === 'vitorias' ? (s.maior === 1 ? 'vitória' : 'vitórias') : (s.maior === 1 ? 'derrota' : 'derrotas')}
                      </span>
                    ) },
                    { titulo: 'Agora', valor: (s) => s.atual || '–' }
                  ]}
                />
              </Painel>
            </div>

            {semanas.length > 0 && (
              <Painel titulo="Semana a semana" icone={History} semMargem>
                <Tabela
                  linhas={semanas}
                  chave={(s) => s.semana}
                  colunas={[
                    { titulo: 'Semana', alinhar: 'left', valor: (s) => (
                      <Link to={`/ranking?data=${s.semana}`} className="whitespace-nowrap hover:text-white">{textoSemana(s.semana)}</Link>
                    ) },
                    { titulo: 'MVP', alinhar: 'left', valor: ({ mvp }) => <Jogador id={mvp.id_player} nick={mvp.nick} className="font-bold text-white" /> },
                    { titulo: 'Rating', extra: true, valor: ({ mvp }) => numero(mvp.rating, 1) },
                    { titulo: 'Fudido', alinhar: 'left', valor: ({ pior }) => (pior ? <Jogador id={pior.id_player} nick={pior.nick} /> : '–') }
                  ]}
                />
              </Painel>
            )}
          </>
        ) : <Vazio>Ainda não há partidas registradas.</Vazio>)}
      </Resposta>
    </>
  );
}
