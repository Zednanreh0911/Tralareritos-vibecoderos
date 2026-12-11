// Prueba de punta a punta del catálogo por QR (F6).
//
// Uso con el simulador (vite en modo simulado: VITE_USE_MOCKS=true npx vite --port 5174 --bypass-lock):
//   BASE=http://localhost:5174 node scripts/e2e-catalogo.mjs <carpeta-capturas>
// Con el backend real (⚠️ exige la base recién sembrada: npm run seed en backend/; cambia la tasa y vende):
//   MODE=api BASE=http://localhost:5175 API=http://localhost:4001/api node scripts/e2e-catalogo.mjs <carpeta>
import { randomUUID } from 'node:crypto';
import QRCode from 'qrcode';
import { fmtBs, parseRate, usdToBs } from '../src/utils/money.js';
import { openBrowser, sleep } from './lib/browser.mjs';

const OUT = process.argv[2] ?? 'e2e-capturas';
const BASE = process.env.BASE ?? 'http://localhost:5174';
const SLUG = 'arepas-la-gocha';
const URL_QR = `${BASE}/stand/${SLUG}`;
const MODE = process.env.MODE ?? 'mock';
const API = process.env.API ?? 'http://localhost:4001/api';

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
const loginApi = async (email) => (await call('POST', '/auth/login', { email, password: 'feria123' })).token;

const b = await openBrowser({ out: OUT, port: 9336 });
const { has, expect, step, shot } = b;

// Datos del simulador desde cero
if (MODE === 'mock') {
  await b.goto(BASE + '/login');
  await b.evaluate(`localStorage.removeItem('iw.mockdb.v2'); true`);
}
await b.login(BASE, 'arepas@feria.com');

// QR desde el inventario
await b.goto(BASE + '/inventory');
await step(`__click('QR del catálogo')`, 1000);
await expect('Modal del QR con el enlace del stand', has(URL_QR));
const expectedSvg = await QRCode.toString(URL_QR, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0b1a33', light: '#ffffff' } });
// El navegador reescribe el SVG al insertarlo: se comparan los trazos (los módulos del QR)
const expectedPaths = [...expectedSvg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
await expect('El QR codifica el enlace del catálogo',
  `JSON.stringify([...document.querySelectorAll('[role=img] svg path')].map(p => p.getAttribute('d'))) === ${JSON.stringify(JSON.stringify(expectedPaths))}`);
await expect('Avisa que localhost no sirve desde un teléfono', has('localhost'));
await shot('c01-qr');

// Catálogo público, sin sesión
await b.evaluate(`localStorage.removeItem('iw.token'); localStorage.removeItem('iw.user'); true`);
await b.goto(URL_QR);
await sleep(600);
const rate = '939.3233';
const quesoBs = fmtBs(usdToBs(350, parseRate(rate)));
await expect('Catálogo abre sin sesión con el nombre del stand', `${has('Arepas La Gocha')} && location.pathname === '/stand/${SLUG}'`);
await expect('Muestra la tasa BCV del día', has('939,3233'));
await expect(`Arepa de queso a $3.50 y ${quesoBs}`, `${has('Arepa de queso')} && ${has('$3.50')} && ${has(quesoBs)}`);
await expect('Pastelito de carne marcado "Queda 1"', has('Queda 1'));
await shot('c02-catalogo');

// La tasa cambia → los Bs del catálogo cambian (sin recargar la página)
const newRate = '1000.0000';
if (MODE === 'api') {
  await call('PUT', '/settings/rate', { rate_bs_per_usd: newRate }, await loginApi('organizador@feria.com'));
} else {
  await b.evaluate(`(() => { const db = JSON.parse(localStorage.getItem('iw.mockdb.v2'));
    db.rates.push({ rate_bs_per_usd: '${newRate}', created_at: new Date().toISOString(), updated_by: db.users[0].id });
    localStorage.setItem('iw.mockdb.v2', JSON.stringify(db)); return true; })()`);
}
await b.evaluate(`window.dispatchEvent(new Event('focus')); true`);
await sleep(1200);
const quesoBs2 = fmtBs(usdToBs(350, parseRate(newRate)));
await expect(`Con tasa 1000 la arepa pasa a ${quesoBs2}`, `${has(quesoBs2)} && ${has('1.000')}`);

// Venta agota un producto → el catálogo lo marca agotado
if (MODE === 'api') {
  const token = await loginApi('arepas@feria.com');
  const { products } = await call('GET', '/products', null, token);
  const p = products.find((x) => x.name === 'Pastelito de carne');
  await call('POST', '/sales', {
    client_sale_id: randomUUID(), rate_applied: newRate, sold_at: new Date().toISOString(),
    items: [{ product_id: p.id, quantity: p.stock, unit_price_usd_cents: p.price_usd_cents }],
    payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: p.price_usd_cents * p.stock }],
  }, token);
} else {
  await b.evaluate(`(() => { const db = JSON.parse(localStorage.getItem('iw.mockdb.v2'));
    db.products.find(p => p.name === 'Pastelito de carne').stock = 0;
    localStorage.setItem('iw.mockdb.v2', JSON.stringify(db)); return true; })()`);
}
await b.evaluate(`window.dispatchEvent(new Event('focus')); true`);
await sleep(1200);
await expect('Pastelito agotado aparece como "Agotado"', has('Agotado'));

// Móvil
await b.mobile();
await b.goto(URL_QR);
await expect('Móvil: catálogo visible', has('Arepa de queso'));
await shot('c03-catalogo-movil');

// Slug inexistente
await b.goto(BASE + '/stand/no-existe');
await expect('Slug inexistente: "Este stand no existe"', has('Este stand no existe'));

process.exit(b.close());
