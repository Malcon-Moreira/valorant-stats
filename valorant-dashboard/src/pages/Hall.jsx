import { Link } from 'react-router-dom';
import { Avatar, Jogador, Painel, Pessoa, Resposta, Tabela, Titulo, Vazio } from '../components/Interface';
import { dataHora, numero, textoSemana } from '../formato';
import { useDados } from '../hooks/useDados';

export default function Hall() {
  const resposta = useDados('/api/hall');
  return (
    <>
      <Titulo descricao="Os MVPs, os recordes e as sequências do grupo. A semana em andamento só entra quando acaba.">Hall da fama</Titulo>
      <Resposta de={resposta}>
        {({ semanas, contagem, recordes, sequencias }) => (recordes.length ? (
          <>
            <section aria-label="Recordes" className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
              {recordes.map((r) => (
                <div key={r.titulo} className="painel p-5 sm:p-6 min-w-0">
                  <p className="placar text-5xl">
                    {numero(r.valor)}{r.unidade === '%' && '%'}
                  </p>
                  <h2 className="text-suave mt-2">{r.titulo}</h2>
                  <div className="flex items-center gap-3 mt-5 pt-4 border-t border-linha">
                    <Avatar id={r.id_player} nick={r.nick} />
                    <div className="min-w-0 leading-snug">
                      <Jogador id={r.id_player} nick={r.nick} className="font-semibold break-words" />
                      <Link to={`/partida/${r.match_id}`} className="block text-sm text-suave hover:text-texto">
                        {r.agent} em {r.map}, {dataHora(r.data)[0]}
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Painel titulo="Quem mais foi MVP" semMargem>
                <Tabela
                  linhas={contagem}
                  chave={(c) => c.id_player}
                  colunas={[
                    { titulo: 'Jogador', alinhar: 'left', valor: (c) => <Pessoa id={c.id_player} nick={c.nick} /> },
                    { titulo: 'MVP', valor: (c) => <strong className="text-ouro">{c.mvps}</strong> },
                    { titulo: 'Fudido', valor: (c) => <span className="text-perda">{c.piores}</span> }
                  ]}
                />
              </Painel>
              <Painel titulo="Maiores sequências" semMargem>
                <Tabela
                  linhas={[...sequencias.vitorias, ...sequencias.derrotas]}
                  chave={(s) => `${s.tipo}-${s.id_player}`}
                  colunas={[
                    { titulo: 'Jogador', alinhar: 'left', valor: (s) => <Pessoa id={s.id_player} nick={s.nick} /> },
                    { titulo: 'Sequência', valor: (s) => (
                      <span className={s.tipo === 'vitorias' ? 'text-ganho' : 'text-perda'}>
                        {s.maior} {s.tipo === 'vitorias' ? (s.maior === 1 ? 'vitória' : 'vitórias') : (s.maior === 1 ? 'derrota' : 'derrotas')}
                      </span>
                    ) },
                    { titulo: 'Agora', valor: (s) => s.atual || '–' }
                  ]}
                />
              </Painel>
            </div>

            {semanas.length > 0 && (
              <Painel titulo="Semana a semana" semMargem>
                <Tabela
                  linhas={semanas}
                  chave={(s) => s.semana}
                  colunas={[
                    { titulo: 'Semana', alinhar: 'left', valor: (s) => (
                      <Link to={`/ranking?data=${s.semana}`} className="whitespace-nowrap hover:underline underline-offset-4">{textoSemana(s.semana)}</Link>
                    ) },
                    { titulo: 'MVP', alinhar: 'left', valor: ({ mvp }) => <Jogador id={mvp.id_player} nick={mvp.nick} className="font-semibold" /> },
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
