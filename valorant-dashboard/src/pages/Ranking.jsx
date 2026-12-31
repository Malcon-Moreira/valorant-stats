import { useSearchParams } from 'react-router-dom';
import { Crosshair, Crown, Skull, Target, ThumbsDown, Trophy } from 'lucide-react';
import { Classe } from '../components/Visuais';
import { Alternar, Avatar, Jogador, Nota, Painel, Pessoa, Resposta, Selecao, Tabela, Titulo, Vazio, Variacao } from '../components/Interface';
import { CLASSES, numero, textoMes, textoSemana } from '../formato';
import { useDados } from '../hooks/useDados';

const OUTROS = [
  ['top_kills', 'Mais kills', Crosshair, (j) => `${numero(j.media_kills, 1)} por partida`],
  ['top_hs', 'Melhor mira', Target, (j) => `${numero(j.hs_medio, 1)}% de headshot`],
  ['most_wins', 'Mais vitórias', Trophy, (j) => `${j.vitorias} ${j.vitorias === 1 ? 'vitória' : 'vitórias'}`],
  ['most_deaths', 'Mais mortes', Skull, (j) => `${j.total_deaths} mortes`]
];

export default function Ranking() {
  const [params, setParams] = useSearchParams();
  const mes = params.get('periodo') === 'mes';
  const data = params.get('data') || '';
  const resposta = useDados(`/api/leaderboard?period=${mes ? 'month' : 'week'}${data ? `&${mes ? 'month' : 'week'}=${data}` : ''}`);
  const texto = mes ? textoMes : textoSemana;

  const mudar = (novoMes, novaData) =>
    setParams({ ...(novoMes && { periodo: 'mes' }), ...(novaData && { data: novaData }) }, { replace: true });

  return (
    <>
      <Titulo
        descricao="Quem está jogando melhor no grupo. Toque em um nome para ver o perfil."
        acao={<Alternar valor={mes ? 'mes' : 'semana'} aoMudar={(v) => mudar(v === 'mes', '')} opcoes={[['semana', 'Semanal'], ['mes', 'Mensal']]} />}
      >
        Ranking
      </Titulo>
      <Resposta de={resposta}>
        {(d) => {
          const doMes = d.period === 'month';
          // Ao alternar entre semana e mês, a resposta anterior ainda é do outro tipo
          const atual = mes ? d.current_month : d.current_week;
          const passados = doMes === mes ? d.available_periods.filter((p) => p !== atual) : [];
          return (
            <>
              <Selecao
                rotulo={mes ? 'Mês' : 'Semana'}
                valor={passados.includes(data) ? data : ''}
                aoMudar={(v) => mudar(mes, v)}
                opcoes={[
                  ['', `${mes ? 'Mês atual' : 'Semana atual'} (${texto(atual)})`],
                  ...passados.map((p) => [p, mes ? texto(p) : `Semana de ${texto(p)}`])
                ]}
              />
              {d.highlights ? <Placar d={d} doMes={doMes} /> : <Vazio>Nenhuma partida registrada neste período ainda.</Vazio>}
            </>
          );
        }}
      </Resposta>
    </>
  );
}

/** MVP e último colocado: nome grande e os números que explicam a posição. */
function Ponta({ jogador: j, nome, icone: Icone, cor, fundo }) {
  return (
    <section className={`painel p-5 sm:p-6 flex flex-col justify-between gap-6 min-w-0 ${fundo}`}>
      <div className="flex items-center gap-4 min-w-0">
        <Avatar id={j.id_player} nick={j.nick} className="w-14 h-14 text-xl" />
        <div className="min-w-0">
          <h2 className={`flex items-center gap-1.5 font-semibold ${cor}`}><Icone className="w-4 h-4" aria-hidden="true" />{nome}</h2>
          <Jogador id={j.id_player} nick={j.nick} className="block text-2xl font-bold tracking-tight break-words" />
        </div>
      </div>
      <dl className="flex gap-8">
        {[['Rating', numero(j.rating, 1)], ['K/D', numero(j.kd, 2)], ['Win rate', `${numero(j.win_rate)}%`]].map(([titulo, valor]) => (
          <div key={titulo} className="flex flex-col-reverse">
            <dt className="text-sm text-suave mt-1">{titulo}</dt>
            <dd className="placar text-3xl sm:text-4xl">{valor}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Placar({ d, doMes }) {
  const { mvp, worst } = d.highlights;
  return (
    <>
      <div className="grid md:grid-cols-2 gap-4 sm:gap-6">
        <Ponta jogador={mvp} nome={doMes ? 'MVP do mês' : 'MVP da semana'} icone={Crown} cor="text-ouro" fundo="bg-linear-to-br from-ouro/15 to-55% border-ouro/40" />
        <Ponta jogador={worst} nome={doMes ? 'Fudido do mês' : 'Fudido da semana'} icone={ThumbsDown} cor="text-perda" fundo="" />
      </div>

      <section aria-label="Destaques" className="painel grid sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 divide-linha">
        {OUTROS.map(([chave, nome, Icone, detalhe]) => {
          const j = d.highlights[chave];
          return (
            <div key={chave} className="flex items-center gap-4 px-5 py-4 sm:py-5 min-w-0">
              <Icone className="w-6 h-6 text-marca shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <div className="min-w-0">
                <h2 className="text-sm text-suave">{nome}</h2>
                <Jogador id={j.id_player} nick={j.nick} className="block font-semibold break-words" />
                <p className="text-sm text-suave">{detalhe(j)}</p>
              </div>
            </div>
          );
        })}
      </section>

      <Painel titulo="Ranking geral" semMargem>
        <Tabela
          linhas={d.ranking}
          chave={(j) => j.id_player}
          colunas={[
            { titulo: '#', alinhar: 'left', valor: (j, i) => (
              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                <span className={`placar text-2xl ${i ? '' : 'text-ouro'}`}>{i + 1}</span>
                {j.posicao_anterior && j.posicao_anterior !== i + 1 && <Variacao valor={j.posicao_anterior - i - 1} />}
              </span>
            ) },
            { titulo: 'Jogador', alinhar: 'left', valor: (j) => <Pessoa id={j.id_player} nick={j.nick} tag={j.player_tag} /> },
            { titulo: 'Rating', valor: (j) => <span className="placar text-2xl">{numero(j.rating, 1)}</span> },
            { titulo: 'K/D', valor: (j) => <span className="font-semibold">{numero(j.kd, 2)}</span> },
            { titulo: 'Win rate', extra: true, valor: (j) => `${numero(j.win_rate, 1)}%` },
            { titulo: 'Partidas', extra: true, valor: (j) => j.partidas },
            { titulo: 'Vitórias', extra: true, valor: (j) => j.vitorias },
            { titulo: 'HS', extra: true, valor: (j) => `${numero(j.hs_medio, 1)}%` },
            { titulo: 'ACS', extra: true, valor: (j) => numero(j.acs) },
            { titulo: 'ADR', extra: true, valor: (j) => numero(j.adr) }
          ]}
        />
        <Nota>A seta mostra as posições ganhas ou perdidas em relação {doMes ? 'ao mês anterior' : 'à semana anterior'}.</Nota>
      </Painel>

      {Object.keys(d.best_by_class).length > 0 && (
        <Painel titulo="Melhores por classe">
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {CLASSES.filter((c) => d.best_by_class[c]).map((c) => [c, d.best_by_class[c]]).map(([classe, j]) => (
              <div key={classe} className="min-w-0">
                <h3 className="text-sm text-suave mb-3"><Classe nome={classe} /></h3>
                <Pessoa id={j.id_player} nick={j.nick} />
                <p className="text-sm text-suave mt-2">Rating {numero(j.rating, 1)} · K/D {numero(j.kd, 2)}</p>
              </div>
            ))}
          </div>
        </Painel>
      )}
    </>
  );
}
