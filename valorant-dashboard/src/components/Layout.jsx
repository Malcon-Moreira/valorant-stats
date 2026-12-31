import { Suspense, useEffect } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { Handshake, LogOut, Medal, Scale, Settings, Swords, User, Users } from 'lucide-react';
import { sessao } from '../api';
import { Versao } from '../hooks/useDados';
import { useSincronizacao } from '../hooks/useSincronizacao';
import { Carregando } from './Interface';
import Protecao from './Protecao';

const PAGINAS = [
  ['/perfil', 'Meu Perfil', 'Perfil', User],
  ['/ranking', 'Ranking', 'Ranking', Users],
  ['/duplas', 'Duplas', 'Duplas', Handshake],
  ['/hall', 'Hall da Fama', 'Hall', Medal],
  ['/comparar', 'Comparar', 'Comparar', Scale]
];

export default function Layout() {
  const { sincronizando, versao } = useSincronizacao();
  const { pathname } = useLocation();

  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return (
    <div className="min-h-screen bg-[#0f1923] text-slate-200 font-sans selection:bg-[#ff4655] selection:text-white pb-20 lg:pb-0">
      <header className="bg-[#1f2326] border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <NavLink to="/perfil" className="flex items-center gap-3 font-bold text-xl tracking-wider text-white uppercase">
            <span className="bg-[#ff4655] p-2 rounded-lg"><Swords className="w-6 h-6" /></span>
            <span>Valo<span className="text-[#ff4655]">Stats</span></span>
          </NavLink>

          {/* No computador, menu no topo */}
          <nav aria-label="Principal" className="hidden lg:flex items-center gap-1">
            {PAGINAS.map(([rota, nome]) => (
              <NavLink key={rota} to={rota} className={({ isActive }) =>
                `px-4 py-2 rounded-md font-semibold transition-colors ${isActive ? 'bg-[#ff4655] text-white' : 'text-slate-400 hover:text-white'}`}>
                {nome}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-1">
            <NavLink to="/conta" aria-label="Minha conta" title="Minha conta" className={({ isActive }) =>
              `p-2.5 rounded-md ${isActive ? 'text-white bg-slate-700' : 'text-slate-400 hover:text-white'}`}>
              <Settings className="w-5 h-5" />
            </NavLink>
            <button type="button" onClick={() => sessao.sair()} aria-label="Sair" title="Sair" className="p-2.5 text-slate-400 hover:text-white">
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
        {sincronizando && <p role="status" className="text-sm text-slate-400 animate-pulse">Buscando partidas novas...</p>}
        <Versao value={versao}>
          <Protecao key={pathname}><Suspense fallback={<Carregando />}><Outlet /></Suspense></Protecao>
        </Versao>
      </main>

      {/* No celular, menu embaixo, ao alcance do polegar */}
      <nav aria-label="Principal" className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#1f2326] border-t border-slate-800 grid grid-cols-5 pb-[env(safe-area-inset-bottom)]">
        {PAGINAS.map(([rota, , curto, Icone]) => (
          <NavLink key={rota} to={rota} className={({ isActive }) =>
            `flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${isActive ? 'text-[#ff4655]' : 'text-slate-400'}`}>
            <Icone className="w-5 h-5" />
            {curto}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
