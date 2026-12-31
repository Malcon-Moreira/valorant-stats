import { API_URL } from './config';

// O Render leva cerca de um minuto para acordar
const TEMPO_LIMITE_MS = 90_000;

export class ErroApi extends Error {
  constructor(mensagem, status) {
    super(mensagem);
    this.status = status;
  }
}

/** Últimas respostas, para voltar a uma tela sem esperar de novo. */
export const memoria = new Map();

export const sessao = {
  token() {
    const token = localStorage.getItem('token');
    return token && token !== 'undefined' && token !== 'null' ? token : null;
  },
  entrar(token) {
    memoria.clear();
    localStorage.setItem('token', token);
  },
  sair(aviso = '') {
    memoria.clear();
    localStorage.removeItem('token');
    if (aviso) sessionStorage.setItem('aviso', aviso);
    window.location.hash = '#/';
  },
  /** Aviso deixado por sair(), mostrado na tela de login. */
  aviso: () => sessionStorage.getItem('aviso') || '',
  limparAviso: () => sessionStorage.removeItem('aviso')
};

export async function api(caminho, { corpo, metodo = corpo ? 'POST' : 'GET' } = {}) {
  const token = sessao.token();
  let resposta;
  try {
    resposta = await fetch(`${API_URL}${caminho}`, {
      method: metodo,
      headers: {
        ...(corpo && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` })
      },
      body: corpo && JSON.stringify(corpo),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS)
    });
  } catch {
    throw new ErroApi('Não foi possível falar com o servidor. Confira sua conexão e tente de novo.', 0);
  }

  const dados = await resposta.json().catch(() => null);
  if (resposta.ok && dados) return dados;

  // 422 é a resposta para um token que o servidor não reconhece mais
  if (token && (resposta.status === 401 || resposta.status === 422)) {
    sessao.sair('Sua sessão expirou. Entre de novo para continuar.');
    throw new ErroApi('Sessão expirada.', 401);
  }
  throw new ErroApi(
    dados?.msg || 'O serviço está fora do ar no momento. Tente de novo mais tarde.',
    resposta.status
  );
}
