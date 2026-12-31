import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api } from '../api';
import { Recado } from '../components/Formulario';
import { Nota, Painel, Pessoa, Resposta, Tabela, Titulo, Vazio } from '../components/Interface';
import { dataHora } from '../formato';
import { useDados } from '../hooks/useDados';

const CORES = {
  principal: 'bg-marca-forte border-marca-forte hover:bg-[#bd2735] text-white',
  neutro: 'border-linha text-texto hover:border-apagado',
  perigo: 'border-perda bg-perda/10 text-perda hover:bg-perda/20'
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
      className={`border px-3.5 py-2 rounded-[0.625rem] text-sm font-medium transition-colors disabled:opacity-50 ${CORES[armado ? 'perigo' : cor]}`}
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
      <Titulo descricao="Quem pode entrar no ValoStats.">Admin</Titulo>
      <Recado tipo={recado?.tipo}>{recado?.texto}</Recado>
      <Resposta de={resposta}>
        {(contas) => {
          const pedidos = contas.filter((c) => c.situacao === 'pendente');
          const liberadas = contas.filter((c) => c.situacao !== 'pendente');
          return (
            <>
              {pedidos.length ? (
                <Painel titulo={`Pedidos de acesso (${pedidos.length})`} semMargem>
                  <ul className="divide-y divide-linha/60">
                    {pedidos.map((c) => (
                      <li key={c.id_player} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold break-words">{c.nick}<span className="text-suave font-normal">#{c.tag}</span></p>
                          <p className="text-sm text-suave break-all">{c.email}</p>
                          <p className="text-sm text-suave mt-1">Pedido em {dataHora(c.pedido_em).join(' às ')}</p>
                          {!c.conferida && <p className="text-sm text-ouro mt-1">O nick não foi conferido no Valorant.</p>}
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
                        <Pessoa id={c.id_player} nick={c.nick} tag={c.tag} />
                        {c.situacao === 'bloqueada' && <span className="block text-sm text-perda mt-1">Sem acesso</span>}
                      </>
                    ) },
                    { titulo: 'E-mail', alinhar: 'left', extra: true, valor: (c) => c.email },
                    { titulo: 'Acesso', alinhar: 'right', valor: (c) => {
                      if (c.admin) return <span className="text-suave">Admin</span>;
                      return c.situacao === 'bloqueada'
                        ? botao(c, 'liberar', 'Devolver acesso')
                        : botao(c, 'bloquear', 'Remover acesso', { confirmar: 'Confirmar?' });
                    } }
                  ]}
                />
                <Nota>
                  Quem fica sem acesso não entra mais no site, mas continua no ranking e no histórico do grupo.
                </Nota>
              </Painel>
            </>
          );
        }}
      </Resposta>
    </>
  );
}
