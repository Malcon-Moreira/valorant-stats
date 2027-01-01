import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Link2, Scale } from 'lucide-react';
import { Agente, Elo, Mapa, AgenteClasse } from '../components/Visuais';
import { Alternar, Medida, Painel, Resposta, Selecao, Tabela, Vazio, Variacao } from '../components/Interface';
import { melhorMapa, projetarElo, resumir, TIER_IMORTAL } from '../estatisticas';
import { CLASSES, comSinal, corResultado, dataHora, numero, PERIODOS, textoSemana } from '../formato';
import { useDados } from '../hooks/useDados';

// A biblioteca de gráficos é pesada; só é baixada quando há gráfico para mostrar
const grafico = (nome) => lazy(() => import('../components/Graficos').then((m) => ({ default: m[nome] })));
const KillsMortes = grafico('KillsMortes');
const EvolucaoElo = grafico('EvolucaoElo');
const SaldoSemanal = grafico('SaldoSemanal');
const Espaco = () => <div className="h-[280px]" />;

export default function Perfil() {
  const { id } = useParams();
  // A chave faz a tela recomeçar do zero ao trocar de jogador
  return <PerfilDe key={id || 'eu'} id={id} />;
}

function PerfilDe({ id }) {
  const [params, setParams] = useSearchParams();
  const semana = params.get('semana') || '';
  const resposta = useDados(`${id ? `/api/player/${id}` : '/api/matches'}${semana ? `?week=${semana}` : ''}`);
  const idJogador = resposta.dados?.profile.id_player;
  const elo = useDados(idJogador ? `/api/player/${idJogador}/rank` : null);
  const [classe, setClasse] = useState('');

  const mudarSemana = (nova) => setParams(nova ? { semana: nova } : {}, { replace: true });

  return (
    <Resposta de={resposta}>
      {({ profile, matches, previous, week_start: inicio, current_week: atual, available_weeks: semanas }) => {
        const partidas = classe ? matches.filter((m) => m.class === classe) : matches;
        const passadas = semanas.filter((s) => s !== atual);
        const rank = elo.dados?.rank ?? profile.rank;
        return (
          <>
            <Cabecalho {...{ profile, rank, elo, proprio: !id }} projecao={inicio === atual && projetarElo(partidas, rank)} />

            <div className="pt-2 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight">{id ? `A semana de ${profile.nick}` : 'Sua semana'}</h2>
                <p className="text-suave mt-1">{textoSemana(inicio)}, de segunda a domingo</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Selecao
                  rotulo="Semana"
                  valor={semana && semana !== atual ? semana : ''}
                  aoMudar={mudarSemana}
                  opcoes={[['', `Semana atual (${textoSemana(atual)})`], ...passadas.map((s) => [s, `Semana de ${textoSemana(s)}`])]}
                />
                <Selecao rotulo="Classe" valor={classe} aoMudar={setClasse} opcoes={[['', 'Todas as classes'], ...CLASSES.map((c) => [c, c])]} />
              </div>
            </div>

            {partidas.length ? (
              <>
                <Numeros partidas={partidas} anterior={classe ? null : previous} />
                <Painel titulo="Kills e mortes por partida">
                  <Suspense fallback={<Espaco />}><KillsMortes partidas={[...partidas].reverse()} /></Suspense>
                </Painel>
                <Historico partidas={partidas} />
              </>
            ) : (
              <Vazio>
                {classe ? `Nenhuma partida de ${classe} nesta semana.` : 'Nenhuma partida registrada nesta semana.'}
                {!classe && inicio === atual && passadas[0] && (
                  <button type="button" onClick={() => mudarSemana(passadas[0])} className="block mx-auto mt-3 text-texto font-semibold underline underline-offset-4 decoration-marca decoration-2">
                    Ver a semana de {textoSemana(passadas[0])}
                  </button>
                )}
              </Vazio>
            )}

            <Evolucao id={profile.id_player} />
            <Rendimento id={profile.id_player} />
          </>
        );
      }}
    </Resposta>
  );
}

function Cabecalho({ profile, rank, elo, projecao, proprio }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    const link = `${window.location.origin}/#/jogador/${profile.id_player}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      window.prompt('Copie o link do perfil:', link);
    }
  };
  const aoVivo = elo.dados?.ao_vivo;

  return (
    <section className="painel overflow-hidden relative">
      {profile.card_url && (
        <img
          src={profile.card_url}
          alt=""
          className="w-full h-32 object-cover mask-b-from-40% md:absolute md:right-0 md:inset-y-0 md:h-full md:w-3/5 md:mask-b-from-100% md:mask-l-from-30%"
        />
      )}
      <div className={`relative p-5 sm:p-8 ${profile.card_url ? 'pt-2 sm:pt-4 md:pt-8 md:max-w-[62%]' : ''}`}>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight break-words">
          {profile.nick}<span className="text-suave text-xl font-normal">#{profile.tag}</span>
        </h1>

        {rank ? (
          <div className="flex items-center gap-4 mt-5 max-w-sm">
            <Elo rank={rank} tamanho="w-14 h-14" />
            <div className="grow">
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-lg font-semibold">{rank.tier_name}</span>
                <span className="text-suave"><span className="placar text-2xl text-texto">{rank.rr ?? 0}</span> RR</span>
              </p>
              {rank.tier < TIER_IMORTAL && (
                <span aria-hidden="true" className="block h-1.5 mt-1.5 rounded-full bg-alto overflow-hidden">
                  <span className="block h-full rounded-full bg-marca" style={{ width: `${Math.min(100, rank.rr ?? 0)}%` }} />
                </span>
              )}
            </div>
          </div>
        ) : (
          <p className="text-suave mt-5">{elo.dados || elo.erro ? 'Elo indisponível no momento' : 'Buscando o elo...'}</p>
        )}

        <div className="mt-4 min-h-6 text-suave max-w-md">
          {rank && !elo.carregando && !aoVivo && <p>Último elo conhecido.</p>}
          {projecao && (
            <p>
              <strong className="font-semibold text-texto">
                {projecao.faltam ? `Cerca de ${projecao.faltam} ${projecao.faltam === 1 ? 'partida' : 'partidas'} para subir` : 'Nesse ritmo, não sobe de elo'}
              </strong>
              , com {projecao.real ? 'média' : 'média estimada'} de{' '}
              <span className={projecao.media > 0 ? 'text-ganho' : 'text-perda'}>{comSinal(projecao.media, 1)} RR</span> por partida na semana.
            </p>
          )}
        </div>

        <div className="flex flex-wrap gap-3 mt-6">
          <button type="button" onClick={copiar} className={ACAO}>
            <Link2 className="w-4 h-4" aria-hidden="true" />{copiado ? 'Link copiado' : 'Copiar link'}
          </button>
          <Link to={proprio ? `/comparar?a=${profile.id_player}` : `/comparar?b=${profile.id_player}`} className={ACAO}>
            <Scale className="w-4 h-4" aria-hidden="true" />Comparar
          </Link>
        </div>
      </div>
    </section>
  );
}

const ACAO = 'inline-flex items-center gap-2 rounded-[0.625rem] border border-linha bg-painel/80 px-4 py-2 text-sm font-medium hover:border-apagado transition-colors';

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

/** Uma marca por partida, da mais antiga para a mais nova: vitória sobe, derrota desce. */
function Sequencia({ partidas }) {
  const conta = (resultado) => partidas.filter((p) => p.result === resultado).length;
  const [v, d, e] = ['Vitória', 'Derrota', 'Empate'].map(conta);
  return (
    <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
      <p>
        <span className="placar text-5xl sm:text-6xl">{plural(partidas.length, 'partida', 'partidas')}</span>
        <span className="block text-suave mt-2">
          <span className="text-ganho">{plural(v, 'vitória', 'vitórias')}</span>, <span className="text-perda">{plural(d, 'derrota', 'derrotas')}</span>
          {e > 0 && ` e ${plural(e, 'empate', 'empates')}`}
        </span>
      </p>
      <div className="flex flex-wrap gap-1.5">
        {[...partidas].reverse().map((p) => (
          <Link
            key={p.match_id}
            to={`/partida/${p.match_id}`}
            title={`${p.result || 'Sem resultado'} em ${p.map}`}
            aria-label={`${p.result || 'Sem resultado'} em ${p.map}`}
            className="group flex w-4 h-14 rounded bg-fundo/60 hover:bg-alto"
          >
            <span className={`w-full rounded ${{ 'Vitória': 'h-1/2 self-start bg-ganho', 'Derrota': 'h-1/2 self-end bg-perda' }[p.result] || 'h-1 self-center bg-apagado'}`} />
          </Link>
        ))}
      </div>
    </div>
  );
}

function Numeros({ partidas, anterior }) {
  const atual = resumir(partidas);
  const mapa = melhorMapa(partidas);
  const itens = [
    ['K/D', 'kd', 2],
    ['Win rate', 'win_rate', 1, '%'],
    ['Headshot', 'hs_medio', 1, '%'],
    // Partidas antigas não têm as rodadas; nesse caso fica o score
    atual.acs === null ? ['Score', 'score_medio', 0] : ['ACS', 'acs', 0],
    ['Dano por rodada', 'adr', 0],
    ['Assistências', 'media_assists', 1]
  ].filter(([, campo]) => atual[campo] !== null);

  return (
    <section aria-label="Resumo da semana" className="painel overflow-hidden">
      <Sequencia partidas={partidas} />
      {/* Semanas antigas têm menos números; os que existem ocupam a linha toda */}
      <dl className="flex flex-wrap gap-px bg-linha border-y border-linha">
        {itens.map(([titulo, campo, casas, sufixo = '']) => (
          <div key={titulo} className="grow basis-2/5 sm:basis-1/4 lg:basis-0 bg-painel px-5 sm:px-6 py-5 min-w-0">
            <dt className="text-sm text-suave">{titulo}</dt>
            <dd className="placar text-4xl mt-2">{numero(atual[campo], casas)}{sufixo}</dd>
            {anterior && anterior[campo] !== null && <dd className="mt-2"><Variacao valor={atual[campo] - anterior[campo]} casas={casas} /></dd>}
          </div>
        ))}
      </dl>
      <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 text-sm text-suave">
        {mapa
          ? <p className="flex flex-wrap items-center gap-x-2 gap-y-1">Melhor mapa: <strong className="font-semibold text-texto"><Mapa nome={mapa.nome} /></strong> {numero(mapa.taxa)}% de vitórias em {mapa.partidas} partidas</p>
          : <p>Vença em um mapa jogado 2 vezes ou mais para ver o seu melhor mapa.</p>}
        {anterior && <p>As setas comparam com a semana anterior ({plural(anterior.partidas, 'partida', 'partidas')}).</p>}
      </div>
    </section>
  );
}

function Historico({ partidas }) {
  const temRr = partidas.some((p) => p.rr !== null);
  return (
    <Painel titulo="Histórico de partidas" semMargem>
      <Tabela
        linhas={partidas}
        chave={(p) => p.match_id}
        colunas={[
          { titulo: 'Data', alinhar: 'left', extra: true, valor: (p) => {
            const [data, hora] = dataHora(p.date);
            return <Link to={`/partida/${p.match_id}`} className="hover:underline underline-offset-4 whitespace-nowrap">{data} <span className="text-suave">{hora}</span></Link>;
          } },
          { titulo: 'Partida', alinhar: 'left', valor: (p) => (
            <Link to={`/partida/${p.match_id}`} className="inline-flex items-center gap-2 align-middle font-medium hover:underline underline-offset-4">
              <span className="md:hidden"><Agente nome={p.agent} tamanho="w-8 h-8" rotulo={false} /></span>
              <span>
                <Mapa nome={p.map} />
                <span className="block text-sm text-suave md:hidden">{dataHora(p.date)[0].slice(0, 5)} às {dataHora(p.date)[1]}</span>
              </span>
            </Link>
          ) },
          { titulo: 'Agente', alinhar: 'left', extra: true, valor: (p) => <AgenteClasse nome={p.agent} classe={p.class} /> },
          { titulo: 'Resultado', valor: (p) => (
            <span className={`font-semibold ${corResultado(p.result)}`}>
              {p.result || '–'}
              {temRr && p.rr !== null && <span className="block text-sm font-medium">{comSinal(p.rr)} RR</span>}
            </span>
          ) },
          { titulo: 'K/D/A', valor: (p) => (
            <span className="whitespace-nowrap font-semibold">
              {p.kills}/{p.deaths}{p.assists !== null && `/${p.assists}`}
            </span>
          ) },
          { titulo: 'K/D', extra: true, valor: (p) => (
            <span className={`font-semibold ${p.kills >= p.deaths ? 'text-ganho' : 'text-perda'}`}>{numero(p.deaths ? p.kills / p.deaths : p.kills, 2)}</span>
          ) },
          { titulo: 'HS', extra: true, valor: (p) => `${numero(p.headshot_percent, 1)}%` },
          { titulo: 'ACS', alinhar: 'right', extra: true, valor: (p) => numero(p.rounds ? p.score / p.rounds : null) },
          { titulo: 'Score', alinhar: 'right', extra: true, valor: (p) => numero(p.score) }
        ]}
      />
    </Painel>
  );
}

function Evolucao({ id }) {
  const resposta = useDados(`/api/player/${id}/elo`);
  const [visao, setVisao] = useState('elo');
  const pontos = useMemo(() => (resposta.dados?.partidas || []).filter((p) => p.elo !== null), [resposta.dados]);
  return (
    <Painel
      titulo="Evolução do elo"
      acao={pontos.length > 1 && <Alternar valor={visao} aoMudar={setVisao} opcoes={[['elo', 'Elo'], ['saldo', 'RR por semana']]} />}
    >
      <Resposta de={resposta}>
        {({ semanas }) => (pontos.length > 1 ? (
          <Suspense fallback={<Espaco />}>
            {visao === 'elo' ? <EvolucaoElo pontos={pontos} /> : <SaldoSemanal semanas={semanas} />}
          </Suspense>
        ) : (
          <p className="text-center text-suave">O gráfico aparece depois das próximas partidas ranqueadas.</p>
        ))}
      </Resposta>
    </Painel>
  );
}

function Rendimento({ id }) {
  const [periodo, setPeriodo] = useState('trimestre');
  const [visao, setVisao] = useState('mapas');
  const resposta = useDados(`/api/player/${id}/desempenho?periodo=${periodo}`);
  return (
    <Painel
      titulo="Rendimento por mapa e agente"
      semMargem
      acao={
        <div className="flex flex-wrap gap-2">
          <Alternar valor={visao} aoMudar={setVisao} opcoes={[['mapas', 'Mapas'], ['agentes', 'Agentes']]} />
          <Selecao rotulo="Período" valor={periodo} aoMudar={setPeriodo} opcoes={PERIODOS} />
        </div>
      }
    >
      <Resposta de={resposta}>
        {(dados) => (dados[visao].length ? (
          <Tabela
            linhas={dados[visao]}
            chave={(l) => l.nome}
            colunas={[
              { titulo: visao === 'mapas' ? 'Mapa' : 'Agente', alinhar: 'left', valor: (l) => (
                <span className="font-medium">{visao === 'mapas' ? <Mapa nome={l.nome} /> : <Agente nome={l.nome} />}</span>
              ) },
              { titulo: 'Partidas', valor: (l) => l.partidas },
              { titulo: 'Win rate', valor: (l) => <Medida parte={l.win_rate / 100}>{numero(l.win_rate, 1)}%</Medida> },
              { titulo: 'K/D', valor: (l) => numero(l.kd, 2) },
              { titulo: 'HS', extra: true, valor: (l) => `${numero(l.hs_medio, 1)}%` },
              { titulo: 'ACS', extra: true, valor: (l) => numero(l.acs) }
            ]}
          />
        ) : <p className="p-6 text-center text-suave">Nenhuma partida neste período.</p>)}
      </Resposta>
    </Painel>
  );
}
