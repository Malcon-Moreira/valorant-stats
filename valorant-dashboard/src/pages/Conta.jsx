import { useState } from 'react';
import { Settings } from 'lucide-react';
import { api } from '../api';
import { CampoSenha, Enviar, Recado } from '../components/Formulario';
import { Painel, Titulo } from '../components/Interface';

export default function Conta() {
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [recado, setRecado] = useState(null);

  const enviar = async (e) => {
    e.preventDefault();
    if (nova !== confirmacao) {
      setRecado({ texto: 'As senhas não coincidem.' });
      return;
    }
    setEnviando(true);
    try {
      const { msg } = await api('/api/conta/senha', { corpo: { atual, password: nova } });
      setRecado({ tipo: 'ok', texto: msg });
      setAtual('');
      setNova('');
      setConfirmacao('');
    } catch (erro) {
      setRecado({ texto: erro.message });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      <Titulo icone={Settings}>Minha conta</Titulo>
      <div className="max-w-md">
        <Painel titulo="Trocar senha">
          <form onSubmit={enviar} className="space-y-4">
            <Recado tipo={recado?.tipo}>{recado?.texto}</Recado>
            <CampoSenha rotulo="Senha atual" valor={atual} aoMudar={setAtual} />
            <CampoSenha rotulo="Nova senha" valor={nova} aoMudar={setNova} nova />
            <CampoSenha rotulo="Confirme a nova senha" valor={confirmacao} aoMudar={setConfirmacao} nova />
            <Enviar enviando={enviando}>Trocar senha</Enviar>
          </form>
        </Painel>
      </div>
    </>
  );
}
