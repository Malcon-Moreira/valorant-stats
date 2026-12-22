// Defina VITE_API_URL no projeto da Vercel para trocar de backend sem mexer no código.
export const API_URL = (
  import.meta.env.VITE_API_URL || 'https://valorant-backend-76hl.onrender.com'
).replace(/\/+$/, '');
