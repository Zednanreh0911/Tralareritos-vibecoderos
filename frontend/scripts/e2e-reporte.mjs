// Prueba de punta a punta del reporte del día (/reports) con Chrome headless (Node 22+).
// Registra por la API dos ventas conocidas (una con vuelto en $, otra mixta Bs + Pago Móvil)
// y revisa que la pantalla muestre los totales, el cierre de caja por método y los más vendidos.
//
// Uso:
//   BASE=http://localhost:5173 API=http://localhost:4000/api node scripts/e2e-reporte.mjs <carpeta-capturas>
//
// ⚠️ Solo contra el backend real y con la base recién sembrada (`npm run seed` en backend/),
//    porque espera 0 ventas hoy. CREA VENTAS REALES: volver a sembrar al terminar.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { computeTotals, parseRate, usdToBs, fmtBs, fmtUsd } from '../src/utils/money.js';

const OUT = process.argv[2] ?? 'e2e-capturas';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const API = process.env.API ?? 'http://localhost:4000/api';
mkdirSync(OUT, { recursive: true });

// ---------- API: preparar ventas ----------
const call = async (method, path, body, token) => {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status} ${JSON.stringify(data)}`);
  return data;
};
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const { token } = await call('POST', '/auth/login', { email: 'arepas@feria.com', password: 'feria123' });
const { sales: before } = await call('GET', `/sales?date=${today}`, null, token);
if (before.length) throw new Error(`Se esperaban 0 ventas hoy y hay ${before.length}: ejecuta npm run seed en backend/`);

const { rate_bs_per_usd } = await call('GET', '/settings/rate');
const rateApplied = String(rate_bs_per_usd);
const rateE4 = parseRate(rateApplied);
const { products } = await call('GET', '/products', null, token);
const byName = (n) => products.find((p) => p.name === n);
const queso = byName('Arepa de queso');
const reina = byName('Arepa reina pepiada');

async function sell(items, payments) {
  const lines = items.map(([p, quantity]) => ({ product_id: p.id, quantity, unit_price_usd_cents: p.price_usd_cents }));
  const totals = computeTotals(lines, rateE4);
  const pays = payments(totals);
  await call('POST', '/sales', {
    client_sale_id: randomUUID(), rate_applied: rateApplied, sold_at: new Date().toISOString(),
    items: lines, payments: pays,
  }, token);
  return { ...totals, pays };
}

// Venta A: 2 arepas de queso, paga con $10, vuelto en $
const A = await sell([[queso, 2]], (t) => [
  { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 },
  { direction: 'CHANGE', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 - t.total_usd_cents },
]);
// Venta B: 1 reina + 1 queso, Bs 100 en efectivo y el resto por Pago Móvil
const B = await sell([[reina, 1], [queso, 1]], (t) => [
  { direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: 10000 },
  { direction: 'IN', method: 'PAGO_MOVIL', currency: 'BS', amount_cents: t.total_bs_cents - 10000, reference_code: '987654', bank_code: '0102' },
]);

const exp = {
  usd: fmtUsd(A.total_usd_cents + B.total_usd_cents),
  bs: fmtBs(A.total_bs_cents + B.total_bs_cents),
  divisas: fmtUsd(A.total_usd_cents),
  efectivo: fmtBs(10000),
  movil: fmtBs(B.total_bs_cents - 10000),
  vuelto: fmtUsd(1000 - A.total_usd_cents),
};
console.log('Esperado:', exp, '· tasa', rateApplied, '· Bs de A según tasa', fmtBs(usdToBs(A.total_usd_cents, rateE4)));

// ---------- Navegador ----------
const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9334',
  `--user-data-dir=${OUT}/profile`, '--window-size=1440,1100', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 40; i++) {
  try {
    const tabs = await (await fetch('http://127.0.0.1:9334/json')).json();
    const page = tabs.find((t) => t.type === 'page');
    if (page) { ws = new WebSocket(page.webSocketDebuggerUrl); break; }
  } catch { /* aún arrancando */ }
  await sleep(250);
}
await new Promise((r) => ws.addEventListener('open', r));

let id = 0;
const pending = new Map();
const logs = [];
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + JSON.stringify(msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text));
  if (msg.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(msg.params.type))
    logs.push(`${msg.params.type} ${msg.params.args.map((a) => a.value ?? a.description).join(' ')}`);
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const evaluate = async (expr) => {
  const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (res.result.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? 'eval error');
  return res.result.result.value;
};
const shot = async (name) => {
  const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(res.result.data, 'base64'));
  console.log('captura', name);
};
const goto = async (url) => { await send('Page.navigate', { url }); await sleep(1500); };
const H = `
  window.__type = (el, value) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__text = () => document.body.innerText.toLowerCase();
  window.__section = (id) => document.getElementById(id).closest('section').innerText;
`;
const step = async (expr) => { await evaluate(H + expr); await sleep(800); };
const results = [];
const expect = async (desc, expr) => {
  const ok = await evaluate(H + expr).catch(() => false);
  results.push(`${ok ? 'OK  ' : 'FALLA'} ${desc}`);
};
const has = (s) => `__text().includes(${JSON.stringify(s.toLowerCase())})`;
const inSection = (sec, s) => `__section(${JSON.stringify(sec)}).includes(${JSON.stringify(s)})`;

await send('Page.enable');
await send('Runtime.enable');

await goto(BASE + '/login');
await evaluate('localStorage.clear()');
await goto(BASE + '/login');
await step(`__type(document.querySelector('#email'), 'arepas@feria.com'); __type(document.querySelector('#password'), 'feria123')`);
await step(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Entrar').click()`);
await goto(BASE + '/reports');

await expect('Carga el reporte del día', `${has('Mi reporte del día')} && !${has('No se pudo cargar')}`);
await expect('2 ventas', `[...document.querySelectorAll('.card')].some(c => /^Ventas\\s+2$/.test(c.innerText.trim()))`);
await expect(`Total en dólares ${exp.usd}`, has(exp.usd));
await expect(`Total en bolívares ${exp.bs}`, has(exp.bs));
await expect(`Divisas netas ${exp.divisas} con vuelto −${exp.vuelto}`, `${inSection('cierre-caja', exp.divisas)} && ${inSection('cierre-caja', '−' + exp.vuelto)}`);
await expect(`Efectivo Bs ${exp.efectivo}`, inSection('cierre-caja', exp.efectivo));
await expect(`Pago Móvil ${exp.movil}`, inSection('cierre-caja', exp.movil));
await expect('Más vendido: Arepa de queso ×3', `__section('mas-vendidos').includes('Arepa de queso') && __section('mas-vendidos').includes('×3')`);
await expect('Lista con referencia de Pago Móvil', inSection('ventas-dia', '#987654'));
await expect('Sin ventas con conflicto', `!${has('con conflicto:')}`);
await shot('r01-reporte');

// Otro día: estado vacío
await step(`__type(document.querySelector('input[type=date]'), '2026-12-01')`);
await sleep(800);
await expect('Día sin ventas muestra estado vacío', has('No hubo ventas ese día'));
await expect('Totales en cero', has('$0.00'));
await shot('r02-otro-dia');

// Móvil
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await goto(BASE + '/reports');
await expect('Móvil: carga el reporte', has(exp.usd));
await shot('r03-movil');

console.log('\n' + results.join('\n'));
console.log('\nErrores de consola:', logs.length ? '\n' + logs.join('\n') : 'ninguno');
ws.close();
chrome.kill();
process.exit(results.some((r) => r.startsWith('FALLA')) ? 1 : 0);
