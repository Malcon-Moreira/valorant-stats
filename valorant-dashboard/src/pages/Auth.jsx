import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, sessao } from '../api';
import { Campo, CampoSenha, Enviar, Recado } from '../components/Formulario';
import { useDemora } from '../hooks/useDemora';

const TELAS = {
  entrar: { titulo: 'Entre para ver suas estatísticas', botao: 'Entrar' },
  cadastrar: { titulo: 'Crie sua conta para acompanhar seu desempenho', botao: 'Criar conta' },
  esqueci: { titulo: 'Vamos enviar um código para o seu e-mail', botao: 'Enviar código' },
  redefinir: { titulo: 'Digite o código que chegou no e-mail', botao: 'Trocar senha' }
};

export default function Auth() {
  const navegar = useNavigate();
  const [tela, setTela] = useState('entrar');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');
  const [aviso, setAviso] = useState(() => ({ tipo: 'erro', texto: sessao.aviso() }));
  const [servidorPronto, setServidorPronto] = useState(false);
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmacao, setConfirmacao] = useState('');
  const [nick, setNick] = useState('');
  const [tag, setTag] = useState('');
  const [codigo, setCodigo] = useState('');

  // Acorda o Render enquanto a pessoa digita
  useEffect(() => {
    let ativo = true;
    sessao.limparAviso();
    const pronto = () => ativo && setServidorPronto(true);
    api('/health').then(pronto, pronto);
    return () => { ativo = false; };
  }, []);
  const acordando = useDemora(!servidorPronto, 3) && !servidorPronto;

  if (sessao.token()) return <Navigate to="/perfil" replace />;

  const irPara = (nova, texto = '') => {
    setTela(nova);
    setErro('');
    setAviso({ tipo: 'ok', texto });
    setSenha('');
    setConfirmacao('');
  };

  const acoes = {
    entrar: async () => {
      const { access_token: token } = await api('/login', { corpo: { email, password: senha } });
      sessao.entrar(token);
      navegar('/perfil', { replace: true });
    },
    cadastrar: async () => {
      await api('/register', { corpo: { nick, tag, email, password: senha } });
      irPara('entrar', 'Conta criada. Agora é só entrar.');
    },
    esqueci: async () => {
      const { msg } = await api('/senha/esqueci', { corpo: { email } });
      irPara('redefinir', msg);
    },
    redefinir: async () => {
      const { msg } = await api('/senha/redefinir', { corpo: { email, codigo, password: senha } });
      irPara('entrar', msg);
    }
  };

  const criaSenha = tela === 'cadastrar' || tela === 'redefinir';
  const enviar = async (e) => {
    e.preventDefault();
    if (criaSenha && senha !== confirmacao) {
      setErro('As senhas não coincidem.');
      return;
    }
    setErro('');
    setEnviando(true);
    try {
      await acoes[tela]();
    } catch (falha) {
      setErro(falha.message);
    } finally {
      setEnviando(false);
    }
  };

  const trocar = 'text-[#ff4655] font-semibold hover:underline';
  return (
    <main className="min-h-screen bg-[#0f1923] flex items-center justify-center p-4 font-sans selection:bg-[#ff4655] selection:text-white">
      <div className="bg-[#1f2326] max-w-md w-full rounded-2xl shadow-2xl border border-slate-800 overflow-hidden">
        <div className="bg-[#161a1d] p-6 text-center border-b border-slate-800">
          <h1 className="text-3xl font-bold text-white tracking-wide uppercase">Valo<span className="text-[#ff4655]">Stats</span></h1>
          <p className="text-slate-400 mt-2 text-sm">{TELAS[tela].titulo}</p>
        </div>

        <div className="p-6 sm:p-8 space-y-4">
          {erro ? <Recado>{erro}</Recado> : <Recado tipo={aviso.tipo}>{aviso.texto}</Recado>}
          {acordando && (
            <p role="status" className="text-sm text-slate-400 text-center animate-pulse">
              Acordando o servidor. Isso pode levar um minuto...
            </p>
          )}

          <form onSubmit={enviar} className="space-y-4">
            {tela === 'cadastrar' && (
              <div className="grid grid-cols-[2fr_1fr] gap-3">
                <Campo rotulo="Nick no Valorant" valor={nick} aoMudar={setNick} maxLength={16} autoComplete="off" />
                <Campo rotulo="Tag" valor={tag} aoMudar={setTag} maxLength={6} placeholder="BR1" autoComplete="off" />
              </div>
            )}
            <Campo rotulo="E-mail" type="email" valor={email} aoMudar={setEmail} autoComplete="email" />
            {tela === 'redefinir' && (
              <Campo rotulo="Código" valor={codigo} aoMudar={setCodigo} inputMode="numeric" maxLength={6} autoComplete="one-time-code" />
            )}
            {tela !== 'esqueci' && <CampoSenha key={tela} rotulo={tela === 'redefinir' ? 'Nova senha' : 'Senha'} valor={senha} aoMudar={setSenha} nova={criaSenha} />}
            {criaSenha && <CampoSenha rotulo="Confirme a senha" valor={confirmacao} aoMudar={setConfirmacao} nova />}
            <Enviar enviando={enviando}>{TELAS[tela].botao}</Enviar>
          </form>

          <div className="text-center text-slate-400 text-sm space-y-2 pt-2">
            {tela === 'entrar' ? (
              <>
                <p><button type="button" onClick={() => irPara('esqueci')} className={trocar}>Esqueci minha senha</button></p>
                <p>Ainda não tem uma conta? <button type="button" onClick={() => irPara('cadastrar')} className={trocar}>Cadastre-se</button></p>
              </>
            ) : (
              <button type="button" onClick={() => irPara('entrar')} className={trocar}>Voltar para o login</button>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
