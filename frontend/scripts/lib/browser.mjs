// Chrome headless por el protocolo DevTools, sin dependencias (Node 22+).
// Lo usan los scripts e2e: abre Chrome, da helpers para navegar, evaluar, escribir y capturar.
import { spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openBrowser({ out, port = 9335, width = 1440, height = 1000 }) {
  mkdirSync(out, { recursive: true });
  // Perfil limpio en cada corrida: sin IndexedDB, service worker ni sesión de la anterior
  rmSync(`${out}/profile`, { recursive: true, force: true });
  const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', `--remote-debugging-port=${port}`,
    `--user-data-dir=${out}/profile`, `--window-size=${width},${height}`, 'about:blank',
  ], { stdio: 'ignore' });

  let ws;
  for (let i = 0; i < 40 && !ws; i++) {
    try {
      const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      const page = tabs.find((t) => t.type === 'page');
      if (page) ws = new WebSocket(page.webSocketDebuggerUrl);
    } catch { /* aún arrancando */ }
    if (!ws) await sleep(250);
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
  await send('Page.enable');
  await send('Runtime.enable');

  // Helpers dentro de la página. __text() en minúsculas (los títulos usan text-transform).
  const H = `
    window.__btn = (text, root=document) => [...root.querySelectorAll('button')].find(b => b.textContent.trim().toLowerCase().includes(text.toLowerCase()) && !b.disabled);
    window.__click = (text) => { const b = window.__btn(text); if (!b) throw new Error('No hay botón: ' + text); b.click(); return true; };
    window.__type = (el, value) => { const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('input', { bubbles: true })); };
    window.__text = () => document.body.innerText.toLowerCase();
    window.__select = (el, value) => { Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(el, value); el.dispatchEvent(new Event('change', { bubbles: true })); };
  `;
  const evaluate = async (expr) => {
    const res = await send('Runtime.evaluate', { expression: H + expr, awaitPromise: true, returnByValue: true });
    if (res.result.exceptionDetails) throw new Error(res.result.exceptionDetails.exception?.description ?? 'eval error');
    return res.result.result.value;
  };
  const results = [];
  return {
    send,
    evaluate,
    logs,
    results,
    step: async (expr, wait = 600) => { await evaluate(expr); await sleep(wait); },
    goto: async (url) => { await send('Page.navigate', { url }); await sleep(1500); },
    has: (s) => `__text().includes(${JSON.stringify(s.toLowerCase())})`,
    expect: async (desc, expr) => {
      const ok = await evaluate(expr).catch(() => false);
      results.push(`${ok ? 'OK  ' : 'FALLA'} ${desc}`);
    },
    shot: async (name) => {
      const res = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
      writeFileSync(`${out}/${name}.png`, Buffer.from(res.result.data, 'base64'));
      console.log('captura', name);
    },
    mobile: () => send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }),
    // Corta o devuelve el internet del navegador (navigator.onLine + fetch fallan)
    async setOffline(offline) {
      await send('Network.enable');
      await send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await sleep(500);
    },
    async login(base, email) {
      await this.goto(base + '/login');
      await evaluate('localStorage.clear()');
      await this.goto(base + '/login');
      await this.step(`__type(document.querySelector('#email'), ${JSON.stringify(email)}); __type(document.querySelector('#password'), 'feria123')`);
      await this.step(`[...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Entrar').click()`, 300);
      // El login tiene un telón animado antes de navegar: esperar a salir de /login
      for (let i = 0; i < 40 && (await evaluate('location.pathname')) === '/login'; i++) await sleep(150);
      await sleep(900);
    },
    close() {
      console.log('\n' + results.join('\n'));
      console.log('\nErrores de consola:', logs.length ? '\n' + logs.join('\n') : 'ninguno');
      ws.close();
      chrome.kill();
      return results.some((r) => r.startsWith('FALLA')) ? 1 : 0;
    },
  };
}
