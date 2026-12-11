// Plan de respaldo de la tasa del día (docs/plan-respaldo-tasas.md).
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  api, assertError, bearer, closeDatabase, DOLARAPI_SAMPLE, jsonResponse, login, mockFetch,
  pool, resetDatabase, USERS,
} from '../helpers.js';
import { clearRateCache } from '../../src/modules/settings/rateProviders.js';
import {
  ensureTodayRate, resetDailyRateState, startDailyRateJob,
} from '../../src/modules/settings/dailyRate.js';

let org;
let emp;

before(async () => {
  await resetDatabase();
  org = await login(USERS.org);
  emp = await login(USERS.arepas);
});
after(closeDatabase);

// Cada prueba arranca "un nuevo día": la única tasa conocida es la de ayer.
beforeEach(async () => {
  resetDailyRateState();
  clearRateCache();
  await pool.query('DELETE FROM exchange_rates WHERE id > 1');
  await pool.query("UPDATE exchange_rates SET created_at = NOW() - interval '1 day', source = 'MANUAL'");
});

const sinInternet = (t) => mockFetch(t, async () => { throw new TypeError('fetch failed'); });
const conInternet = (t) => mockFetch(t, async () => jsonResponse(DOLARAPI_SAMPLE));
const status = (qs = '') => api().get(`/api/settings/rate/status${qs}`).set(bearer(org));
const countRates = async () => (await pool.query('SELECT count(*) AS n FROM exchange_rates')).rows[0].n;

describe('Escenario 1: sin internet desde el inicio del día', () => {
  test('el estado pide la tasa manual y explica que falló el proveedor', async (t) => {
    sinInternet(t);
    const res = await status();
    assert.equal(res.status, 200);
    assert.equal(res.body.requires_manual_rate, true);
    assert.equal(res.body.has_rate_today, false);
    assert.equal(res.body.rate, null);
    assert.match(res.body.message, /No se pudo obtener la tasa del BCV/);
    assert.match(res.body.message, /manualmente/);
    assert.equal(res.body.provider.available, false);
    assert.equal(res.body.provider.error, 'fetch failed');
    assert.ok(res.body.provider.last_attempt_at);
    assert.match(res.body.date, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('muestra la última tasa conocida (de ayer) como referencia, marcada is_today=false', async (t) => {
    sinInternet(t);
    const res = await status();
    assert.equal(res.body.last_known_rate.rate_bs_per_usd, 939.3233);
    assert.equal(res.body.last_known_rate.is_today, false);
    assert.notEqual(res.body.last_known_rate.rate_date, res.body.date);
  });

  test('no inventa ninguna tasa en la BD', async (t) => {
    sinInternet(t);
    const before = await countRates();
    await status();
    assert.equal(await countRates(), before);
  });

  test('al ingresar la tasa manual, el estado queda resuelto con source MANUAL', async (t) => {
    sinInternet(t);
    await status();
    const put = await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 941.25 });
    assert.equal(put.status, 201);
    assert.equal(put.body.source, 'MANUAL');
    assert.equal(put.body.is_today, true);
    const res = await status();
    assert.equal(res.body.requires_manual_rate, false);
    assert.equal(res.body.message, null);
    assert.equal(res.body.rate.rate_bs_per_usd, 941.25);
    assert.equal(res.body.rate.source, 'MANUAL');
    assert.equal(res.body.last_known_rate, null);
  });

  test('no reintenta DolarApi más de una vez por minuto, salvo con ?retry=true', async (t) => {
    const fetchMock = sinInternet(t);
    await status();
    await status();
    assert.equal(fetchMock.mock.callCount(), 1);
    await status('?retry=true');
    assert.equal(fetchMock.mock.callCount(), 2);
  });

  test('si vuelve el internet y se reintenta, toma la tasa BCV automáticamente', async (t) => {
    const fetchMock = sinInternet(t);
    assert.equal((await status()).body.requires_manual_rate, true);
    fetchMock.mock.mockImplementation(async () => jsonResponse(DOLARAPI_SAMPLE));
    const res = await status('?retry=true');
    assert.equal(res.body.requires_manual_rate, false);
    assert.equal(res.body.rate.source, 'BCV');
    assert.equal(res.body.provider.available, true);
    assert.equal(res.body.provider.error, null);
  });

  test('DolarApi responde pero sin tasa BCV → también pide la tasa manual', async (t) => {
    mockFetch(t, async () => jsonResponse([DOLARAPI_SAMPLE[1]]));
    const res = await status();
    assert.equal(res.body.requires_manual_rate, true);
    assert.match(res.body.provider.error, /no devolvió la tasa BCV/);
  });

  test('emprendedor no puede consultar el estado (403) y sin token es 401', async () => {
    assertError(await api().get('/api/settings/rate/status').set(bearer(emp)), 403, 'FORBIDDEN');
    assertError(await api().get('/api/settings/rate/status'), 401, 'UNAUTHORIZED');
  });

  test('GET /api/settings/rate sigue respondiendo con la tasa de ayer e is_today=false (para el aviso del POS)', async () => {
    const res = await api().get('/api/settings/rate');
    assert.equal(res.status, 200);
    assert.equal(res.body.is_today, false);
    assert.equal(res.body.rate_bs_per_usd, 939.3233);
  });
});

describe('Inicio del día con internet', () => {
  test('el estado obtiene y guarda la tasa BCV automáticamente', async (t) => {
    const fetchMock = conInternet(t);
    const res = await status();
    assert.equal(res.body.requires_manual_rate, false);
    assert.equal(res.body.message, null);
    assert.equal(res.body.rate.rate_bs_per_usd, 939.3233);
    assert.equal(res.body.rate.source, 'BCV');
    assert.equal(res.body.rate.updated_by, 'Sistema (automático)');
    assert.equal(res.body.rate.is_today, true);
    assert.equal(res.body.provider.bcv_rate, 939.3233);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('nunca pisa una tasa manual ya ingresada hoy', async (t) => {
    const fetchMock = conInternet(t);
    await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 950 });
    const res = await status('?retry=true');
    assert.equal(res.body.rate.rate_bs_per_usd, 950);
    assert.equal(res.body.rate.source, 'MANUAL');
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('llamadas simultáneas insertan una sola tasa automática', async (t) => {
    const fetchMock = mockFetch(t, async () => {
      await new Promise((r) => setTimeout(r, 50));
      return jsonResponse(DOLARAPI_SAMPLE);
    });
    const before = await countRates();
    const results = await Promise.all([ensureTodayRate(), ensureTodayRate(), ensureTodayRate()]);
    assert.equal(await countRates(), before + 1);
    // Comparten el mismo intento en curso: un solo fetch y la misma tasa para todos.
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.ok(results.every((r) => r.rate.rate_bs_per_usd === 939.3233));
  });

  test('PUT con source BCV guarda el origen BCV', async (t) => {
    conInternet(t);
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ source: 'BCV' });
    assert.equal(res.body.source, 'BCV');
    assert.equal(res.body.updated_by, 'Organización IW');
  });
});

describe('Escenario 2: se pierde el internet después de tener la tasa', () => {
  test('la tasa del día se sigue sirviendo desde PostgreSQL sin llamar a DolarApi', async (t) => {
    const fetchMock = conInternet(t);
    await status();
    fetchMock.mock.mockImplementation(async () => { throw new TypeError('fetch failed'); });
    fetchMock.mock.resetCalls();

    const rate = await api().get('/api/settings/rate');
    assert.equal(rate.status, 200);
    assert.equal(rate.body.rate_bs_per_usd, 939.3233);
    assert.equal(rate.body.is_today, true);

    const st = await status('?retry=true');
    assert.equal(st.body.requires_manual_rate, false);
    assert.equal(st.body.rate.rate_bs_per_usd, 939.3233);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('el organizador puede corregir la tasa a mano sin internet', async (t) => {
    const fetchMock = sinInternet(t);
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 945 });
    assert.equal(res.status, 201);
    assert.equal(res.body.rate_bs_per_usd, 945);
    assert.equal(fetchMock.mock.callCount(), 0);
  });

  test('las tasas anteriores se conservan (para validar ventas offline hechas con ellas)', async (t) => {
    sinInternet(t);
    await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 945 });
    await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 948 });
    const { rows } = await pool.query('SELECT rate_bs_per_usd FROM exchange_rates ORDER BY id');
    assert.deepEqual(rows.map((r) => r.rate_bs_per_usd), ['939.3233', '945.0000', '948.0000']);
  });
});

describe('Job de arranque del servidor (startDailyRateJob)', () => {
  const runJob = (t) => new Promise((resolve) => {
    const timer = startDailyRateJob(60_000, (msg) => { clearInterval(timer); resolve(msg); });
    t.after(() => clearInterval(timer));
  });

  test('con internet: registra la tasa BCV y lo informa', async (t) => {
    conInternet(t);
    assert.match(await runJob(t), /Tasa del día obtenida automáticamente: 939\.3233/);
    assert.equal((await api().get('/api/settings/rate')).body.source, 'BCV');
  });

  test('sin internet: avisa que espera la tasa manual', async (t) => {
    sinInternet(t);
    assert.match(await runJob(t), /Sin tasa del día: fetch failed/);
  });

  test('si la BD falla, lo registra sin tumbar el servidor', async (t) => {
    t.mock.method(pool, 'query', async () => { throw new Error('BD caída'); });
    assert.match(await runJob(t), /Error en el job de tasa diaria: BD caída/);
  });
});
