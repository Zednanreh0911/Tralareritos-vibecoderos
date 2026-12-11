import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import {
  api, assertError, bearer, closeDatabase, login, PASSWORD, resetDatabase, USERS,
} from '../helpers.js';

before(resetDatabase);
after(closeDatabase);

describe('POST /api/auth/login', () => {
  test('organizador: devuelve token y usuario sin password_hash', async () => {
    const res = await api().post('/api/auth/login').send({ email: USERS.org, password: PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(typeof res.body.token, 'string');
    const { user } = res.body;
    assert.deepEqual(Object.keys(user).sort(),
      ['email', 'id', 'name', 'role', 'stand_id', 'stand_name', 'stand_slug']);
    assert.equal(user.role, 'organizador');
    assert.equal(user.stand_id, null);
    assert.equal(user.stand_name, null);
  });

  test('emprendedor: incluye su stand y el token lleva rol y stand_id', async () => {
    const res = await api().post('/api/auth/login').send({ email: USERS.arepas, password: PASSWORD });
    assert.equal(res.status, 200);
    const { user, token } = res.body;
    assert.equal(user.role, 'emprendedor');
    assert.equal(user.stand_name, 'Arepas La Gocha');
    assert.equal(user.stand_slug, 'arepas-la-gocha');
    const payload = jwt.decode(token);
    assert.equal(payload.sub, user.id);
    assert.equal(payload.role, 'emprendedor');
    assert.equal(payload.stand_id, user.stand_id);
    assert.ok(payload.exp > payload.iat);
  });

  test('el email no distingue mayúsculas ni espacios', async () => {
    const res = await api().post('/api/auth/login')
      .send({ email: '  ArePas@Feria.COM ', password: PASSWORD });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, USERS.arepas);
  });

  test('contraseña incorrecta → 401 INVALID_CREDENTIALS', async () => {
    const res = await api().post('/api/auth/login').send({ email: USERS.org, password: 'mala' });
    assertError(res, 401, 'INVALID_CREDENTIALS');
  });

  test('email inexistente → 401 con el mismo mensaje (no revela si existe)', async () => {
    const bad = await api().post('/api/auth/login').send({ email: 'nadie@feria.com', password: PASSWORD });
    const wrongPass = await api().post('/api/auth/login').send({ email: USERS.org, password: 'mala' });
    assertError(bad, 401, 'INVALID_CREDENTIALS');
    assert.equal(bad.body.error, wrongPass.body.error);
  });

  test('email con formato inválido → 400 VALIDATION_ERROR', async () => {
    const res = await api().post('/api/auth/login').send({ email: 'no-es-email', password: 'x' });
    assertError(res, 400, 'VALIDATION_ERROR');
    assert.equal(res.body.details[0].path, 'email');
  });

  test('sin cuerpo → 400 VALIDATION_ERROR con ambos campos', async () => {
    const res = await api().post('/api/auth/login').send({});
    assertError(res, 400, 'VALIDATION_ERROR');
    const paths = res.body.details.map((d) => d.path).sort();
    assert.deepEqual(paths, ['email', 'password']);
  });

  test('contraseña vacía → 400 VALIDATION_ERROR', async () => {
    const res = await api().post('/api/auth/login').send({ email: USERS.org, password: '' });
    assertError(res, 400, 'VALIDATION_ERROR');
  });
});

describe('GET /api/auth/me', () => {
  test('devuelve el usuario del token', async () => {
    const token = await login(USERS.artesania);
    const res = await api().get('/api/auth/me').set(bearer(token));
    assert.equal(res.status, 200);
    assert.equal(res.body.user.email, USERS.artesania);
    assert.equal(res.body.user.stand_name, 'Artesanía Andina');
    assert.equal(res.body.user.password_hash, undefined);
  });

  test('sin header Authorization → 401 UNAUTHORIZED', async () => {
    const res = await api().get('/api/auth/me');
    assertError(res, 401, 'UNAUTHORIZED');
  });

  test('esquema distinto de Bearer → 401', async () => {
    const token = await login(USERS.org);
    const res = await api().get('/api/auth/me').set('Authorization', `Token ${token}`);
    assertError(res, 401, 'UNAUTHORIZED');
  });

  test('"Bearer" sin token → 401', async () => {
    const res = await api().get('/api/auth/me').set('Authorization', 'Bearer');
    assertError(res, 401, 'UNAUTHORIZED');
  });

  test('token firmado con otro secreto → 401', async () => {
    const forged = jwt.sign({ sub: '00000000-0000-0000-0000-000000000000', role: 'organizador' }, 'otro');
    const res = await api().get('/api/auth/me').set(bearer(forged));
    assertError(res, 401, 'UNAUTHORIZED');
    assert.match(res.body.error, /inválido o expirado/);
  });

  test('token expirado → 401', async () => {
    const expired = jwt.sign({ sub: 'x', role: 'organizador', exp: Math.floor(Date.now() / 1000) - 60 },
      process.env.JWT_SECRET);
    const res = await api().get('/api/auth/me').set(bearer(expired));
    assertError(res, 401, 'UNAUTHORIZED');
  });

  test('token válido de un usuario que ya no existe → 401', async () => {
    const ghost = jwt.sign({ sub: '00000000-0000-0000-0000-000000000000', role: 'organizador' },
      process.env.JWT_SECRET);
    const res = await api().get('/api/auth/me').set(bearer(ghost));
    assertError(res, 401, 'UNAUTHORIZED');
    assert.match(res.body.error, /no existe/);
  });
});
