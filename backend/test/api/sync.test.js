import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { api, resetDatabase, closeDatabase, login, bearer, assertError, USERS, pool } from '../helpers.js';
import { parseRate, usdToBs } from '../../src/utils/money.js';

describe('Sync offline (/api/sync)', () => {
  let orgToken;
  let arepasToken;
  let artesaniaToken;
  let arepasStandId;
  let arepaQueso;
  let pastelito;
  let pulsera;
  let llavero;
  const RATE_STR = '939.3233';
  const RATE_E4 = parseRate(RATE_STR);

  beforeEach(async () => {
    await resetDatabase();
    orgToken = await login(USERS.org);
    arepasToken = await login(USERS.arepas);
    artesaniaToken = await login(USERS.artesania);

    const { rows: stands } = await pool.query('SELECT id, slug FROM stands');
    arepasStandId = stands.find((s) => s.slug === 'arepas-la-gocha').id;

    const { rows: products } = await pool.query('SELECT * FROM products');
    arepaQueso = products.find((p) => p.name === 'Arepa de queso'); // stock 20
    pastelito = products.find((p) => p.name === 'Pastelito de carne'); // stock 1
    pulsera = products.find((p) => p.name === 'Pulsera tejida'); // stock 0 (artesania)
    llavero = products.find((p) => p.name === 'Llavero de madera'); // stock 25 (artesania)
  });

  after(closeDatabase);

  describe('GET /api/sync/bootstrap', () => {
    it('devuelve snapshot del stand, tasa vigente, productos activos y refs del día', async () => {
      // Registrar una venta previa con pago móvil hoy (zona Caracas)
      const bsLlavero = usdToBs(300, RATE_E4);
      const todayIso = new Date().toISOString();
      await api()
        .post('/api/sales')
        .set(bearer(artesaniaToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: todayIso,
          items: [{ product_id: llavero.id, quantity: 1, unit_price_usd_cents: llavero.price_usd_cents }],
          payments: [
            {
              direction: 'IN',
              method: 'PAGO_MOVIL',
              currency: 'BS',
              amount_cents: bsLlavero,
              reference_code: '555666',
              bank_code: '0102',
            },
          ],
        });

      const res = await api().get('/api/sync/bootstrap').set(bearer(arepasToken));
      assert.equal(res.status, 200);
      assert.equal(res.body.rate_bs_per_usd, 939.3233);
      assert.equal(res.body.stand.id, arepasStandId);
      assert.equal(res.body.stand.slug, 'arepas-la-gocha');
      assert.equal(res.body.products.length, 4);
      assert.ok(res.body.recent_pago_movil_refs.includes('555666'));
      assert.ok('server_time' in res.body);
    });

    it('organizador → 403 FORBIDDEN; sin token → 401 UNAUTHORIZED', async () => {
      assertError(await api().get('/api/sync/bootstrap').set(bearer(orgToken)), 403, 'FORBIDDEN');
      assertError(await api().get('/api/sync/bootstrap'), 401, 'UNAUTHORIZED');
    });
  });

  describe('POST /api/sync/sales', () => {
    it('procesa un lote mixto: COMPLETED, ALREADY_SYNCED, CONFLICT_STOCK, CONFLICT_PAYMENT y REJECTED', async () => {
      // 1. Venta previa COMPLETED con pago móvil 123456 y una venta ya sincronizada
      const alreadyId = crypto.randomUUID();
      const bsArepa = usdToBs(350, RATE_E4);
      await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: alreadyId,
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:00:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [
            {
              direction: 'IN',
              method: 'PAGO_MOVIL',
              currency: 'BS',
              amount_cents: bsArepa,
              reference_code: '123456',
              bank_code: '0102',
            },
          ],
        });

      const completedId = crypto.randomUUID();
      const conflictStockId = crypto.randomUUID();
      const conflictPaymentId = crypto.randomUUID();
      const rejectedId = crypto.randomUUID();

      // Acepta precio antiguo (300 != 350) sin dar PRICE_CHANGED
      const bsOldPrice = usdToBs(300, RATE_E4);
      const bsPastelitos = usdToBs(150 * 2, RATE_E4);

      const res = await api()
        .post('/api/sync/sales')
        .set(bearer(arepasToken))
        .send({
          sales: [
            {
              client_sale_id: completedId,
              rate_applied: RATE_STR,
              sold_at: '2026-12-11T15:10:00.000Z',
              items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: 300 }],
              payments: [{ direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: bsOldPrice }],
            },
            {
              client_sale_id: alreadyId,
              rate_applied: RATE_STR,
              sold_at: '2026-12-11T15:00:00.000Z',
              items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: 350 }],
              payments: [{ direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: bsArepa }],
            },
            {
              client_sale_id: conflictStockId,
              rate_applied: RATE_STR,
              sold_at: '2026-12-11T15:12:00.000Z',
              items: [{ product_id: pastelito.id, quantity: 2, unit_price_usd_cents: 150 }],
              // Incluso si también trae pago móvil duplicado, gana CONFLICT_STOCK
              payments: [
                {
                  direction: 'IN',
                  method: 'PAGO_MOVIL',
                  currency: 'BS',
                  amount_cents: bsPastelitos,
                  reference_code: '123456',
                  bank_code: '0134',
                },
              ],
            },
            {
              client_sale_id: conflictPaymentId,
              rate_applied: RATE_STR,
              sold_at: '2026-12-11T15:15:00.000Z',
              items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: 350 }],
              payments: [
                {
                  direction: 'IN',
                  method: 'PAGO_MOVIL',
                  currency: 'BS',
                  amount_cents: bsArepa,
                  reference_code: '123456',
                  bank_code: '0134',
                },
              ],
            },
            {
              client_sale_id: rejectedId,
              rate_applied: '100.0000', // tasa inexistente
              sold_at: '2026-12-11T15:20:00.000Z',
              items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: 350 }],
              payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 350 }],
            },
          ],
        });

      assert.equal(res.status, 200);
      assert.equal(res.body.results.length, 5);

      const [r0, r1, r2, r3, r4] = res.body.results;
      assert.equal(r0.status, 'COMPLETED');
      assert.equal(r0.client_sale_id, completedId);
      assert.ok(r0.sale_id);

      assert.equal(r1.status, 'ALREADY_SYNCED');
      assert.equal(r1.client_sale_id, alreadyId);

      assert.equal(r2.status, 'CONFLICT_STOCK');
      assert.equal(r2.failed_items[0].product_id, pastelito.id);
      assert.equal(r2.failed_items[0].requested, 2);
      assert.equal(r2.failed_items[0].available, 1);

      assert.equal(r3.status, 'CONFLICT_PAYMENT');
      assert.match(r3.conflict_reason, /123456/);

      assert.equal(r4.status, 'REJECTED');
      assert.equal(r4.error.code, 'INVALID_RATE');
      assert.equal(r4.sale_id, undefined);

      // Stock: arepaQueso empezó en 20, 1 venta previa + 1 COMPLETED = 18 (CONFLICT_PAYMENT no descontó)
      const { rows: [quesoAfter] } = await pool.query('SELECT stock FROM products WHERE id = $1', [arepaQueso.id]);
      assert.equal(quesoAfter.stock, 18);
    });

    it('rechaza lote > 100 ventas → 400 VALIDATION_ERROR', async () => {
      const res = await api()
        .post('/api/sync/sales')
        .set(bearer(arepasToken))
        .send({ sales: new Array(101).fill({}) });
      assertError(res, 400, 'VALIDATION_ERROR');
    });

    it('organizador → 403 FORBIDDEN; sin token → 401 UNAUTHORIZED', async () => {
      assertError(await api().post('/api/sync/sales').set(bearer(orgToken)).send({ sales: [] }), 403, 'FORBIDDEN');
      assertError(await api().post('/api/sync/sales').send({ sales: [] }), 401, 'UNAUTHORIZED');
    });
  });
});
