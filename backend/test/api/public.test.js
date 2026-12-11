import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDatabase, closeDatabase, assertError, pool } from '../helpers.js';
import { parseRate, usdToBs } from '../../src/utils/money.js';

describe('Catálogo público QR (/api/public)', () => {
  beforeEach(resetDatabase);
  after(closeDatabase);

  it('GET /api/public/stands/:slug/catalog devuelve stand, tasa y productos activos con price_bs_cents e in_stock', async () => {
    const res = await api().get('/api/public/stands/artesania-andina/catalog');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.stand, {
      name: 'Artesanía Andina',
      slug: 'artesania-andina',
      description: 'Artesanía tachirense hecha a mano',
    });
    assert.equal(res.body.rate_bs_per_usd, 939.3233);
    assert.equal(res.body.products.length, 4);

    const rateE4 = parseRate('939.3233');
    const pulsera = res.body.products.find((p) => p.name === 'Pulsera tejida');
    assert.equal(pulsera.stock, 0);
    assert.equal(pulsera.in_stock, false);
    assert.equal(pulsera.price_bs_cents, usdToBs(pulsera.price_usd_cents, rateE4));

    const llavero = res.body.products.find((p) => p.name === 'Llavero de madera');
    assert.equal(llavero.in_stock, true);
  });

  it('oculta productos inactivos y stands inactivos', async () => {
    await pool.query("UPDATE products SET active = FALSE WHERE name = 'Pulsera tejida'");
    const res = await api().get('/api/public/stands/artesania-andina/catalog');
    assert.equal(res.status, 200);
    assert.equal(res.body.products.length, 3);

    await pool.query("UPDATE stands SET active = FALSE WHERE slug = 'artesania-andina'");
    const inactiveStand = await api().get('/api/public/stands/artesania-andina/catalog');
    assertError(inactiveStand, 404, 'STAND_NOT_FOUND');
  });

  it('slug inexistente → 404 STAND_NOT_FOUND', async () => {
    const res = await api().get('/api/public/stands/no-existe/catalog');
    assertError(res, 404, 'STAND_NOT_FOUND');
  });

  it('GET /api/public/catalog devuelve catálogo completo de stands activos', async () => {
    const res = await api().get('/api/public/catalog');
    assert.equal(res.status, 200);
    assert.equal(res.body.rate_bs_per_usd, 939.3233);
    assert.equal(res.body.stands.length, 2);
  });
});
