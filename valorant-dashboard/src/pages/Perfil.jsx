import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Calendar, ChartLine, Link2, Map as IconeMapa, Scale, User } from 'lucide-react';
import { Agente, Elo, Mapa, SeloAgente } from '../components/Visuais';
import { Alternar, Painel, Resposta, Selecao, Tabela, Vazio, Variacao } from '../components/Interface';
import { melhorMapa, projetarElo, resumir } from '../estatisticas';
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

            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase">
                  {id ? `Desempenho de ${profile.nick}` : 'Seu Desempenho'}
                </h1>
                <p className="text-slate-400 mt-1">Semana de {textoSemana(inicio)}, de segunda a domingo</p>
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
                <Painel titulo="Kills e mortes por partida" icone={Calendar}>
                  <Suspense fallback={<Espaco />}><KillsMortes partidas={[...partidas].reverse()} /></Suspense>
                </Painel>
                <Historico partidas={partidas} />
              </>
            ) : (
              <Vazio>
                {classe ? `Nenhuma partida de ${classe} nesta semana.` : 'Nenhuma partida registrada nesta semana.'}
                {!classe && inicio === atual && passadas[0] && (
                  <button type="button" onClick={() => mudarSemana(passadas[0])} className="block mx-auto mt-3 text-[#ff4655] font-semibold hover:underline">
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
    <section className="bg-[#1f2326] rounded-xl border border-slate-800 shadow-lg flex flex-col md:flex-row items-center justify-between p-4 sm:p-6 gap-6">
      <div className="flex flex-col sm:flex-row items-center gap-5 text-center sm:text-left min-w-0">
        {profile.card_url && <img src={profile.card_url} alt="" className="h-20 w-44 object-cover rounded-lg border border-slate-700" />}
        <div className="min-w-0">
          <p className="text-2xl font-bold text-white break-words">
            {profile.nick}<span className="text-slate-500 text-lg font-normal">#{profile.tag}</span>
          </p>
          <div className="flex items-center justify-center sm:justify-start gap-2.5 mt-2 text-sm min-h-8">
            {rank ? (
              <>
                <Elo rank={rank} />
                <span className="text-white font-semibold">{rank.tier_name} · {rank.rr ?? 0} RR</span>
                {!elo.carregando && !aoVivo && <span className="text-slate-400">(último conhecido)</span>}
              </>
            ) : (
              <span className="text-slate-400">{elo.dados || elo.erro ? 'Elo indisponível no momento' : 'Buscando o elo...'}</span>
            )}
          </div>
          <div className="flex justify-center sm:justify-start gap-4 mt-2 text-sm text-slate-400">
            <button type="button" onClick={copiar} className="inline-flex items-center gap-1.5 hover:text-white">
              <Link2 className="w-4 h-4" />{copiado ? 'Link copiado' : 'Copiar link'}
            </button>
            <Link to={proprio ? `/comparar?a=${profile.id_player}` : `/comparar?b=${profile.id_player}`} className="inline-flex items-center gap-1.5 hover:text-white">
              <Scale className="w-4 h-4" />Comparar
            </Link>
          </div>
        </div>
      </div>

      {projecao && (
        <div className={`px-4 py-3 rounded-lg border text-center md:text-right ${
          projecao.faltam ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400' : 'bg-red-500/10 border-red-500/30 text-red-400'
        }`}>
          <p className="text-xs uppercase font-bold tracking-wider">Projeção de elo</p>
          <p className="text-base font-bold text-white mt-0.5">
            {projecao.faltam ? `Cerca de ${projecao.faltam} ${projecao.faltam === 1 ? 'partida' : 'partidas'} para subir` : 'Nesse ritmo, não sobe de elo'}
          </p>
          <p className="text-xs">
            {projecao.real ? 'Média' : 'Média estimada'} de {comSinal(projecao.media, 1)} RR por partida na semana
          </p>
        </div>
      )}
    </section>
  );
}

function Numeros({ partidas, anterior }) {
  const atual = resumir(partidas);
  const mapa = melhorMapa(partidas);
  const cartoes = [
    ['K/D', 'kd', 2],
    ['Win rate', 'win_rate', 1, '%'],
    ['Headshot', 'hs_medio', 1, '%'],
    // Partidas antigas não têm as rodadas; nesse caso fica o score
    atual.acs === null ? ['Score', 'score_medio', 0] : ['ACS', 'acs', 0],
    ['Dano por rodada', 'adr', 0],
    ['Assistências', 'media_assists', 1]
  ].filter(([, campo]) => atual[campo] !== null);

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        <Cartao titulo="Partidas" valor={partidas.length} variacao={anterior && <span className="text-xs text-slate-400">{anterior.partidas} na semana anterior</span>} />
        {cartoes.map(([titulo, campo, casas, sufixo = '']) => (
          <Cartao
            key={titulo}
            titulo={titulo}
            valor={`${numero(atual[campo], casas)}${sufixo}`}
            variacao={anterior?.[campo] !== null && anterior && <Variacao valor={atual[campo] - anterior[campo]} casas={casas} />}
          />
        ))}
        <Cartao
          titulo="Melhor mapa"
          valor={mapa ? <span className="text-base sm:text-lg"><Mapa nome={mapa.nome} tamanho="w-12 h-8" /></span> : '–'}
          variacao={<span className="text-xs text-slate-400">{mapa ? `${numero(mapa.taxa)}% em ${mapa.partidas} partidas` : 'Vença em um mapa jogado 2+ vezes'}</span>}
        />
      </div>
      {anterior && <p className="text-xs text-slate-400">As setas comparam com a semana anterior.</p>}
    </div>
  );
}

const Cartao = ({ titulo, valor, variacao }) => (
  <div className="bg-[#1f2326] border-t-4 border-t-[#ff4655] rounded-b-xl shadow-lg p-4 min-w-0">
    <p className="text-slate-400 text-xs sm:text-sm font-medium uppercase tracking-wider">{titulo}</p>
    <p className="text-2xl sm:text-3xl font-bold text-white mt-1">{valor}</p>
    <div className="mt-1 min-h-5">{variacao}</div>
  </div>
);

function Historico({ partidas }) {
  const temRr = partidas.some((p) => p.rr !== null);
  return (
    <Painel titulo="Histórico de partidas" icone={User} semMargem>
      <Tabela
        linhas={partidas}
        chave={(p) => p.match_id}
        colunas={[
          { titulo: 'Data', alinhar: 'left', extra: true, valor: (p) => {
            const [data, hora] = dataHora(p.date);
            return <Link to={`/partida/${p.match_id}`} className="hover:text-white whitespace-nowrap">{data} <span className="text-slate-500">{hora}</span></Link>;
          } },
          { titulo: 'Partida', alinhar: 'left', valor: (p) => (
            <Link to={`/partida/${p.match_id}`} className="inline-flex items-center gap-2 text-white font-medium hover:text-[#ff4655]">
              <Agente nome={p.agent} tamanho="w-7 h-7 md:hidden" rotulo={false} />
              <span>
                <Mapa nome={p.map} />
                <span className="block text-xs text-slate-500 md:hidden">{dataHora(p.date)[0].slice(0, 5)} às {dataHora(p.date)[1]}</span>
              </span>
            </Link>
          ) },
          { titulo: 'Agente', alinhar: 'left', extra: true, valor: (p) => <SeloAgente nome={p.agent} classe={p.class} /> },
          { titulo: 'Resultado', valor: (p) => (
            <span className={`font-bold ${corResultado(p.result)}`}>
              {p.result || '–'}
              {temRr && p.rr !== null && <span className="block text-xs font-semibold">{comSinal(p.rr)} RR</span>}
            </span>
          ) },
          { titulo: 'K/D/A', valor: (p) => (
            <span className="whitespace-nowrap text-white font-semibold">
              {p.kills}/{p.deaths}{p.assists !== null && `/${p.assists}`}
            </span>
          ) },
          { titulo: 'K/D', extra: true, valor: (p) => (
            <span className={`font-bold ${p.kills >= p.deaths ? 'text-emerald-400' : 'text-red-400'}`}>{numero(p.deaths ? p.kills / p.deaths : p.kills, 2)}</span>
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
      icone={ChartLine}
      acao={pontos.length > 1 && <Alternar valor={visao} aoMudar={setVisao} opcoes={[['elo', 'Elo'], ['saldo', 'RR por semana']]} />}
    >
      <Resposta de={resposta}>
        {({ semanas }) => (pontos.length > 1 ? (
          <Suspense fallback={<Espaco />}>
            {visao === 'elo' ? <EvolucaoElo pontos={pontos} /> : <SaldoSemanal semanas={semanas} />}
          </Suspense>
        ) : (
          <p className="text-center text-slate-400">O gráfico aparece depois das próximas partidas ranqueadas.</p>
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
      icone={IconeMapa}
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
                <span className="text-white font-medium">{visao === 'mapas' ? <Mapa nome={l.nome} /> : <Agente nome={l.nome} />}</span>
              ) },
              { titulo: 'Partidas', valor: (l) => l.partidas },
              { titulo: 'Win rate', valor: (l) => `${numero(l.win_rate, 1)}%` },
              { titulo: 'K/D', valor: (l) => numero(l.kd, 2) },
              { titulo: 'HS', extra: true, valor: (l) => `${numero(l.hs_medio, 1)}%` },
              { titulo: 'ACS', extra: true, valor: (l) => numero(l.acs) }
            ]}
          />
        ) : <p className="p-6 text-center text-slate-400">Nenhuma partida neste período.</p>)}
      </Resposta>
    </Painel>
  );
}
