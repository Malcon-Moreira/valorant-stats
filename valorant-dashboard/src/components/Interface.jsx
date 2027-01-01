import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { comSinal } from '../formato';
import { useDemora } from '../hooks/useDemora';

export function Titulo({ children, descricao, acao }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
      <div>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">{children}</h1>
        {descricao && <p className="text-suave mt-2 max-w-prose">{descricao}</p>}
      </div>
      {acao}
    </div>
  );
}

export function Painel({ titulo, acao, children, semMargem = false }) {
  return (
    <section className="painel overflow-hidden min-w-0">
      {titulo && (
        <div className={`px-4 sm:px-6 pt-5 flex flex-wrap items-center justify-between gap-3 ${semMargem ? 'pb-3' : ''}`}>
          <h2 className="text-lg font-semibold">{titulo}</h2>
          {acao}
        </div>
      )}
      <div className={semMargem ? '' : 'p-4 sm:p-6'}>{children}</div>
    </section>
  );
}

export const Vazio = ({ children }) => (
  <div className="painel px-6 py-12 text-center text-suave">{children}</div>
);

export function Erro({ erro, tentarDeNovo }) {
  return (
    <div role="alert" className="painel px-6 py-12 text-center space-y-5">
      <p>{erro.message}</p>
      <button type="button" onClick={tentarDeNovo} className="botao">Tentar de novo</button>
    </div>
  );
}

export function Carregando() {
  const demorou = useDemora(true);
  return (
    <div role="status" className="painel p-6 space-y-4">
      <p className="text-suave">{demorou ? 'Acordando o servidor. Isso pode levar um minuto...' : 'Carregando...'}</p>
      <div aria-hidden="true" className="space-y-3 animate-pulse">
        {['w-1/3', 'w-full', 'w-5/6', 'w-2/3'].map((largura) => <div key={largura} className={`h-4 rounded bg-alto ${largura}`} />)}
      </div>
    </div>
  );
}

/** Mostra o erro, a espera ou o conteúdo de um useDados. */
export function Resposta({ de: { dados, erro, carregando, tentarDeNovo }, children }) {
  if (!dados) return erro ? <Erro {...{ erro, tentarDeNovo }} /> : <Carregando />;
  return (
    <div aria-busy={carregando} className={`space-y-6 transition-opacity ${carregando ? 'opacity-50' : ''}`}>
      {erro && (
        <p role="alert" className="text-sm text-ouro">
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
      className={`selecao text-sm font-medium cursor-pointer max-w-full ${className}`}
    >
      {opcoes.map(([v, texto]) => <option key={v} value={v}>{texto}</option>)}
    </select>
  );
}

export function Alternar({ valor, aoMudar, opcoes }) {
  return (
    <div className="flex items-center bg-fundo p-1 rounded-[0.625rem] border border-linha w-fit">
      {opcoes.map(([v, texto]) => (
        <button
          key={v}
          type="button"
          aria-pressed={v === valor}
          onClick={() => aoMudar(v)}
          className={`px-3.5 py-1.5 rounded-md text-sm font-medium transition-colors ${
            v === valor ? 'bg-alto text-texto' : 'text-suave hover:text-texto'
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
  if (!arredondado) return <span className="text-sm text-suave">igual</span>;
  const Seta = arredondado > 0 ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-0.5 text-sm font-medium ${arredondado > 0 ? 'text-ganho' : 'text-perda'}`}>
      <Seta className="w-3.5 h-3.5" aria-hidden="true" />
      {comSinal(arredondado, casas)}{sufixo}
    </span>
  );
}

// Tons escuros o bastante para a inicial clara ser legível
const CORES = ['#8a3644', '#2f5f8a', '#2c6b5c', '#7a5a22', '#644a86', '#80492f', '#3f6273'];

/** Círculo com a inicial. A cor vem do id, então cada pessoa tem sempre a mesma. */
export function Avatar({ id, nick = '', className = 'w-9 h-9 text-sm' }) {
  const inicial = [...nick].find((letra) => /[\p{L}\p{N}]/u.test(letra)) || '?';
  return (
    <span aria-hidden="true" style={{ background: CORES[id % CORES.length] }} className={`inline-grid place-items-center shrink-0 rounded-full font-semibold text-texto uppercase ${className}`}>
      {inicial}
    </span>
  );
}

export const Jogador = ({ id, nick, tag, className = '' }) => {
  const nome = <>{nick}{tag && <span className="text-apagado font-normal">#{tag}</span>}</>;
  if (!id) return <span className={className}>{nome}</span>;
  return <Link to={`/jogador/${id}`} className={`hover:underline underline-offset-4 decoration-marca decoration-2 ${className}`}>{nome}</Link>;
};

/** Avatar e nome lado a lado, para listas. */
export const Pessoa = ({ id, nick, tag }) => (
  <span className="inline-flex items-center gap-2 sm:gap-3 min-w-0 align-middle">
    <Avatar id={id} nick={nick} className="w-8 h-8 sm:w-9 sm:h-9 text-sm" />
    <span className="min-w-0">
      <Jogador id={id} nick={nick} className="font-semibold text-texto break-words" />
      {/* No celular a tag tiraria espaço dos números */}
      {tag && <span className="hidden sm:inline text-apagado">#{tag}</span>}
    </span>
  </span>
);

/** Valor com uma barra embaixo; `parte` vai de 0 a 1. */
export const Medida = ({ children, parte, cor = 'bg-ganho', className = '' }) => (
  <span className={`inline-block align-middle w-16 sm:w-20 ${className}`}>
    <span className="block font-semibold text-texto">{children}</span>
    <span aria-hidden="true" className="block h-1 mt-1.5 rounded-full bg-alto overflow-hidden">
      <span className={`block h-full rounded-full ${cor}`} style={{ width: `${Math.min(1, Math.max(0, parte)) * 100}%` }} />
    </span>
  </span>
);

/**
 * Tabela com rolagem própria. Cada coluna: { titulo, valor(linha, i), alinhar, extra }.
 * As colunas `extra` somem no celular.
 */
export function Tabela({ colunas, linhas, chave }) {
  const classe = ({ alinhar = 'center', extra }) =>
    `px-2 sm:px-3 first:pl-4 last:pr-4 sm:first:pl-6 sm:last:pr-6 py-3 ${{ left: 'text-left', center: 'text-center', right: 'text-right' }[alinhar]} ${extra ? 'hidden md:table-cell' : ''}`;
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm sm:text-[0.9375rem] tabular-nums">
        <thead>
          <tr className="text-suave text-sm border-b border-linha">
            {colunas.map((c) => <th key={c.titulo} scope="col" className={`${classe(c)} font-medium`}>{c.titulo}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-linha/60">
          {linhas.map((l, i) => (
            <tr key={chave(l, i)} className="hover:bg-alto/50 transition-colors">
              {colunas.map((c) => <td key={c.titulo} className={classe(c)}>{c.valor(l, i)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Explicação no rodapé de uma tabela. */
export const Nota = ({ children }) => <p className="px-4 sm:px-6 py-4 text-sm text-suave border-t border-linha">{children}</p>;
