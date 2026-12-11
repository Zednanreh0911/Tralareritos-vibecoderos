import { parseRate } from './money.js';

// "52.5000" -> "52,50" (para mostrar; hasta 4 decimales si los tiene)
export function fmtRate(rate) {
  if (rate == null) return '—';
  const e4 = parseRate(rate);
  return (e4 / 10000).toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  });
}

export function fmtTime(iso) {
  return new Date(iso).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
}

// Fecha de hoy en zona Caracas, formato YYYY-MM-DD (ver contrato, sección 1)
export function todayCaracas() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}
