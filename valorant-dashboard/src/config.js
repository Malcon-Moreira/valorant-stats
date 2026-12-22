// VITE_API_URL permite apontar o site para outro backend, por exemplo em testes locais.
export const API_URL = (
  import.meta.env.VITE_API_URL || 'https://valorant-backend-76hl.onrender.com'
).replace(/\/+$/, '');
