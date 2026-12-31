import { lazy } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { sessao } from './api';
import Layout from './components/Layout';
import { Assets, useValorantAssets } from './hooks/useValorantAssets';
import Auth from './pages/Auth';

// Cada tela é baixada só quando é aberta
const Perfil = lazy(() => import('./pages/Perfil'));
const Ranking = lazy(() => import('./pages/Ranking'));
const Duplas = lazy(() => import('./pages/Duplas'));
const Hall = lazy(() => import('./pages/Hall'));
const Comparar = lazy(() => import('./pages/Comparar'));
const Partida = lazy(() => import('./pages/Partida'));
const Conta = lazy(() => import('./pages/Conta'));
const Admin = lazy(() => import('./pages/Admin'));

function Protegido() {
  const assets = useValorantAssets();
  if (!sessao.token()) return <Navigate to="/" replace />;
  return <Assets value={assets}><Layout /></Assets>;
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Auth />} />
        <Route element={<Protegido />}>
          <Route path="/perfil" element={<Perfil />} />
          <Route path="/jogador/:id" element={<Perfil />} />
          <Route path="/ranking" element={<Ranking />} />
          <Route path="/duplas" element={<Duplas />} />
          <Route path="/hall" element={<Hall />} />
          <Route path="/comparar" element={<Comparar />} />
          <Route path="/partida/:id" element={<Partida />} />
          <Route path="/conta" element={<Conta />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<Navigate to="/perfil" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  );
}
