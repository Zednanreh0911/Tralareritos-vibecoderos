// Prueba de punta a punta de la caja (login, carrito, cobro con vuelto, pago mixto,
// Pago Móvil repetido, inventario) manejando Chrome headless por el protocolo DevTools.
// No necesita dependencias: usa fetch y WebSocket nativos de Node (v22+).
//
// Uso:
//   BASE=http://localhost:5173 node scripts/e2e-caja.mjs <carpeta-para-capturas>
//   (CHROME=ruta/a/chrome.exe si Chrome no está en la ruta por defecto)
//
// ⚠️ CREA VENTAS Y UN PRODUCTO REALES en el backend al que apunte el front.
//    Con el backend real, después ejecutar `npm run seed` en backend/ para limpiar.
//    Espera los datos iniciales del seed (Arepas La Gocha, Pastelito de carne con stock 1).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';

const OUT = process.argv[2] ?? 'e2e-capturas';
const BASE = process.env.BASE ?? 'http://localhost:4173';
mkdirSync(OUT, { recursive: true });

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--remote-debugging-port=9333',
  `--user-data-dir=${OUT}/profile`, '--window-size=1440,1000', 'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 40; i++) {
  try {
    const tabs = await (await fetch('http://127.0.0.1:9333/json')).json();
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
  const res = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`${OUT}/${name}.png`, Buffer.from(res.result.data, 'base64'));
  console.log('captura', name);
};
const goto = async (url) => { await send('Page.navigate', { url }); await sleep(1200); };

// Helpers que corren en la página
const H = `
  window.__btn = (text, root=document) => [...root.querySelectorAll('button')].find(b => b.textContent.trim().includes(text) && !b.disabled);
  window.__click = (text) => { const b = window.__btn(text); if (!b) throw new Error('No hay botón: ' + text); b.click(); return true; };
  window.__clickLabel = (label) => { const b = document.querySelector('[aria-label^="' + label + '"]'); if (!b) throw new Error('No hay: ' + label); b.click(); return true; };
  window.__type = (el, value) => { const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__text = () => document.body.innerText;
  window.__select = (el, value) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); };
`;
const step = async (expr) => { await evaluate(H + expr); await sleep(500); };

await send('Page.enable');
await send('Runtime.enable');

const results = [];
const expect = async (desc, expr) => {
  const ok = await evaluate(H + expr);
  results.push(`${ok ? 'OK  ' : 'FALLA'} ${desc}`);
};

// 1. Login demo como emprendedor
await goto(BASE + '/login');
await evaluate('localStorage.clear()');
await goto(BASE + '/login');
await step(`__type(document.querySelector('#email'), 'arepas@feria.com'); __type(document.querySelector('#password'), 'feria123')`);
await step(`__click('Entrar')`);
// El login tiene un telón animado antes de navegar: esperar a la caja con productos
for (let i = 0; i < 40 && !(await evaluate(`location.pathname === '/pos' && !!document.querySelector('[aria-label^="Arepa de queso"]')`)); i++) await sleep(150);
await sleep(300);
await expect('Entra a /pos como emprendedor', `location.pathname === '/pos'`);
await shot('01-caja');

// 2. Carrito: 2 arepas de queso + 1 pastelito (último en stock)
await step(`__clickLabel('Arepa de queso')`);
await step(`__clickLabel('Arepa de queso')`);
await step(`__clickLabel('Pastelito de carne')`);
await expect('Pastelito queda bloqueado (todo su stock en el carrito)', `document.querySelector('[aria-label^="Pastelito de carne"]').disabled`);
await expect('Total del carrito $8.50', `__text().includes('$8.50')`);
await shot('02-carrito');

// 3. Cobrar: paga con billete de $10, vuelto en $
await step(`__click('Cobrar')`);
await step(`__click('Divisas ($)')`);
await expect('Línea en $ precargada con el exacto (8,50)', `document.querySelector('[aria-label="Monto Divisas ($)"]').value === '8,50'`);
await step(`__type(document.querySelector('[aria-label="Monto Divisas ($)"]'), '10')`);
await expect('Muestra que pagó de más', `__text().includes('pagó de más')`);
await shot('03-cobro-sobra');
await step(`__click('Vuelto en $')`);
await expect('Vuelto sugerido $1,50 (no $1,49)', `[...document.querySelectorAll('input')].some(i => i.value === '1,50')`);
await expect('Queda cuadrado', `__text().includes('Cuadrado')`);
await shot('04-cobro-cuadrado');
await step(`__click('Confirmar venta')`);
await sleep(800);
await expect('Venta registrada con vuelto $1.50', `__text().toLowerCase().includes('venta registrada') && __text().includes('$1.50')`);
await shot('05-venta-ok');
await step(`__click('Nueva venta')`);
await expect('Pastelito ahora agotado', `__text().includes('Agotado')`);
await expect('Carrito vacío', `__text().includes('Toca un producto')`);

// 4. Pago mixto: Bs efectivo parcial + Pago Móvil con referencia
await step(`__clickLabel('Arepa reina pepiada')`);
await step(`__click('Cobrar')`);
await step(`__click('Efectivo (Bs)')`);
await step(`__type(document.querySelector('[aria-label="Monto Efectivo (Bs)"]'), '2000')`);
await expect('Falta por cobrar tras pago parcial', `__text().includes('Falta por cobrar')`);
await step(`__click('+ Pago Móvil')`);
await expect('Confirmar bloqueado sin referencia', `!__btn('Confirmar venta')`);
await step(`__type(document.querySelector('[aria-label="Número de referencia"]'), '123456')`);
await expect('Confirmar bloqueado sin banco', `!__btn('Confirmar venta') && __text().includes('Elige el banco')`);
await step(`__select(document.querySelector('select[aria-label="Banco"]'), '0102')`);
await expect('Cuadrado con Pago Móvil', `__text().includes('Cuadrado')`);
await shot('06-mixto');
await step(`__click('Confirmar venta')`);
await sleep(800);
await expect('Venta mixta registrada sin vuelto', `__text().toLowerCase().includes('venta registrada') && __text().includes('Sin vuelto')`);
await step(`__click('Nueva venta')`);

// 5. Referencia de Pago Móvil repetida
await step(`__clickLabel('Jugo de mora')`);
await step(`__click('Cobrar')`);
await step(`__click('Pago Móvil (Bs)')`);
await step(`__type(document.querySelector('[aria-label="Número de referencia"]'), '123456')`);
await step(`__select(document.querySelector('select[aria-label="Banco"]'), '0134')`);
await step(`__click('Confirmar venta')`);
await sleep(800);
await expect('Bloquea referencia repetida', `__text().includes('ya registrada')`);
await shot('07-ref-repetida');
await step(`__click('Volver')`);

// 6. Inventario
await goto(BASE + '/inventory');
await sleep(600);
await expect('Inventario muestra productos', `__text().includes('Arepa de queso') && __text().includes('Agotados')`);
await shot('08-inventario');
await step(`__click('Nuevo producto')`);
await step(`__type(document.querySelector('#p-name'), 'Dona glaseada'); __type(document.querySelector('#p-price'), '1,50'); __type(document.querySelector('#p-stock'), '24')`);
await expect('Vista previa en Bs del precio', `__text().includes('Equivale a')`);
await shot('09-nuevo-producto');
await step(`__click('Crear producto')`);
await sleep(600);
await expect('Producto creado aparece en la lista', `__text().includes('Dona glaseada')`);

// 7. Móvil
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await goto(BASE + '/pos');
await step(`__clickLabel('Arepa de queso')`);
await shot('10-caja-movil');

console.log('\n' + results.join('\n'));
console.log('\nErrores de consola:', logs.length ? '\n' + logs.join('\n') : 'ninguno');
ws.close();
chrome.kill();
process.exit(0);
