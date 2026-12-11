// Prueba de punta a punta del giro "Se fue el internet" (F8).
// Corta la red del navegador, vende (incluido el ÚLTIMO producto), recarga sin internet,
// otro equipo vende ese mismo último producto, vuelve la red y se sincroniza:
// sin duplicar, sin perder ventas y con el conflicto visible.
//
// Uso (contra un build con service worker: npm run build && npx vite preview):
//   MODE=mock BASE=http://localhost:4174 node scripts/e2e-offline.mjs <carpeta>
//   MODE=api  BASE=http://localhost:4175 API=http://localhost:4001/api node scripts/e2e-offline.mjs <carpeta>
// ⚠️ MODE=api exige la base recién sembrada (npm run seed en backend/) y crea ventas reales.
import { randomUUID } from 'node:crypto';
import { openBrowser, sleep } from './lib/browser.mjs';

const OUT = process.argv[2] ?? 'e2e-capturas';
const MODE = process.env.MODE ?? 'mock';
const BASE = process.env.BASE ?? 'http://localhost:4174';
const API = process.env.API ?? 'http://localhost:4001/api';
const REF = '777777';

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

const b = await openBrowser({ out: OUT, port: 9337 });
const { has, expect, step, shot } = b;
const productCard = (name) => `document.querySelector('[aria-label^=${JSON.stringify(name)}]')`;

async function sell(productName, ...payWith) {
  await step(`${productCard(productName)}.click()`);
  await step(`__click('Cobrar')`);
  for (const s of payWith) await step(s, 700);
  await step(`__click('Confirmar venta')`, 1200);
}

// --- 1. Entrar con internet (descarga la copia local) ---
if (MODE === 'mock') {
  await b.goto(BASE + '/login');
  await b.evaluate(`localStorage.removeItem('iw.mockdb.v2'); true`);
}
await b.login(BASE, 'arepas@feria.com');
await b.goto(BASE + '/pos');
await sleep(2500); // service worker instalado + snapshot
await expect('Caja en línea', `${has('En línea')} && !${has('Modo sin conexión')}`);
const swReady = await b.evaluate(`(async () => { if (!navigator.serviceWorker) return false; await navigator.serviceWorker.ready; return true; })()`).catch(() => false);
await expect('Service worker instalado (PWA)', String(swReady));

// --- 2. Se fue el internet ---
await b.setOffline(true);
await expect('Banner "Modo sin conexión"', has('Modo sin conexión'));

// Venta A: el ÚLTIMO pastelito, pago exacto en $
await sell('Pastelito de carne', `__click('Divisas ($)')`);
await expect('Venta A guardada sin conexión', has('Venta guardada sin conexión'));
await shot('x01-venta-offline');
await step(`__click('Nueva venta')`);
await expect('El último pastelito queda agotado en este equipo', `${productCard('Pastelito de carne')}.disabled`);

// Venta B: arepa con Pago Móvil
await sell('Arepa de queso', `__click('Pago Móvil (Bs)')`, `
  __type(document.querySelector('[aria-label="Número de referencia"]'), '${REF}');
  __select(document.querySelector('select[aria-label="Banco"]'), '0102');
`);
await expect('Venta B (Pago Móvil) guardada sin conexión', has('Venta guardada sin conexión'));
await step(`__click('Nueva venta')`);

// Venta C: misma referencia → bloqueada aun sin conexión
await sell('Jugo de mora', `__click('Pago Móvil (Bs)')`, `
  __type(document.querySelector('[aria-label="Número de referencia"]'), '${REF}');
  __select(document.querySelector('select[aria-label="Banco"]'), '0134');
`);
await expect('Sin conexión también bloquea la referencia repetida', has('ya registrada'));
await step(`__click('Volver')`);
await step(`document.querySelector('[aria-label="Cerrar"]')?.click()`);
await expect('2 ventas por enviar en la barra', `/2 ventas por enviar/.test(document.body.innerText)`);
await shot('x02-pendientes');

// --- 3. Recargar la página sin internet ---
if (swReady) {
  await b.goto(BASE + '/pos');
  await sleep(1500);
  await expect('Sin internet la app abre al recargar (service worker)', `${has('Caja')} && ${has('Modo sin conexión')}`);
  await expect('Tras recargar siguen las 2 pendientes y el pastelito agotado', `/2 ventas por enviar/.test(document.body.innerText) && ${productCard('Pastelito de carne')}.disabled`);
  await shot('x03-recarga-offline');
}

// --- 4. Otro equipo del mismo stand vende el último pastelito mientras tanto ---
let token;
if (MODE === 'api') {
  ({ token } = await call('POST', '/auth/login', { email: 'arepas@feria.com', password: 'feria123' }));
  const { products } = await call('GET', '/products', null, token);
  const pastelito = products.find((p) => p.name === 'Pastelito de carne');
  const rate = String((await call('GET', '/settings/rate')).rate_bs_per_usd);
  await call('POST', '/sales', {
    client_sale_id: randomUUID(), rate_applied: rate, sold_at: new Date().toISOString(),
    items: [{ product_id: pastelito.id, quantity: 1, unit_price_usd_cents: pastelito.price_usd_cents }],
    payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: pastelito.price_usd_cents }],
  }, token);
} else {
  await b.evaluate(`(() => { const db = JSON.parse(localStorage.getItem('iw.mockdb.v2'));
    db.products.find(p => p.name === 'Pastelito de carne').stock = 0;
    localStorage.setItem('iw.mockdb.v2', JSON.stringify(db)); return true; })()`);
}

// --- 5. Volvió el internet: se sincroniza solo ---
await b.setOffline(false);
await sleep(4000);
await expect('Al volver la red: 0 pendientes', `!${has('por enviar')} && ${has('En línea')}`);
await expect('El pastelito vendido en los dos equipos queda en conflicto visible', has('quedó en conflicto'));
await shot('x04-conflicto');
await step(`__click('Revisar')`, 800);
await expect('Panel: motivo del conflicto (sin stock)', `/pastelito de carne (sin stock suficiente|agotado antes)/.test(__text())`);
await shot('x05-panel');
await step(`__click('Ya lo resolví')`, 800);
await expect('Conflicto marcado como resuelto', `!${has('Con conflicto (')}`);
await step(`document.querySelector('[aria-label="Cerrar"]')?.click()`);

// --- 6. Reenvío forzado: la venta B vuelve a "pendiente" y se reenvía → no se duplica ---
const userId = await b.evaluate(`JSON.parse(localStorage.getItem('iw.user')).id`);
await b.evaluate(`new Promise((ok, ko) => {
  const req = indexedDB.open('iw-offline-${userId}');
  req.onerror = () => ko(req.error);
  req.onsuccess = () => {
    const tx = req.result.transaction('outbox', 'readwrite');
    const st = tx.objectStore('outbox');
    st.getAll().onsuccess = (e) => {
      const sale = e.target.result.find((s) => s.input.payments.some((p) => p.reference_code === '${REF}'));
      st.put({ ...sale, status: 'PENDING_SYNC' });
    };
    tx.oncomplete = () => { req.result.close(); ok(true); };
  };
})`);
await b.goto(BASE + '/pos');
await sleep(3500);
await step(`document.querySelector('[title="Ventas sin conexión"]').click()`, 800);
await expect('Reenvío: "ya estaba registrada, no se duplicó"', has('ya estaba registrada, no se duplicó'));
await step(`document.querySelector('[aria-label="Cerrar"]')?.click()`);

// --- 7. El servidor tiene cada venta una sola vez ---
if (MODE === 'api') {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
  const { sales } = await call('GET', `/sales?date=${today}`, null, token);
  const withRef = sales.filter((s) => s.payments.some((p) => p.reference_code === REF));
  const pastelitos = sales.filter((s) => s.status === 'COMPLETED' && s.items.some((i) => i.product_name_snapshot === 'Pastelito de carne'));
  await expect(`Servidor: venta del Pago Móvil #${REF} una sola vez (${withRef.length})`, String(withRef.length === 1));
  await expect(`Servidor: el último pastelito se vendió una sola vez (${pastelitos.length})`, String(pastelitos.length === 1));
} else {
  const counts = await b.evaluate(`(() => { const db = JSON.parse(localStorage.getItem('iw.mockdb.v2'));
    const ids = db.sales.map(s => s.client_sale_id);
    return { dup: ids.length !== new Set(ids).size, ref: db.sales.filter(s => s.payments.some(p => p.reference_code === '${REF}')).length,
             conflict: db.sales.filter(s => s.status === 'CONFLICT_STOCK').length }; })()`);
  await expect('Simulador: ninguna venta duplicada', String(!counts.dup));
  await expect(`Simulador: Pago Móvil #${REF} una sola vez (${counts.ref})`, String(counts.ref === 1));
  await expect('Simulador: el conflicto quedó guardado como CONFLICT_STOCK', String(counts.conflict === 1));
}

await b.goto(BASE + '/reports');
await sleep(1000);
await expect('Reporte incluye la venta hecha sin conexión', has(`#${REF}`));
await shot('x06-reporte');

process.exit(b.close());
