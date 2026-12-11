import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import {
  api, assertError, bearer, closeDatabase, DOLARAPI_SAMPLE, jsonResponse, login, mockFetch,
  pool, resetDatabase, USERS,
} from '../helpers.js';
import { clearRateCache } from '../../src/modules/settings/rateProviders.js';

let org;
let emp;

before(async () => {
  await resetDatabase();
  org = await login(USERS.org);
  emp = await login(USERS.arepas);
});
beforeEach(clearRateCache);
after(closeDatabase);

const okProvider = (t) => mockFetch(t, async () => jsonResponse(DOLARAPI_SAMPLE));

describe('GET /api/settings/rate', () => {
  test('es público y devuelve la tasa sembrada como número', async () => {
    const res = await api().get('/api/settings/rate');
    assert.equal(res.status, 200);
    assert.equal(res.body.rate_bs_per_usd, 939.3233);
    assert.equal(typeof res.body.rate_bs_per_usd, 'number');
    assert.equal(res.body.updated_by, 'Organización IW');
    assert.ok(!Number.isNaN(Date.parse(res.body.updated_at)));
  });

  test('si nunca se configuró tasa → 404 NOT_FOUND', async () => {
    const { rows } = await pool.query('DELETE FROM exchange_rates RETURNING rate_bs_per_usd, updated_by');
    try {
      const res = await api().get('/api/settings/rate');
      assertError(res, 404, 'NOT_FOUND');
    } finally {
      for (const r of rows) {
        await pool.query('INSERT INTO exchange_rates (rate_bs_per_usd, updated_by) VALUES ($1, $2)',
          [r.rate_bs_per_usd, r.updated_by]);
      }
    }
  });
});

describe('GET /api/settings/rate/suggested', () => {
  test('organizador recibe BCV y paralelo normalizados', async (t) => {
    const fetchMock = okProvider(t);
    const res = await api().get('/api/settings/rate/suggested').set(bearer(org));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.rates, [
      { source: 'BCV', label: 'BCV (oficial)', rate_bs_per_usd: 939.3233,
        updated_at: '2026-12-11T00:00:00-04:00' },
      { source: 'PARALELO', label: 'Paralelo', rate_bs_per_usd: 1090.7652,
        updated_at: '2026-12-11T15:06:44.332Z' },
    ]);
    assert.equal(fetchMock.mock.callCount(), 1);
    assert.equal(fetchMock.mock.calls[0].arguments[0], 'https://ve.dolarapi.com/v1/dolares');
  });

  test('cachea la respuesta: una segunda consulta no vuelve a llamar a DolarApi', async (t) => {
    const fetchMock = okProvider(t);
    await api().get('/api/settings/rate/suggested').set(bearer(org));
    const res = await api().get('/api/settings/rate/suggested').set(bearer(org));
    assert.equal(res.status, 200);
    assert.equal(fetchMock.mock.callCount(), 1);
  });

  test('descarta entradas sin promedio o en otra moneda y usa el nombre para fuentes desconocidas', async (t) => {
    mockFetch(t, async () => jsonResponse([
      { moneda: 'USD', fuente: 'oficial', nombre: 'Dólar', promedio: null },
      { moneda: 'EUR', fuente: 'oficial', nombre: 'Euro', promedio: 1000 },
      { moneda: 'USD', fuente: 'bitcoin', nombre: 'Bitcoin', promedio: 1200.5,
        fechaActualizacion: '2026-12-11T00:00:00Z' },
    ]));
    const res = await api().get('/api/settings/rate/suggested').set(bearer(org));
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.rates, [
      { source: 'BITCOIN', label: 'Bitcoin', rate_bs_per_usd: 1200.5, updated_at: '2026-12-11T00:00:00Z' },
    ]);
  });

  test('sin internet (fetch falla) → 502 RATE_PROVIDER_UNAVAILABLE', async (t) => {
    mockFetch(t, async () => { throw new TypeError('fetch failed'); });
    const res = await api().get('/api/settings/rate/suggested').set(bearer(org));
    assertError(res, 502, 'RATE_PROVIDER_UNAVAILABLE');
    assert.equal(res.body.details, 'fetch failed');
  });

  test('DolarApi responde con error HTTP → 502', async (t) => {
    mockFetch(t, async () => jsonResponse({ error: 'down' }, 503));
    const res = await api().get('/api/settings/rate/suggested').set(bearer(org));
    assertError(res, 502, 'RATE_PROVIDER_UNAVAILABLE');
    assert.match(res.body.details, /HTTP 503/);
  });

  test('emprendedor → 403 FORBIDDEN', async () => {
    const res = await api().get('/api/settings/rate/suggested').set(bearer(emp));
    assertError(res, 403, 'FORBIDDEN');
  });

  test('sin token → 401 UNAUTHORIZED', async () => {
    const res = await api().get('/api/settings/rate/suggested');
    assertError(res, 401, 'UNAUTHORIZED');
  });
});

describe('PUT /api/settings/rate', () => {
  test('manual: guarda la tasa, responde 201 y queda como vigente', async () => {
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 945.5 });
    assert.equal(res.status, 201);
    assert.equal(res.body.rate_bs_per_usd, 945.5);
    assert.equal(res.body.updated_by, 'Organización IW');
    const current = await api().get('/api/settings/rate');
    assert.equal(current.body.rate_bs_per_usd, 945.5);
  });

  test('acepta la tasa como string numérico y redondea a 4 decimales', async () => {
    const res = await api().put('/api/settings/rate').set(bearer(org))
      .send({ rate_bs_per_usd: '950.123456' });
    assert.equal(res.status, 201);
    assert.equal(res.body.rate_bs_per_usd, 950.1235);
  });

  test('cada cambio queda en el historial de exchange_rates', async () => {
    const before = (await pool.query('SELECT count(*) AS n FROM exchange_rates')).rows[0].n;
    await api().put('/api/settings/rate').set(bearer(org)).send({ rate_bs_per_usd: 960 });
    const afterCount = (await pool.query('SELECT count(*) AS n FROM exchange_rates')).rows[0].n;
    assert.equal(afterCount, before + 1);
  });

  test('source BCV: toma la tasa de DolarApi', async (t) => {
    okProvider(t);
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ source: 'BCV' });
    assert.equal(res.status, 201);
    assert.equal(res.body.rate_bs_per_usd, 939.3233);
  });

  test('source PARALELO: toma la tasa paralela', async (t) => {
    okProvider(t);
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ source: 'PARALELO' });
    assert.equal(res.status, 201);
    assert.equal(res.body.rate_bs_per_usd, 1090.7652);
  });

  test('source pedida pero DolarApi no la trae → 404 y no cambia la tasa', async (t) => {
    mockFetch(t, async () => jsonResponse([DOLARAPI_SAMPLE[0]]));
    const before = (await api().get('/api/settings/rate')).body.rate_bs_per_usd;
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ source: 'PARALELO' });
    assertError(res, 404, 'NOT_FOUND');
    assert.equal((await api().get('/api/settings/rate')).body.rate_bs_per_usd, before);
  });

  test('source sin internet → 502 y no cambia la tasa', async (t) => {
    mockFetch(t, async () => { throw new TypeError('fetch failed'); });
    const before = (await api().get('/api/settings/rate')).body.rate_bs_per_usd;
    const res = await api().put('/api/settings/rate').set(bearer(org)).send({ source: 'BCV' });
    assertError(res, 502, 'RATE_PROVIDER_UNAVAILABLE');
    assert.equal((await api().get('/api/settings/rate')).body.rate_bs_per_usd, before);
  });

  for (const [caso, body] of [
    ['ambos campos', { rate_bs_per_usd: 10, source: 'BCV' }],
    ['ningún campo', {}],
    ['tasa cero', { rate_bs_per_usd: 0 }],
    ['tasa negativa', { rate_bs_per_usd: -5 }],
    ['tasa no numérica', { rate_bs_per_usd: 'abc' }],
    ['tasa gigante', { rate_bs_per_usd: 1e9 }],
    ['source desconocida', { source: 'BINANCE' }],
  ]) {
    test(`${caso} → 400 VALIDATION_ERROR`, async () => {
      const res = await api().put('/api/settings/rate').set(bearer(org)).send(body);
      assertError(res, 400, 'VALIDATION_ERROR');
    });
  }

  test('emprendedor → 403 y la tasa no cambia', async () => {
    const before = (await api().get('/api/settings/rate')).body.rate_bs_per_usd;
    const res = await api().put('/api/settings/rate').set(bearer(emp)).send({ rate_bs_per_usd: 1 });
    assertError(res, 403, 'FORBIDDEN');
    assert.equal((await api().get('/api/settings/rate')).body.rate_bs_per_usd, before);
  });

  test('sin token → 401', async () => {
    const res = await api().put('/api/settings/rate').send({ rate_bs_per_usd: 1 });
    assertError(res, 401, 'UNAUTHORIZED');
  });
});
