import { useId, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';

const ENTRADA = 'w-full bg-fundo border border-linha text-texto rounded-[0.625rem] px-4 py-3 placeholder:text-apagado hover:border-apagado focus:outline-none focus:border-marca focus:ring-3 focus:ring-marca/20 transition';
const ROTULO = 'block text-sm font-medium text-texto mb-1.5';
const DICA = 'text-sm text-suave mt-1.5';

export function Campo({ rotulo, valor, aoMudar, dica, ...props }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={ROTULO}>{rotulo}</label>
      <input id={id} required value={valor} onChange={(e) => aoMudar(e.target.value)} className={ENTRADA} {...props} />
      {dica && <p className={DICA}>{dica}</p>}
    </div>
  );
}

export function CampoSenha({ rotulo, valor, aoMudar, nova = false }) {
  const id = useId();
  const [visivel, setVisivel] = useState(false);
  const Olho = visivel ? EyeOff : Eye;
  return (
    <div>
      <label htmlFor={id} className={ROTULO}>{rotulo}</label>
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
        <button type="button" onClick={() => setVisivel(!visivel)} aria-label={visivel ? 'Esconder senha' : 'Mostrar senha'} className="absolute right-0 inset-y-0 px-3.5 rounded-[0.625rem] text-suave hover:text-texto">
          <Olho className="h-5 w-5" />
        </button>
      </div>
      {nova && <p className={DICA}>Pelo menos 8 caracteres.</p>}
    </div>
  );
}

export function Recado({ tipo = 'erro', children }) {
  if (!children) return null;
  const cor = tipo === 'erro' ? 'bg-perda/10 text-perda' : 'bg-ganho/10 text-ganho';
  return <p role={tipo === 'erro' ? 'alert' : 'status'} className={`px-4 py-3 rounded-[0.625rem] text-sm font-medium ${cor}`}>{children}</p>;
}

export const Enviar = ({ enviando, children }) => (
  <button type="submit" disabled={enviando} className="botao w-full py-3">
    {enviando ? 'Aguarde...' : children}
  </button>
);
