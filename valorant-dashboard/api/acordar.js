// Chamado pelo agendador da Vercel (vercel.json) para ligar o backend, que dorme no Render.
// Depois de acordado, ele mesmo se mantém ligado até as 3h de Brasília (tarefas.py).
const HEALTH = `${process.env.VITE_API_URL || 'https://valorant-backend-76hl.onrender.com'}/health`;
const TENTATIVAS = 4;

export const config = { maxDuration: 120 };

export default async function acordar(req, res) {
  let motivo = '';
  for (let i = 1; i <= TENTATIVAS; i += 1) {
    try {
      const resposta = await fetch(HEALTH, { signal: AbortSignal.timeout(25_000) });
      if (resposta.ok) return res.status(200).json({ status: 'acordado', tentativa: i });
      motivo = `HTTP ${resposta.status}`;
    } catch (erro) {
      motivo = erro.name;
    }
    if (i < TENTATIVAS) await new Promise((seguir) => setTimeout(seguir, 3000));
  }
  console.error(`Backend não respondeu: ${motivo}`);
  return res.status(502).json({ status: 'sem resposta', motivo });
}
