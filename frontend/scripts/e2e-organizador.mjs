// Prueba de punta a punta del organizador (F2): resumen de la feria, tasa del día y stands.
//
// Uso:
//   BASE=http://localhost:5173 API=http://localhost:4000/api node scripts/e2e-organizador.mjs <carpeta-capturas>
//   Opcional MOCK_BASE=http://localhost:5174 (un `vite` con VITE_USE_MOCKS=true) para probar
//   también el aviso "Falta la tasa de hoy", que con el backend real depende de DolarApi.
//
// ⚠️ Con el backend real: exige 0 ventas hoy y CREA ventas, un stand y una tasa reales.
//    Correr `npm run seed` en backend/ antes y después.
import { randomUUID } from 'node:crypto';
import { computeTotals, parseRate, fmtBs, fmtUsd } from '../src/utils/money.js';
import { openBrowser, sleep } from './lib/browser.mjs';

const OUT = process.argv[2] ?? 'e2e-capturas';
const BASE = process.env.BASE ?? 'http://localhost:5173';
const API = process.env.API ?? 'http://localhost:4000/api';
const MOCK_BASE = process.env.MOCK_BASE;

// ---------- API: dos ventas en stands distintos ----------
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
const login = async (email) => (await call('POST', '/auth/login', { email, password: 'feria123' })).token;
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const orgToken = await login('organizador@feria.com');
const { sales: before } = await call('GET', `/sales?date=${today}`, null, orgToken);
if (before.length) throw new Error(`Se esperaban 0 ventas hoy y hay ${before.length}: ejecuta npm run seed en backend/`);

const rateApplied = String((await call('GET', '/settings/rate')).rate_bs_per_usd);
const rateE4 = parseRate(rateApplied);

async function sell(email, productName, quantity, payments) {
  const token = await login(email);
  const { products } = await call('GET', '/products', null, token);
  const p = products.find((x) => x.name === productName);
  const items = [{ product_id: p.id, quantity, unit_price_usd_cents: p.price_usd_cents }];
  const totals = computeTotals(items, rateE4);
  await call('POST', '/sales', {
    client_sale_id: randomUUID(), rate_applied: rateApplied, sold_at: new Date().toISOString(),
    items, payments: payments(totals),
  }, token);
  return totals;
}
const A = await sell('arepas@feria.com', 'Arepa de queso', 2, (t) => [
  { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 },
  { direction: 'CHANGE', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 - t.total_usd_cents },
]);
const C = await sell('artesania@feria.com', 'Llavero de madera', 1, (t) => [
  { direction: 'IN', method: 'PAGO_MOVIL', currency: 'BS', amount_cents: t.total_bs_cents, reference_code: '55512345', bank_code: '0105' },
]);
const exp = {
  usd: fmtUsd(A.total_usd_cents + C.total_usd_cents),
  bs: fmtBs(A.total_bs_cents + C.total_bs_cents),
  arepas: fmtUsd(A.total_usd_cents),
  artesania: fmtUsd(C.total_usd_cents),
  movil: fmtBs(C.total_bs_cents),
};
console.log('Esperado:', exp);

// ---------- Navegador ----------
const b = await openBrowser({ out: OUT });
const { has, expect, step, shot } = b;
const card = (name) => `[...document.querySelectorAll('li')].find(li => li.innerText.toLowerCase().includes(${JSON.stringify(name.toLowerCase())}))`;
const tableRow = (stand, text) =>
  `[...document.querySelectorAll('tbody tr')].some(r => r.innerText.includes(${JSON.stringify(stand)}) && r.innerText.includes(${JSON.stringify(text)}))`;

await b.login(BASE, 'organizador@feria.com');
await expect('Organizador entra a /organizer', `location.pathname === '/organizer'`);
await sleep(800);
await expect('Sin aviso de tasa (ya hay tasa de hoy)', `!${has('Falta la tasa de hoy')}`);
await expect(`Total de la feria ${exp.usd}`, has(exp.usd));
await expect(`Total en Bs ${exp.bs}`, has(exp.bs));
await expect(`Arepas La Gocha ${exp.arepas}`, tableRow('Arepas La Gocha', exp.arepas));
await expect(`Artesanía Andina ${exp.artesania} con Pago Móvil ${exp.movil}`, tableRow('Artesanía Andina', exp.movil));
await expect('Dinero de toda la feria por método', `document.getElementById('cierre-caja').closest('section').innerText.includes(${JSON.stringify(exp.movil)})`);
await shot('o01-resumen');

// Tasa
await b.goto(BASE + '/organizer/rate');
await sleep(800);
await expect('Ofrece tasa BCV de referencia (backend con internet)', has('Usar BCV'));
await expect('No ofrece la tasa paralela (solo BCV)', `!${has('Paralelo')}`);
await step(`__type(document.querySelector('#rate-input'), ${JSON.stringify(rateApplied.replace('.', ','))})`);
await expect('Vista previa de la tasa', has('Vista previa'));
await step(`__click('Guardar tasa')`, 1000);
await expect('Tasa guardada', has('Tasa actualizada'));
await shot('o02-tasa');

// Stands
await b.goto(BASE + '/organizer/stands');
await expect('Lista los stands con su emprendedor', `${has('Arepas La Gocha')} && ${has('arepas@feria.com')}`);
await step(`__click('Nuevo stand')`);
await step(`
  __type(document.querySelector('#s-name'), 'Dulces de la Abuela');
  __type(document.querySelector('#s-desc'), 'Postres caseros');
  __type(document.querySelector('#s-owner'), 'Ana Contreras');
  __type(document.querySelector('#s-email'), 'dulces@feria.com');
  __type(document.querySelector('#s-pass'), 'feria123');
`);
await shot('o03-nuevo-stand');
await step(`__click('Crear stand')`, 1200);
await expect('Stand creado en la lista', has('Dulces de la Abuela'));
const ownerCreated = await b.evaluate(has('dulces@feria.com'));
await expect(
  ownerCreated ? 'Cuenta del emprendedor creada' : 'Avisa que el backend aún no crea la cuenta del emprendedor',
  ownerCreated ? has('creado') : has('sin cuenta de emprendedor'),
);
await step(`__btn('Editar', ${card('Dulces de la Abuela')}).click()`);
await step(`__type(document.querySelector('#s-desc'), 'Postres caseros tachirenses')`);
await step(`__click('Guardar cambios')`, 1000);
await expect('Stand editado', has('Postres caseros tachirenses'));
await step(`__btn('Desactivar', ${card('Dulces de la Abuela')}).click()`, 1000);
await expect('Stand desactivado', `${card('Dulces de la Abuela')}.innerText.toLowerCase().includes('inactivo')`);
await shot('o04-stands');

// Stand sin dueño (creado por la API) → "Agregar emprendedor" (POST /stands/:id/entrepreneurs)
await call('POST', '/stands', { name: 'Stand Sin Dueño' }, orgToken);
await b.goto(BASE + '/organizer/stands');
await step(`__btn('Agregar emprendedor', ${card('Stand Sin Dueño')}).click()`);
await step(`
  __type(document.querySelector('#s-owner'), 'Pedro Gómez');
  __type(document.querySelector('#s-email'), 'pedro@feria.com');
  __type(document.querySelector('#s-pass'), 'feria123');
`);
await step(`__click('Crear cuenta')`, 1200);
await expect('Emprendedor agregado al stand sin dueño', `${card('Stand Sin Dueño')}.innerText.includes('pedro@feria.com')`);
const pedro = await call('POST', '/auth/login', { email: 'pedro@feria.com', password: 'feria123' }).catch(() => null);
await expect('El emprendedor agregado puede iniciar sesión', String(Boolean(pedro?.token)));

// Móvil
await b.mobile();
await b.goto(BASE + '/organizer');
await expect('Móvil: resumen por stand', `${has(exp.arepas)} && ${has('Artesanía Andina')}`);
await shot('o05-resumen-movil');

// ---------- Simulador: aviso de tasa faltante ----------
if (MOCK_BASE) {
  await b.send('Emulation.clearDeviceMetricsOverride');
  await b.login(MOCK_BASE, 'organizador@feria.com');
  // La última tasa del simulador pasa a ser de ayer
  await b.evaluate(`(() => { const db = JSON.parse(localStorage.getItem('iw.mockdb.v2'));
    db.rates.forEach(r => r.created_at = new Date(Date.now() - 86400000).toISOString());
    localStorage.setItem('iw.mockdb.v2', JSON.stringify(db)); return true; })()`);
  await b.goto(MOCK_BASE + '/organizer');
  await sleep(800);
  await expect('Simulador: aviso "Falta la tasa de hoy"', has('Falta la tasa de hoy'));
  await shot('o06-falta-tasa');
  await step(`__type(document.querySelector('#gate-rate-input'), '950,5')`);
  await step(`__click('Guardar tasa')`, 1000);
  await expect('Simulador: al guardar se cierra el aviso y cambia la tasa', `!${has('Falta la tasa de hoy')} && ${has('950,5')}`);
  // En el simulador POST /stands sí crea la cuenta (como dice el contrato)
  await b.goto(MOCK_BASE + '/organizer/stands');
  await step(`__click('Nuevo stand')`);
  await step(`
    __type(document.querySelector('#s-name'), 'Café del Páramo');
    __type(document.querySelector('#s-owner'), 'Luis Méndez');
    __type(document.querySelector('#s-email'), 'cafe@feria.com');
    __type(document.querySelector('#s-pass'), 'feria123');
  `);
  await step(`__click('Crear stand')`, 1000);
  await expect('Simulador: stand creado con su emprendedor', `${has('cafe@feria.com')} && ${has('creado')}`);
}

process.exit(b.close());
