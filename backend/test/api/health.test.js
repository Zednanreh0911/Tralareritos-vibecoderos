import assert from 'node:assert/strict';
import { after, describe, test } from 'node:test';
import { api, assertError, closeDatabase } from '../helpers.js';

after(closeDatabase);

describe('GET /api/health', () => {
  test('responde ok con la hora del servidor', async () => {
    const res = await api().get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.ok, true);
    assert.ok(!Number.isNaN(Date.parse(res.body.time)));
  });

  test('permite CORS desde el origen del frontend', async () => {
    const res = await api().get('/api/health').set('Origin', 'http://localhost:5173');
    assert.equal(res.headers['access-control-allow-origin'], 'http://localhost:5173');
  });

  test('no permite CORS desde otros orígenes', async () => {
    const res = await api().get('/api/health').set('Origin', 'http://malicioso.com');
    assert.equal(res.headers['access-control-allow-origin'], undefined);
  });
});

describe('Rutas inexistentes y JSON inválido', () => {
  test('ruta desconocida → 404 NOT_FOUND', async () => {
    const res = await api().get('/api/no-existe');
    assertError(res, 404, 'NOT_FOUND');
    assert.match(res.body.error, /GET \/api\/no-existe/);
  });

  test('cuerpo JSON malformado → 400 BAD_JSON', async () => {
    const res = await api()
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": ');
    assertError(res, 400, 'BAD_JSON');
  });
});
