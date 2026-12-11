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

// Lo que escribe el usuario ("12", "12,5", "1.234,56", "12.50") -> centavos enteros, o null si no es válido.
// Sin floats: se separa la parte entera de los decimales como texto.
export function parseAmountInput(text) {
  let s = String(text ?? '').trim().replace(/\s/g, '');
  if (!s) return null;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // El último separador es el decimal; el otro es de miles
    const dec = lastComma > lastDot ? ',' : '.';
    const thousands = dec === ',' ? '.' : ',';
    s = s.split(thousands).join('').replace(dec, '.');
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  const [int, dec = ''] = s.split('.');
  return Number(int) * 100 + Number(dec.padEnd(2, '0'));
}

// 1250 -> "12,50" (para precargar un input)
export function centsToInput(cents) {
  return (cents / 100).toFixed(2).replace('.', ',');
}

// Fecha de hoy en zona Caracas, formato YYYY-MM-DD (ver contrato, sección 1)
export function todayCaracas() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
}
