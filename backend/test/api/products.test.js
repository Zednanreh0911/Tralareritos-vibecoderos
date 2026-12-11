import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDatabase, closeDatabase, login, bearer, assertError, USERS, pool } from '../helpers.js';

describe('CRUD de productos (/api/products)', () => {
  let orgToken;
  let arepasToken;
  let artesaniaToken;
  let arepasStandId;
  let artesaniaStandId;

  beforeEach(async () => {
    await resetDatabase();
    orgToken = await login(USERS.org);
    arepasToken = await login(USERS.arepas);
    artesaniaToken = await login(USERS.artesania);
    const { rows } = await pool.query('SELECT id, slug FROM stands');
    arepasStandId = rows.find((s) => s.slug === 'arepas-la-gocha').id;
    artesaniaStandId = rows.find((s) => s.slug === 'artesania-andina').id;
  });

  after(closeDatabase);

  describe('GET /api/products', () => {
    it('emprendedor solo ve los productos activos de su stand (ignora stand_id)', async () => {
      const res = await api()
        .get(`/api/products?stand_id=${artesaniaStandId}`)
        .set(bearer(arepasToken));
      assert.equal(res.status, 200);
      assert.equal(res.body.products.length, 4);
      assert.ok(res.body.products.every((p) => p.stand_id === arepasStandId));
      assert.ok('updated_at' in res.body.products[0]);
    });

    it('organizador debe enviar stand_id y puede listar de cualquier stand', async () => {
      const missing = await api().get('/api/products').set(bearer(orgToken));
      assertError(missing, 400, 'VALIDATION_ERROR');

      const res = await api()
        .get(`/api/products?stand_id=${artesaniaStandId}`)
        .set(bearer(orgToken));
      assert.equal(res.status, 200);
      assert.equal(res.body.products.length, 4);
      assert.ok(res.body.products.every((p) => p.stand_id === artesaniaStandId));
    });

    it('include_inactive=true incluye productos desactivados', async () => {
      const { body: { products } } = await api().get('/api/products').set(bearer(arepasToken));
      await api().delete(`/api/products/${products[0].id}`).set(bearer(arepasToken));

      const onlyActive = await api().get('/api/products').set(bearer(arepasToken));
      assert.equal(onlyActive.body.products.length, 3);

      const withInactive = await api()
        .get('/api/products?include_inactive=true')
        .set(bearer(arepasToken));
      assert.equal(withInactive.body.products.length, 4);
      const deleted = withInactive.body.products.find((p) => p.id === products[0].id);
      assert.equal(deleted.active, false);
    });

    it('sin token → 401 UNAUTHORIZED', async () => {
      const res = await api().get('/api/products');
      assertError(res, 401, 'UNAUTHORIZED');
    });
  });

  describe('POST /api/products', () => {
    it('emprendedor crea producto en su stand (ignora stand_id ajeno)', async () => {
      const res = await api()
        .post('/api/products')
        .set(bearer(arepasToken))
        .send({
          stand_id: artesaniaStandId,
          name: 'Malta Polar',
          description: 'Lata 355 ml',
          price_usd_cents: 175,
          stock: 10,
        });
      assert.equal(res.status, 201);
      assert.equal(res.body.product.stand_id, arepasStandId);
      assert.equal(res.body.product.name, 'Malta Polar');
      assert.equal(res.body.product.price_usd_cents, 175);
      assert.equal(res.body.product.stock, 10);
      assert.equal(res.body.product.active, true);
    });

    it('organizador crea producto indicando stand_id', async () => {
      const res = await api()
        .post('/api/products')
        .set(bearer(orgToken))
        .send({
          stand_id: artesaniaStandId,
          name: 'Sombrero de paja',
          price_usd_cents: 1200,
          stock: 5,
        });
      assert.equal(res.status, 201);
      assert.equal(res.body.product.stand_id, artesaniaStandId);
      assert.equal(res.body.product.description, null);
    });

    it('organizador sin stand_id → 400 VALIDATION_ERROR; stand inexistente → 404', async () => {
      const missing = await api()
        .post('/api/products')
        .set(bearer(orgToken))
        .send({ name: 'Algo', price_usd_cents: 100, stock: 1 });
      assertError(missing, 400, 'VALIDATION_ERROR');

      const notFound = await api()
        .post('/api/products')
        .set(bearer(orgToken))
        .send({
          stand_id: '00000000-0000-0000-0000-000000000000',
          name: 'Algo',
          price_usd_cents: 100,
          stock: 1,
        });
      assertError(notFound, 404, 'NOT_FOUND');
    });

    it('rechaza precio negativo o stock negativo → 400 VALIDATION_ERROR', async () => {
      const res = await api()
        .post('/api/products')
        .set(bearer(arepasToken))
        .send({ name: 'Malo', price_usd_cents: -10, stock: 1 });
      assertError(res, 400, 'VALIDATION_ERROR');
    });
  });

  describe('PATCH /api/products/:id y DELETE /api/products/:id', () => {
    it('emprendedor actualiza y hace soft delete de su producto', async () => {
      const { body: { products } } = await api().get('/api/products').set(bearer(arepasToken));
      const target = products[0];

      const patched = await api()
        .patch(`/api/products/${target.id}`)
        .set(bearer(arepasToken))
        .send({ price_usd_cents: 400, stock: 15, description: null });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.product.price_usd_cents, 400);
      assert.equal(patched.body.product.stock, 15);
      assert.equal(patched.body.product.description, null);

      const del = await api().delete(`/api/products/${target.id}`).set(bearer(arepasToken));
      assert.equal(del.status, 204);
      assert.equal(del.text, '');
    });

    it('emprendedor no puede modificar ni borrar producto de otro stand → 403 FORBIDDEN', async () => {
      const { body: { products } } = await api().get('/api/products').set(bearer(arepasToken));
      const arepaId = products[0].id;

      const patchRes = await api()
        .patch(`/api/products/${arepaId}`)
        .set(bearer(artesaniaToken))
        .send({ stock: 99 });
      assertError(patchRes, 403, 'FORBIDDEN');

      const delRes = await api()
        .delete(`/api/products/${arepaId}`)
        .set(bearer(artesaniaToken));
      assertError(delRes, 403, 'FORBIDDEN');
    });

    it('organizador puede modificar producto de cualquier stand', async () => {
      const { body: { products } } = await api().get('/api/products').set(bearer(arepasToken));
      const res = await api()
        .patch(`/api/products/${products[0].id}`)
        .set(bearer(orgToken))
        .send({ active: false });
      assert.equal(res.status, 200);
      assert.equal(res.body.product.active, false);
    });

    it('UUID inexistente → 404 NOT_FOUND; cuerpo vacío → 400 VALIDATION_ERROR', async () => {
      const notFound = await api()
        .patch('/api/products/00000000-0000-0000-0000-000000000000')
        .set(bearer(arepasToken))
        .send({ stock: 1 });
      assertError(notFound, 404, 'NOT_FOUND');

      const { body: { products } } = await api().get('/api/products').set(bearer(arepasToken));
      const empty = await api()
        .patch(`/api/products/${products[0].id}`)
        .set(bearer(arepasToken))
        .send({});
      assertError(empty, 400, 'VALIDATION_ERROR');
    });
  });
});
