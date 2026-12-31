import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { Swords } from 'lucide-react';
import { api, sessao } from '../api';
import { Campo, CampoSenha, Enviar, Recado } from '../components/Formulario';
import { Marca } from '../components/Marca';
import { useDemora } from '../hooks/useDemora';

const TELAS = {
  entrar: { titulo: 'Que bom ver você', descricao: 'Entre para ver suas estatísticas.', botao: 'Entrar' },
  cadastrar: { titulo: 'Peça sua conta', descricao: 'Use o mesmo nick e a mesma tag do jogo. O admin libera o acesso.', botao: 'Pedir acesso' },
  esqueci: { titulo: 'Recuperar senha', descricao: 'Vamos enviar um código para o seu e-mail.', botao: 'Enviar código' },
  redefinir: { titulo: 'Nova senha', descricao: 'Digite o código que chegou no e-mail.', botao: 'Trocar senha' }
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
      const { msg } = await api('/register', { corpo: { nick, tag, email, password: senha } });
      irPara('entrar', msg);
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

  const trocar = 'text-texto font-semibold underline underline-offset-4 decoration-marca decoration-2 hover:text-marca transition-colors';
  return (
    <main className="min-h-screen grid lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden lg:flex flex-col justify-between bg-painel border-r border-linha p-12 xl:p-16 relative overflow-hidden">
        <Swords aria-hidden="true" strokeWidth={0.6} className="absolute -right-32 -top-32 w-[34rem] h-[34rem] text-linha" />
        <Marca />
        <div className="relative max-w-lg">
          <p className="text-5xl xl:text-6xl font-bold tracking-tight leading-[1.05] text-balance">As partidas do grupo, em números.</p>
          <p className="text-suave text-lg mt-6">Ranking da semana, evolução do elo, melhores duplas e os recordes de cada um.</p>
        </div>
      </div>

      <div className="flex items-center justify-center px-5 py-10">
        <div className="w-full max-w-sm">
          <Marca className="lg:hidden mb-10" />
          <h1 className="text-3xl font-bold tracking-tight">{TELAS[tela].titulo}</h1>
          <p className="text-suave mt-2">{TELAS[tela].descricao}</p>

          <div className="mt-8 space-y-4">
            {erro ? <Recado>{erro}</Recado> : <Recado tipo={aviso.tipo}>{aviso.texto}</Recado>}
            {acordando && (
              <p role="status" className="text-sm text-suave animate-pulse">
                Acordando o servidor. Isso pode levar um minuto...
              </p>
            )}

            <form onSubmit={enviar} className="space-y-5">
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

            <div className="text-suave space-y-3 pt-4">
              {tela === 'entrar' ? (
                <>
                  <p>Ainda não tem uma conta? <button type="button" onClick={() => irPara('cadastrar')} className={trocar}>Cadastre-se</button></p>
                  <p><button type="button" onClick={() => irPara('esqueci')} className={trocar}>Esqueci minha senha</button></p>
                </>
              ) : (
                <button type="button" onClick={() => irPara('entrar')} className={trocar}>Voltar para o login</button>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
