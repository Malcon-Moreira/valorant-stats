import { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../api';
import { Recado } from '../components/Formulario';
import { Jogador, Painel, Resposta, Tabela, Titulo, Vazio } from '../components/Interface';
import { dataHora } from '../formato';
import { useDados } from '../hooks/useDados';

const CORES = {
  principal: 'bg-[#ff4655] border-[#ff4655] hover:bg-[#e03e4b] text-white',
  neutro: 'border-slate-600 text-slate-300 hover:text-white hover:border-slate-400',
  perigo: 'border-red-500 bg-red-500/10 text-red-300 hover:bg-red-500/20'
};

/** Com `confirmar`, o primeiro clique só troca o texto do botão. */
function Acao({ children, confirmar, cor = 'neutro', ocupado, aoClicar }) {
  const [armado, setArmado] = useState(false);
  return (
    <button
      type="button"
      disabled={ocupado}
      onClick={() => (confirmar && !armado ? setArmado(true) : aoClicar())}
      onBlur={() => setArmado(false)}
      className={`border px-3 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 ${CORES[armado ? 'perigo' : cor]}`}
    >
      {armado ? confirmar : children}
    </button>
  );
}

export default function Admin() {
  const resposta = useDados('/api/admin/contas');
  const { recarregarConta } = useOutletContext();
  const [ocupado, setOcupado] = useState(null);
  const [recado, setRecado] = useState(null);

  const mudar = async (conta, acao) => {
    setOcupado(conta.id_player);
    setRecado(null);
    try {
      const { msg } = await api(`/api/admin/contas/${conta.id_player}`, { corpo: { acao } });
      setRecado({ tipo: 'ok', texto: msg });
    } catch (erro) {
      setRecado({ texto: erro.message });
    } finally {
      setOcupado(null);
      resposta.tentarDeNovo();
      recarregarConta();
    }
  };
  const botao = (conta, acao, texto, extras) => (
    <Acao key={acao} ocupado={ocupado === conta.id_player} aoClicar={() => mudar(conta, acao)} {...extras}>{texto}</Acao>
  );

  return (
    <>
      <Titulo icone={ShieldCheck} descricao="Quem pode entrar no ValoStats.">Admin</Titulo>
      <Recado tipo={recado?.tipo}>{recado?.texto}</Recado>
      <Resposta de={resposta}>
        {(contas) => {
          const pedidos = contas.filter((c) => c.situacao === 'pendente');
          const liberadas = contas.filter((c) => c.situacao !== 'pendente');
          return (
            <>
              {pedidos.length ? (
                <Painel titulo={`Pedidos de acesso (${pedidos.length})`} semMargem>
                  <ul className="divide-y divide-slate-800">
                    {pedidos.map((c) => (
                      <li key={c.id_player} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-bold text-white break-words">{c.nick}<span className="text-slate-500 font-normal">#{c.tag}</span></p>
                          <p className="text-sm text-slate-400 break-all">{c.email}</p>
                          <p className="text-xs text-slate-400 mt-1">Pedido em {dataHora(c.pedido_em).join(' às ')}</p>
                          {!c.conferida && <p className="text-xs text-amber-300 mt-1">O nick não foi conferido no Valorant.</p>}
                        </div>
                        <div className="flex gap-2">
                          {botao(c, 'recusar', 'Recusar', { confirmar: 'Apagar pedido?' })}
                          {botao(c, 'aprovar', 'Aprovar', { cor: 'principal' })}
                        </div>
                      </li>
                    ))}
                  </ul>
                </Painel>
              ) : <Vazio>Nenhum pedido de acesso esperando resposta.</Vazio>}

              <Painel titulo={`Contas (${liberadas.length})`} semMargem>
                <Tabela
                  linhas={liberadas}
                  chave={(c) => c.id_player}
                  colunas={[
                    { titulo: 'Jogador', alinhar: 'left', valor: (c) => (
                      <>
                        <Jogador id={c.id_player} nick={c.nick} tag={c.tag} className="font-bold text-white" />
                        {c.situacao === 'bloqueada' && <span className="block text-xs text-red-300">Sem acesso</span>}
                      </>
                    ) },
                    { titulo: 'E-mail', alinhar: 'left', extra: true, valor: (c) => c.email },
                    { titulo: 'Acesso', alinhar: 'right', valor: (c) => {
                      if (c.admin) return <span className="text-slate-400">Admin</span>;
                      return c.situacao === 'bloqueada'
                        ? botao(c, 'liberar', 'Devolver acesso')
                        : botao(c, 'bloquear', 'Remover acesso', { confirmar: 'Confirmar?' });
                    } }
                  ]}
                />
                <p className="px-4 py-3 text-xs text-slate-400 border-t border-slate-800">
                  Quem fica sem acesso não entra mais no site, mas continua no ranking e no histórico do grupo.
                </p>
              </Painel>
            </>
          );
        }}
      </Resposta>
    </>
  );
}
