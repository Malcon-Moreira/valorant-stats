import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { comSinal } from '../formato';
import { useDemora } from '../hooks/useDemora';

export function Titulo({ icone: Icone, children, descricao, acao }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-wide uppercase flex items-center gap-3">
          {Icone && <Icone className="text-[#ff4655] shrink-0" />}
          {children}
        </h1>
        {descricao && <p className="text-slate-400 mt-1">{descricao}</p>}
      </div>
      {acao}
    </div>
  );
}

export function Painel({ titulo, icone: Icone, acao, children, semMargem = false }) {
  return (
    <section className="bg-[#1f2326] rounded-xl shadow-lg border border-slate-800 overflow-hidden min-w-0">
      {titulo && (
        <div className="px-4 sm:px-6 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg sm:text-xl font-bold text-white flex items-center gap-2">
            {Icone && <Icone className="w-5 h-5 text-[#ff4655] shrink-0" />}
            {titulo}
          </h2>
          {acao}
        </div>
      )}
      <div className={semMargem ? '' : 'p-4 sm:p-6'}>{children}</div>
    </section>
  );
}

export const Vazio = ({ children }) => (
  <p className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400">{children}</p>
);

export function Erro({ erro, tentarDeNovo }) {
  return (
    <div role="alert" className="bg-[#1f2326] rounded-xl p-8 border border-red-500/40 text-center space-y-4">
      <p className="text-slate-200">{erro.message}</p>
      <button type="button" onClick={tentarDeNovo} className="bg-[#ff4655] hover:bg-[#e03e4b] text-white font-semibold px-4 py-2 rounded-lg">
        Tentar de novo
      </button>
    </div>
  );
}

export function Carregando() {
  const demorou = useDemora(true);
  return (
    <p role="status" className="bg-[#1f2326] rounded-xl p-8 border border-slate-800 text-center text-slate-400 animate-pulse">
      {demorou ? 'Acordando o servidor. Isso pode levar um minuto...' : 'Carregando...'}
    </p>
  );
}

/** Mostra o erro, a espera ou o conteúdo de um useDados. */
export function Resposta({ de: { dados, erro, carregando, tentarDeNovo }, children }) {
  if (!dados) return erro ? <Erro {...{ erro, tentarDeNovo }} /> : <Carregando />;
  return (
    <div aria-busy={carregando} className={`space-y-6 sm:space-y-8 transition-opacity ${carregando ? 'opacity-50' : ''}`}>
      {erro && (
        <p role="alert" className="text-sm text-amber-300">
          Não deu para atualizar agora; estes são os últimos dados carregados.{' '}
          <button type="button" onClick={tentarDeNovo} className="underline font-semibold">Tentar de novo</button>
        </p>
      )}
      {children(dados)}
    </div>
  );
}

export function Selecao({ rotulo, valor, aoMudar, opcoes, className = '' }) {
  return (
    <select
      aria-label={rotulo}
      value={valor}
      onChange={(e) => aoMudar(e.target.value)}
      className={`bg-[#1f2326] border border-slate-700 rounded-lg px-3 py-2 text-sm font-semibold text-white cursor-pointer max-w-full ${className}`}
    >
      {opcoes.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
    </select>
  );
}

export function Alternar({ valor, aoMudar, opcoes }) {
  return (
    <div className="flex items-center bg-[#1f2326] p-1 rounded-lg border border-slate-800 w-fit">
      {opcoes.map(([v, texto]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === valor}
          onClick={() => aoMudar(v)}
          className={`px-4 py-2 rounded-md text-sm font-semibold transition-colors ${
            v === valor ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'
          }`}
        >
          {texto}
        </button>
      ))}
    </div>
  );
}

/** Diferença para o período anterior: seta, sinal e cor dizem a mesma coisa. */
export function Variacao({ valor, casas = 0, sufixo = '' }) {
  if (valor === null || valor === undefined || Number.isNaN(valor)) return null;
  const arredondado = Number(valor.toFixed(casas));
  if (!arredondado) return <span className="text-xs text-slate-400">igual</span>;
  const Seta = arredondado > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${arredondado > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
      <Seta className="w-3 h-3" aria-hidden="true" />
      {comSinal(arredondado, casas)}{sufixo}
    </span>
  );
}

export const Jogador = ({ id, nick, tag, className = '' }) => {
  const nome = <>{nick}{tag && <span className="text-slate-500 font-normal">#{tag}</span>}</>;
  if (!id) return <span className={className}>{nome}</span>;
  return <Link to={`/jogador/${id}`} className={`hover:text-[#ff4655] transition-colors ${className}`}>{nome}</Link>;
};

/**
 * Tabela com rolagem própria. Cada coluna: { titulo, valor(linha, i), alinhar, extra }.
 * As colunas `extra` somem no celular.
 */
export function Tabela({ colunas, linhas, chave }) {
  const classe = ({ alinhar = 'center', extra }) =>
    `px-3 sm:px-4 py-3 ${{ left: 'text-left', center: 'text-center', right: 'text-right' }[alinhar]} ${extra ? 'hidden md:table-cell' : ''}`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm tabular-nums">
        <thead>
          <tr className="bg-[#161a1d] text-slate-400 uppercase tracking-wider text-xs sm:text-sm">
            {colunas.map((c) => <th key={c.titulo} scope="col" className={`${classe(c)} font-medium`}>{c.titulo}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/50 text-slate-300">
          {linhas.map((l, i) => (
            <tr key={chave(l, i)} className="hover:bg-slate-800/30 transition-colors">
              {colunas.map((c) => <td key={c.titulo} className={classe(c)}>{c.valor(l, i)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
