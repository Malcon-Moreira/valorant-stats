import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const ENTRADA = 'w-full bg-[#0f1923] border border-slate-700 text-white rounded-lg px-4 py-2.5 focus:outline-none focus:border-[#ff4655] transition-colors';

export function Campo({ rotulo, valor, aoMudar, dica, ...props }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-slate-300 mb-1">{rotulo}</label>
      <input id={id} required value={valor} onChange={(e) => aoMudar(e.target.value)} className={ENTRADA} {...props} />
      {dica && <p className="text-xs text-slate-400 mt-1">{dica}</p>}
    </div>
  );
}

export function CampoSenha({ rotulo, valor, aoMudar, nova = false }) {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  const Olho = visivel ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className="block text-sm text-slate-300 mb-1">{rotulo}</label>
      <div className="relative">
        <input
          id={id}
          required
          type={visivel ? 'text' : 'password'}
          minLength={nova ? 8 : undefined}
          autoComplete={nova ? 'new-password' : 'current-password'}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
          className={`${ENTRADA} pr-12`}
        />
        <button type="button" onClick={() => setVisivel(!visivel)} aria-label={visivel ? 'Esconder senha' : 'Mostrar senha'} className="absolute right-0 inset-y-0 px-3 text-slate-500 hover:text-white">
          <Olho className="h-5 w-5" />
        </button>
      </div>
      {nova && <p className="text-xs text-slate-400 mt-1">Pelo menos 8 caracteres.</p>}
    </div>
  );
}

export function Recado({ tipo = 'erro', children }) {
  if (!children) return null;
  const cor = tipo === 'erro' ? 'bg-red-500/10 border-red-500/50 text-red-300' : 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300';
  return <p role={tipo === 'erro' ? 'alert' : 'status'} className={`border p-3 rounded-lg text-sm text-center font-medium ${cor}`}>{children}</p>;
}

export const Enviar = ({ enviando, children }) => (
  <button type="submit" disabled={enviando} className="w-full bg-[#ff4655] hover:bg-[#e03e4b] text-white font-bold py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed uppercase tracking-wider text-sm">
    {enviando ? 'Aguarde...' : children}
  </button>
);
