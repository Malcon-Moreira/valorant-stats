import { useSearchParams } from 'react-router-dom';
import { Crosshair, Crown, Skull, Target, ThumbsDown, Trophy, Users } from 'lucide-react';
import { Classe } from '../components/Visuais';
import { Alternar, Jogador, Painel, Resposta, Selecao, Tabela, Titulo, Vazio, Variacao } from '../components/Interface';
import { CLASSES, numero, textoMes, textoSemana } from '../formato';
import { useDados } from '../hooks/useDados';

const DESTAQUES = [
  ['mvp', () => 'MVP', Crown, 'border-t-yellow-400', 'text-yellow-400', (j) => `Rating ${numero(j.rating, 1)} · K/D ${numero(j.kd, 2)}`],
  ['worst', (mes) => (mes ? 'Fudido do Mês' : 'Fudido da Semana'), ThumbsDown, 'border-t-red-500', 'text-red-400', (j) => `Rating ${numero(j.rating, 1)} · K/D ${numero(j.kd, 2)}`],
  ['top_kills', () => 'Média de Kills', Crosshair, 'border-t-[#ff4655]', 'text-[#ff4655]', (j) => `${numero(j.media_kills, 1)} kills por partida`],
  ['top_hs', () => 'Headshot %', Target, 'border-t-emerald-400', 'text-emerald-400', (j) => `${numero(j.hs_medio, 1)}% de headshot`],
  ['most_deaths', () => 'Mais Mortes', Skull, 'border-t-slate-400', 'text-slate-300', (j) => `${j.total_deaths} mortes`],
  ['most_wins', () => 'Mais Vitórias', Trophy, 'border-t-amber-400', 'text-amber-400', (j) => `${j.vitorias} ${j.vitorias === 1 ? 'vitória' : 'vitórias'}`]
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
        icone={Users}
        descricao="Toque em um jogador para ver o perfil."
        acao={<Alternar valor={mes ? 'mes' : 'semana'} aoMudar={(v) => mudar(v === 'mes', '')} opcoes={[['semana', 'Semanal'], ['mes', 'Mensal']]} />}
      >
        Placar de Líderes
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

function Placar({ d, doMes }) {
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
        {DESTAQUES.map(([chave, nome, Icone, borda, cor, detalhe]) => {
          const j = d.highlights[chave];
          return (
            <div key={chave} className={`bg-[#1f2326] border-t-4 ${borda} rounded-b-xl p-4 sm:p-6 shadow-lg min-w-0`}>
              <div className={`flex justify-between items-start gap-2 ${cor}`}>
                <p className="text-xs font-bold uppercase tracking-wider">{nome(doMes)}</p>
                <Icone className="w-5 h-5 sm:w-7 sm:h-7 shrink-0" />
              </div>
              <Jogador id={j.id_player} nick={j.nick} className="block text-lg sm:text-2xl font-bold text-white mt-1 break-words" />
              <p className="text-slate-400 text-sm mt-1">{detalhe(j)}</p>
            </div>
          );
        })}
      </div>

      {Object.keys(d.best_by_class).length > 0 && (
        <Painel titulo="Melhores por classe">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {CLASSES.filter((c) => d.best_by_class[c]).map((c) => [c, d.best_by_class[c]]).map(([classe, j]) => (
              <div key={classe} className="bg-[#161a1d] border border-slate-800 rounded-lg p-4 min-w-0">
                <p className="text-xs font-bold text-slate-300 uppercase"><Classe nome={classe} /></p>
                <Jogador id={j.id_player} nick={j.nick} tag={j.player_tag} className="block text-lg font-bold text-white mt-2 break-words" />
                <p className="text-xs text-slate-400 mt-1">Rating {numero(j.rating, 1)} · K/D {numero(j.kd, 2)}</p>
              </div>
            ))}
          </div>
        </Painel>
      )}

      <Painel titulo="Ranking geral" semMargem>
        <Tabela
          linhas={d.ranking}
          chave={(j) => j.id_player}
          colunas={[
            { titulo: '#', alinhar: 'left', valor: (j, i) => (
              <span className="font-bold whitespace-nowrap">
                {i + 1}{' '}
                {j.posicao_anterior && j.posicao_anterior !== i + 1 && <Variacao valor={j.posicao_anterior - i - 1} />}
              </span>
            ) },
            { titulo: 'Jogador', alinhar: 'left', valor: (j) => <Jogador id={j.id_player} nick={j.nick} tag={j.player_tag} className="font-bold text-white" /> },
            { titulo: 'Rating', valor: (j) => <span className="font-bold text-[#ff4655]">{numero(j.rating, 1)}</span> },
            { titulo: 'K/D', valor: (j) => <span className="font-bold text-white">{numero(j.kd, 2)}</span> },
            { titulo: 'Win rate', extra: true, valor: (j) => `${numero(j.win_rate, 1)}%` },
            { titulo: 'Partidas', extra: true, valor: (j) => j.partidas },
            { titulo: 'Vitórias', extra: true, valor: (j) => j.vitorias },
            { titulo: 'HS', extra: true, valor: (j) => `${numero(j.hs_medio, 1)}%` },
            { titulo: 'ACS', extra: true, valor: (j) => numero(j.acs) },
            { titulo: 'ADR', extra: true, valor: (j) => numero(j.adr) }
          ]}
        />
        <p className="px-4 py-3 text-xs text-slate-400 border-t border-slate-800">
          A seta mostra as posições ganhas ou perdidas em relação {doMes ? 'ao mês anterior' : 'à semana anterior'}.
        </p>
      </Painel>
    </>
  );
}
