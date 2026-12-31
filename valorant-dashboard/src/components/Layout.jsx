import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Handshake, LogOut, Medal, Scale, Settings, ShieldCheck, Trophy, User } from 'lucide-react';
import { sessao } from '../api';
import { useDados, Versao } from '../hooks/useDados';
import { useSincronizacao } from '../hooks/useSincronizacao';
import { Carregando } from './Interface';
import { Marca } from './Marca';
import Protecao from './Protecao';

const PAGINAS = [
  ['/perfil', 'Meu perfil', 'Perfil', User],
  ['/ranking', 'Ranking', 'Ranking', Trophy],
  ['/duplas', 'Duplas', 'Duplas', Handshake],
  ['/hall', 'Hall da fama', 'Hall', Medal],
  ['/comparar', 'Comparar', 'Comparar', Scale]
];

export default function Layout() {
  const { sincronizando, versao } = useSincronizacao();
  const { pathname } = useLocation();
  // O servidor confere o admin em cada chamada; aqui só decide se o botão aparece
  const { dados: conta, tentarDeNovo: recarregarConta } = useDados('/api/conta');
  const pendentes = conta?.pendentes || 0;
  const nomeAdmin = pendentes ? `Admin: ${pendentes} ${pendentes === 1 ? 'pedido' : 'pedidos'} de acesso` : 'Admin';

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-screen pb-24 lg:pb-0">
      <header className="bg-fundo/90 backdrop-blur-md border-b border-linha sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center gap-8">
          <NavLink to="/perfil" className="flex rounded-lg"><Marca /></NavLink>

          {/* No computador, menu no topo */}
          <nav aria-label="Principal" className="hidden lg:flex items-center gap-6 self-stretch">
            {PAGINAS.map(([rota, nome]) => (
              <NavLink key={rota} to={rota} className={({ isActive }) =>
                `flex items-center border-b-2 pt-0.5 font-medium transition-colors ${isActive ? 'border-marca text-texto' : 'border-transparent text-suave hover:text-texto'}`}>
                {nome}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1 ml-auto -mr-2.5">
            {conta?.admin && (
              <NavLink to="/admin" aria-label={nomeAdmin} title={nomeAdmin} className={({ isActive }) =>
                `relative p-2.5 rounded-lg transition-colors ${isActive ? 'text-texto bg-alto' : 'text-suave hover:text-texto'}`}>
                <ShieldCheck className="w-5 h-5" />
                {pendentes > 0 && (
                  <span className="absolute top-0 right-0 min-w-5 h-5 px-1 rounded-full bg-marca-forte text-white text-xs font-semibold flex items-center justify-center">
                    {pendentes}
                  </span>
                )}
              </NavLink>
            )}
            <NavLink to="/conta" aria-label="Minha conta" title="Minha conta" className={({ isActive }) =>
              `p-2.5 rounded-lg transition-colors ${isActive ? 'text-texto bg-alto' : 'text-suave hover:text-texto'}`}>
              <Settings className="w-5 h-5" />
            </NavLink>
            <button type="button" onClick={() => sessao.sair()} aria-label="Sair" title="Sair" className="p-2.5 rounded-lg text-suave hover:text-texto transition-colors">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6 sm:space-y-8">
        {sincronizando && <p role="status" className="text-sm text-suave animate-pulse">Buscando partidas novas...</p>}
        <Versao value={versao}>
          <Protecao key={pathname}><Suspense fallback={<Carregando />}><Outlet context={{ recarregarConta }} /></Suspense></Protecao>
        </Versao>
      </main>

      {/* No celular, menu embaixo, ao alcance do polegar */}
      <nav aria-label="Principal" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-painel border-t border-linha grid grid-cols-5 px-1 pb-[env(safe-area-inset-bottom)]">
        {PAGINAS.map(([rota, , curto, Icone]) => (
          <NavLink key={rota} to={rota} className={({ isActive }) =>
            `flex flex-col items-center gap-1 pt-2 pb-2.5 text-xs font-medium ${isActive ? 'text-texto' : 'text-suave'}`}>
            {({ isActive }) => (
              <>
                <span className={`px-4 py-1 rounded-full transition-colors ${isActive ? 'bg-marca-forte text-white' : ''}`}><Icone className="w-5 h-5" /></span>
                {curto}
              </>
            )}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
