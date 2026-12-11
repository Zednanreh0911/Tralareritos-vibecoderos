import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import {
  api, assertError, bearer, closeDatabase, login, resetDatabase, USERS,
} from '../helpers.js';

let org;
let emp;

before(async () => {
  await resetDatabase();
  org = await login(USERS.org);
  emp = await login(USERS.arepas);
});
after(closeDatabase);

const createStand = (body) => api().post('/api/stands').set(bearer(org)).send(body);

describe('GET /api/stands', () => {
  test('organizador lista los stands ordenados por nombre con sus dueños', async () => {
    const res = await api().get('/api/stands').set(bearer(org));
    assert.equal(res.status, 200);
    const names = res.body.stands.map((s) => s.name);
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
    const arepas = res.body.stands.find((s) => s.slug === 'arepas-la-gocha');
    assert.equal(arepas.active, true);
    assert.deepEqual(arepas.owners.map((o) => o.email), [USERS.arepas]);
    assert.deepEqual(Object.keys(arepas.owners[0]).sort(), ['email', 'id', 'name']);
  });

  test('emprendedor → 403', async () => {
    assertError(await api().get('/api/stands').set(bearer(emp)), 403, 'FORBIDDEN');
  });

  test('sin token → 401', async () => {
    assertError(await api().get('/api/stands'), 401, 'UNAUTHORIZED');
  });
});

describe('POST /api/stands', () => {
  test('crea un stand generando el slug desde el nombre (sin acentos)', async () => {
    const res = await createStand({ name: '  Café Táchira  ', description: 'Café de altura' });
    assert.equal(res.status, 201);
    assert.equal(res.body.stand.name, 'Café Táchira');
    assert.equal(res.body.stand.slug, 'cafe-tachira');
    assert.equal(res.body.stand.description, 'Café de altura');
    assert.equal(res.body.stand.active, true);
    assert.deepEqual(res.body.stand.owners, []);
    const list = await api().get('/api/stands').set(bearer(org));
    assert.ok(list.body.stands.some((s) => s.slug === 'cafe-tachira'));
  });

  test('usa el slug enviado, normalizado', async () => {
    const res = await createStand({ name: 'Dulces Criollos', slug: 'Dulces de la ABUELA!' });
    assert.equal(res.status, 201);
    assert.equal(res.body.stand.slug, 'dulces-de-la-abuela');
    assert.equal(res.body.stand.description, null);
  });

  test('slug repetido → 409 DUPLICATE_SLUG', async () => {
    const res = await createStand({ name: 'cafe tachira' });
    assertError(res, 409, 'DUPLICATE_SLUG');
    assert.match(res.body.error, /cafe-tachira/);
  });

  test('nombre sin caracteres válidos para slug → 400 BAD_REQUEST', async () => {
    const res = await createStand({ name: '¡¡¡???' });
    assertError(res, 400, 'BAD_REQUEST');
  });

  for (const [caso, body] of [
    ['sin nombre', {}],
    ['nombre de 1 letra', { name: 'A' }],
    ['nombre muy largo', { name: 'x'.repeat(81) }],
    ['nombre no string', { name: 123 }],
    ['descripción muy larga', { name: 'Stand OK', description: 'x'.repeat(501) }],
    ['entrepreneur con email inválido', { name: 'Stand OK', entrepreneur: { name: 'Ana', email: 'malo', password: 'feria123' } }],
    ['entrepreneur con clave corta', { name: 'Stand OK', entrepreneur: { name: 'Ana', email: 'ana@feria.com', password: '123' } }],
  ]) {
    test(`${caso} → 400 VALIDATION_ERROR`, async () => {
      assertError(await createStand(body), 400, 'VALIDATION_ERROR');
    });
  }

  test('crea stand junto con la cuenta del emprendedor y permite hacer login', async () => {
    const res = await createStand({
      name: 'Dulces María',
      entrepreneur: {
        name: 'María Dulces',
        email: 'DULCES@feria.com',
        password: 'clave segura',
      },
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.stand.owners.length, 1);
    assert.equal(res.body.stand.owners[0].name, 'María Dulces');
    assert.equal(res.body.stand.owners[0].email, 'dulces@feria.com');

    const loginRes = await api()
      .post('/api/auth/login')
      .send({ email: 'dulces@feria.com', password: 'clave segura' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.role, 'emprendedor');
    assert.equal(loginRes.body.user.stand_id, res.body.stand.id);
  });

  test('email de emprendedor repetido → 409 DUPLICATE y no crea stand huérfano', async () => {
    const res = await createStand({
      name: 'Stand Sin Usuario',
      entrepreneur: {
        name: 'Repetido',
        email: 'AREPAS@feria.com',
        password: 'feria123',
      },
    });
    assertError(res, 409, 'DUPLICATE');

    const list = await api().get('/api/stands').set(bearer(org));
    assert.equal(list.body.stands.some((s) => s.slug === 'stand-sin-usuario'), false);
  });

  test('emprendedor → 403', async () => {
    const res = await api().post('/api/stands').set(bearer(emp)).send({ name: 'Intruso' });
    assertError(res, 403, 'FORBIDDEN');
  });

  test('sin token → 401', async () => {
    assertError(await api().post('/api/stands').send({ name: 'Intruso' }), 401, 'UNAUTHORIZED');
  });
});

describe('PATCH /api/stands/:id', () => {
  let stand;
  before(async () => {
    stand = (await createStand({ name: 'Stand Editable', description: 'Original' })).body.stand;
  });

  const patch = (id, body, token = org) =>
    api().patch(`/api/stands/${id}`).set(bearer(token)).send(body);

  test('cambia el nombre sin tocar slug ni descripción', async () => {
    const res = await patch(stand.id, { name: 'Stand Renombrado' });
    assert.equal(res.status, 200);
    assert.equal(res.body.stand.name, 'Stand Renombrado');
    assert.equal(res.body.stand.slug, 'stand-editable');
    assert.equal(res.body.stand.description, 'Original');
    assert.deepEqual(res.body.stand.owners, []);
  });

  test('desactiva y reactiva el stand', async () => {
    assert.equal((await patch(stand.id, { active: false })).body.stand.active, false);
    assert.equal((await patch(stand.id, { active: true })).body.stand.active, true);
  });

  test('description: null borra la descripción', async () => {
    const res = await patch(stand.id, { description: null });
    assert.equal(res.status, 200);
    assert.equal(res.body.stand.description, null);
    assert.equal(res.body.stand.name, 'Stand Renombrado');
  });

  test('devuelve los dueños del stand', async () => {
    const list = await api().get('/api/stands').set(bearer(org));
    const arepas = list.body.stands.find((s) => s.slug === 'arepas-la-gocha');
    const res = await patch(arepas.id, { description: 'Nueva descripción' });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.stand.owners.map((o) => o.email), [USERS.arepas]);
  });

  test('cuerpo vacío → 400 VALIDATION_ERROR', async () => {
    assertError(await patch(stand.id, {}), 400, 'VALIDATION_ERROR');
  });

  test('active no booleano → 400', async () => {
    assertError(await patch(stand.id, { active: 'si' }), 400, 'VALIDATION_ERROR');
  });

  test('id que no es UUID → 400', async () => {
    assertError(await patch('abc', { active: false }), 400, 'VALIDATION_ERROR');
  });

  test('UUID inexistente → 404 NOT_FOUND', async () => {
    assertError(await patch('00000000-0000-4000-8000-000000000000', { active: false }), 404, 'NOT_FOUND');
  });

  test('emprendedor → 403', async () => {
    assertError(await patch(stand.id, { active: false }, emp), 403, 'FORBIDDEN');
  });

  test('sin token → 401', async () => {
    const res = await api().patch(`/api/stands/${stand.id}`).send({ active: false });
    assertError(res, 401, 'UNAUTHORIZED');
  });
});

describe('POST /api/stands/:id/entrepreneurs', () => {
  let stand;
  before(async () => {
    stand = (await createStand({ name: 'Stand Para Emprendedor' })).body.stand;
  });

  test('organizador añade un emprendedor a un stand existente y este puede hacer login', async () => {
    const res = await api()
      .post(`/api/stands/${stand.id}/entrepreneurs`)
      .set(bearer(org))
      .send({ name: 'Carlos Nuevo', email: 'CARLOS@feria.com', password: 'clave segura' });

    assert.equal(res.status, 201);
    assert.equal(res.body.stand.owners.length, 1);
    assert.equal(res.body.stand.owners[0].email, 'carlos@feria.com');

    const loginRes = await api()
      .post('/api/auth/login')
      .send({ email: 'carlos@feria.com', password: 'clave segura' });
    assert.equal(loginRes.status, 200);
    assert.equal(loginRes.body.user.stand_id, stand.id);
  });

  test('email repetido → 409 DUPLICATE', async () => {
    const res = await api()
      .post(`/api/stands/${stand.id}/entrepreneurs`)
      .set(bearer(org))
      .send({ name: 'Otro', email: 'arepas@feria.com', password: 'clave segura' });
    assertError(res, 409, 'DUPLICATE');
  });

  test('stand inexistente → 404 NOT_FOUND', async () => {
    const res = await api()
      .post('/api/stands/00000000-0000-4000-8000-000000000000/entrepreneurs')
      .set(bearer(org))
      .send({ name: 'Alguien', email: 'alguien@feria.com', password: 'clave segura' });
    assertError(res, 404, 'NOT_FOUND');
  });

  test('emprendedor → 403 FORBIDDEN', async () => {
    const res = await api()
      .post(`/api/stands/${stand.id}/entrepreneurs`)
      .set(bearer(emp))
      .send({ name: 'Alguien', email: 'alguien2@feria.com', password: 'clave segura' });
    assertError(res, 403, 'FORBIDDEN');
  });
});
