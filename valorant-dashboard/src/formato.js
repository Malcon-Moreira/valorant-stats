const dois = (n) => String(n).padStart(2, '0');
const ler = (data) => new Date(`${data}T12:00:00`);
const diaMes = (d) => `${dois(d.getDate())}/${dois(d.getMonth() + 1)}`;

export const textoSemana = (inicio) => {
  if (!inicio) return '';
  const fim = ler(inicio);
  fim.setDate(fim.getDate() + 6);
  return `${diaMes(ler(inicio))} a ${diaMes(fim)}`;
};

export const textoMes = (inicio) => {
  if (!inicio) return '';
  const texto = ler(inicio).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  return texto[0].toUpperCase() + texto.slice(1);
};

/** "2026-12-28 21:05:00" vira ["28/12/2026", "21:05"]. */
export const dataHora = (texto) => {
  const [data = '', hora = ''] = (texto || '').split(' ');
  return [data.split('-').reverse().join('/'), hora.slice(0, 5)];
};

export const numero = (valor, casas = 0) =>
  valor === null || valor === undefined
    ? '–'
    : Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

export const comSinal = (valor, casas = 0) => `${valor > 0 ? '+' : ''}${numero(valor, casas)}`;

export const corResultado = (resultado) =>
  ({ 'Vitória': 'text-emerald-400', 'Derrota': 'text-red-400' })[resultado] || 'text-slate-400';

export const PERIODOS = [['mes', 'Últimos 30 dias'], ['trimestre', 'Últimos 90 dias'], ['tudo', 'Desde o início']];

export const CLASSES = ['Duelist', 'Initiator', 'Controller', 'Sentinel'];
