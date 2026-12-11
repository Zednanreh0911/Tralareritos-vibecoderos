// ===== utils/money.js — COPIA IDÉNTICA EN FRONTEND Y BACKEND =====

export const TOLERANCE_BS_CENTS = 100;

export const METHOD_CURRENCY = {
  EFECTIVO_BS: 'BS',
  PAGO_MOVIL: 'BS',
  DIVISA_USD: 'USD',
};

// Redondeo half-up para enteros no negativos: round(num / den)
function divRound(num, den) {
  return Math.floor((num * 2 + den) / (den * 2));
}

// "52.5" | "52.5000" -> 525000
export function parseRate(rate) {
  const s = String(rate).trim();
  if (!/^\d+(\.\d{1,4})?$/.test(s)) throw new Error(`Tasa inválida: ${rate}`);
  const [int, dec = ''] = s.split('.');
  return Number(int) * 10000 + Number(dec.padEnd(4, '0'));
}

// 525000 -> "52.5000"
export function formatRate(rateE4) {
  return `${Math.floor(rateE4 / 10000)}.${String(rateE4 % 10000).padStart(4, '0')}`;
}

export function usdToBs(usdCents, rateE4) {
  return divRound(usdCents * rateE4, 10000);
}

export function bsToUsd(bsCents, rateE4) {
  return divRound(bsCents * 10000, rateE4);
}

export function paymentToBs(payment, rateE4) {
  return payment.currency === 'USD'
    ? usdToBs(payment.amount_cents, rateE4)
    : payment.amount_cents;
}

export function computeTotals(items, rateE4) {
  const total_usd_cents = items.reduce(
    (acc, it) => acc + it.quantity * it.unit_price_usd_cents, 0);
  return { total_usd_cents, total_bs_cents: usdToBs(total_usd_cents, rateE4) };
}

// Devuelve el estado del cuadre. ok === true => se puede confirmar la venta.
export function checkPayments(totalBsCents, payments, rateE4) {
  let in_bs = 0;
  let change_bs = 0;
  for (const p of payments) {
    const bs = paymentToBs(p, rateE4);
    if (p.direction === 'IN') in_bs += bs;
    else change_bs += bs;
  }
  const net_bs = in_bs - change_bs;
  const diff_bs = net_bs - totalBsCents; // < 0 falta, > 0 sobra (vuelto pendiente)
  return {
    in_bs,
    change_bs,
    net_bs,
    diff_bs,
    ok: Math.abs(diff_bs) <= TOLERANCE_BS_CENTS,
  };
}

// Solo para mostrar en pantalla
export const fmtUsd = (c) => `$${(c / 100).toFixed(2)}`;
export const fmtBs = (c) =>
  `Bs ${(c / 100).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
