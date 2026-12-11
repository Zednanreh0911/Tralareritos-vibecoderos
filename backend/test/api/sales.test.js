import { describe, it, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { api, resetDatabase, closeDatabase, login, bearer, assertError, USERS, pool } from '../helpers.js';
import { parseRate, usdToBs } from '../../src/utils/money.js';

describe('Ventas (/api/sales)', () => {
  let orgToken;
  let arepasToken;
  let artesaniaToken;
  let arepasStandId;
  let artesaniaStandId;
  let arepaQueso;
  let pastelito;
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
    artesaniaStandId = stands.find((s) => s.slug === 'artesania-andina').id;

    const { rows: products } = await pool.query('SELECT * FROM products');
    arepaQueso = products.find((p) => p.name === 'Arepa de queso'); // $3.50, stock 20
    pastelito = products.find((p) => p.name === 'Pastelito de carne'); // $1.50, stock 1
    llavero = products.find((p) => p.name === 'Llavero de madera'); // $3.00, stock 25 (artesania)
  });

  after(closeDatabase);

  describe('POST /api/sales', () => {
    it('registra venta con vuelto mixto, descuenta stock y responde 201', async () => {
      // 2 x $3.50 = $7.00 (700 cents). Paga $10 USD, vuelto $2 USD + resto en Bs.
      const totalBs = usdToBs(700, RATE_E4);
      const inBs = usdToBs(1000, RATE_E4);
      const changeUsdBs = usdToBs(200, RATE_E4);
      const changeEfBs = inBs - totalBs - changeUsdBs;

      const clientSaleId = crypto.randomUUID();
      const res = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: clientSaleId,
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 2, unit_price_usd_cents: arepaQueso.price_usd_cents },
          ],
          payments: [
            { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 },
            { direction: 'CHANGE', method: 'DIVISA_USD', currency: 'USD', amount_cents: 200 },
            { direction: 'CHANGE', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: changeEfBs },
          ],
        });

      assert.equal(res.status, 201);
      assert.equal(res.body.already_existed, false);
      assert.equal(res.body.sale.client_sale_id, clientSaleId);
      assert.equal(res.body.sale.stand_id, arepasStandId);
      assert.equal(res.body.sale.stand_name, 'Arepas La Gocha');
      assert.equal(res.body.sale.total_usd_cents, 700);
      assert.equal(res.body.sale.total_bs_cents, totalBs);
      assert.equal(res.body.sale.status, 'COMPLETED');
      assert.equal(res.body.sale.items.length, 1);
      assert.equal(res.body.sale.items[0].product_name_snapshot, 'Arepa de queso');
      assert.equal(res.body.sale.payments.length, 3);
      assert.deepEqual(res.body.updated_stock, [{ product_id: arepaQueso.id, stock: 18 }]);
    });

    it('idempotencia: mismo client_sale_id responde 200 already_existed=true sin descontar stock', async () => {
      const totalBs = usdToBs(350, RATE_E4);
      const payload = {
        client_sale_id: crypto.randomUUID(),
        rate_applied: 939.3233, // también acepta número
        sold_at: '2026-12-11T15:30:00.000Z',
        items: [
          { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents },
        ],
        payments: [
          { direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: totalBs },
        ],
      };

      const first = await api().post('/api/sales').set(bearer(arepasToken)).send(payload);
      assert.equal(first.status, 201);
      assert.equal(first.body.already_existed, false);

      const second = await api().post('/api/sales').set(bearer(arepasToken)).send(payload);
      assert.equal(second.status, 200);
      assert.equal(second.body.already_existed, true);
      assert.equal(second.body.sale.id, first.body.sale.id);

      const { rows: [prod] } = await pool.query('SELECT stock FROM products WHERE id = $1', [arepaQueso.id]);
      assert.equal(prod.stock, 19);
    });

    it('422 INVALID_RATE si rate_applied no existe en exchange_rates', async () => {
      const res = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: '100.0000',
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents },
          ],
          payments: [
            { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 350 },
          ],
        });
      assertError(res, 422, 'INVALID_RATE');
    });

    it('409 PRICE_CHANGED si el precio enviado difiere del actual', async () => {
      const res = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: 300 },
          ],
          payments: [
            { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 300 },
          ],
        });
      assertError(res, 409, 'PRICE_CHANGED');
      assert.equal(res.body.details.sent_price_usd_cents, 300);
      assert.equal(res.body.details.current_price_usd_cents, 350);
    });

    it('422 PAYMENT_MISMATCH si los pagos no cuadran dentro de la tolerancia', async () => {
      const totalBs = usdToBs(350, RATE_E4);
      const res = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents },
          ],
          payments: [
            { direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: totalBs - 500 },
          ],
        });
      assertError(res, 422, 'PAYMENT_MISMATCH');
      assert.equal(res.body.details.total_bs_cents, totalBs);
      assert.equal(res.body.details.diff_bs, -500);
    });

    it('409 DUPLICATE_PAGO_MOVIL si la referencia ya fue usada en la feria', async () => {
      const bsArepas = usdToBs(350, RATE_E4);
      const first = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents },
          ],
          payments: [
            {
              direction: 'IN',
              method: 'PAGO_MOVIL',
              currency: 'BS',
              amount_cents: bsArepas,
              reference_code: '123456',
              bank_code: '0102',
            },
          ],
        });
      assert.equal(first.status, 201);

      const bsLlavero = usdToBs(300, RATE_E4);
      const second = await api()
        .post('/api/sales')
        .set(bearer(artesaniaToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:35:00.000Z',
          items: [
            { product_id: llavero.id, quantity: 1, unit_price_usd_cents: llavero.price_usd_cents },
          ],
          payments: [
            {
              direction: 'IN',
              method: 'PAGO_MOVIL',
              currency: 'BS',
              amount_cents: bsLlavero,
              reference_code: '123456',
              bank_code: '0134',
            },
          ],
        });
      assertError(second, 409, 'DUPLICATE_PAGO_MOVIL');
      assert.equal(second.body.details.reference_code, '123456');
      assert.equal(second.body.details.stand_name, 'Arepas La Gocha');
    });

    it('409 STOCK_INSUFICIENTE y hace rollback sin tocar otros ítems', async () => {
      const totalBs = usdToBs(350 + 150 * 2, RATE_E4);
      const res = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [
            { product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents },
            { product_id: pastelito.id, quantity: 2, unit_price_usd_cents: pastelito.price_usd_cents },
          ],
          payments: [
            { direction: 'IN', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: totalBs },
          ],
        });
      assertError(res, 409, 'STOCK_INSUFICIENTE');
      assert.equal(res.body.details.product_id, pastelito.id);
      assert.equal(res.body.details.requested, 2);
      assert.equal(res.body.details.available, 1);

      const { rows: [quesoAfter] } = await pool.query('SELECT stock FROM products WHERE id = $1', [arepaQueso.id]);
      assert.equal(quesoAfter.stock, 20);
    });

    it('rechaza organizador (403), producto de otro stand (403) y errores de validación (400)', async () => {
      const orgRes = await api()
        .post('/api/sales')
        .set(bearer(orgToken))
        .send({});
      assertError(orgRes, 403, 'FORBIDDEN');

      const otherStand = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [{ product_id: llavero.id, quantity: 1, unit_price_usd_cents: llavero.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 300 }],
        });
      assertError(otherStand, 403, 'FORBIDDEN');

      const badCurrency = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'BS', amount_cents: 1000 }],
        });
      assertError(badCurrency, 400, 'VALIDATION_ERROR');

      const missingRef = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'PAGO_MOVIL', currency: 'BS', amount_cents: 1000, bank_code: '0102' }],
        });
      assertError(missingRef, 400, 'VALIDATION_ERROR');

      const missingBank = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'PAGO_MOVIL', currency: 'BS', amount_cents: 1000, reference_code: '987654' }],
        });
      assertError(missingBank, 400, 'VALIDATION_ERROR');

      const invalidBank = await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T15:30:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'PAGO_MOVIL', currency: 'BS', amount_cents: 1000, reference_code: '987654', bank_code: '9999' }],
        });
      assertError(invalidBank, 400, 'VALIDATION_ERROR');
    });
  });

  describe('GET /api/payments/banks', () => {
    it('es público y devuelve la lista oficial de bancos nacionales', async () => {
      const res = await api().get('/api/payments/banks');
      assert.equal(res.status, 200);
      assert.equal(res.body.banks.length, 27);
      assert.deepEqual(res.body.banks[0], { code: '0102', name: 'Banco de Venezuela' });
    });
  });

  describe('GET /api/sales', () => {
    it('filtra por stand, fecha en America/Caracas y ordena por sold_at DESC', async () => {
      // Venta 1 en Arepas: 2026-12-11T23:00:00-04:00 = 2026-12-12T03:00:00.000Z (día 11 en Caracas)
      await api()
        .post('/api/sales')
        .set(bearer(arepasToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-12T03:00:00.000Z',
          items: [{ product_id: arepaQueso.id, quantity: 1, unit_price_usd_cents: arepaQueso.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 350 }],
        });

      // Venta 2 en Artesanía: 2026-12-11T14:00:00.000Z (día 11 en Caracas)
      await api()
        .post('/api/sales')
        .set(bearer(artesaniaToken))
        .send({
          client_sale_id: crypto.randomUUID(),
          rate_applied: RATE_STR,
          sold_at: '2026-12-11T14:00:00.000Z',
          items: [{ product_id: llavero.id, quantity: 1, unit_price_usd_cents: llavero.price_usd_cents }],
          payments: [{ direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 300 }],
        });

      // Emprendedor solo ve las suyas
      const arepasList = await api()
        .get(`/api/sales?stand_id=${artesaniaStandId}`)
        .set(bearer(arepasToken));
      assert.equal(arepasList.status, 200);
      assert.equal(arepasList.body.sales.length, 1);
      assert.equal(arepasList.body.sales[0].stand_id, arepasStandId);

      // Organizador ve todas ordenadas DESC por sold_at
      const orgAll = await api().get('/api/sales?date=2026-12-11').set(bearer(orgToken));
      assert.equal(orgAll.status, 200);
      assert.equal(orgAll.body.sales.length, 2);
      assert.equal(orgAll.body.sales[0].stand_id, arepasStandId); // 2026-12-12T03:00Z > 2026-12-11T14:00Z

      // En UTC sería día 12, pero en Caracas fue día 11 -> día 12 debe dar 0
      const orgDay12 = await api().get('/api/sales?date=2026-12-12').set(bearer(orgToken));
      assert.equal(orgDay12.body.sales.length, 0);

      // Organizador filtrando por stand_id
      const orgFiltered = await api()
        .get(`/api/sales?stand_id=${artesaniaStandId}&status=COMPLETED`)
        .set(bearer(orgToken));
      assert.equal(orgFiltered.body.sales.length, 1);
      assert.equal(orgFiltered.body.sales[0].stand_id, artesaniaStandId);
    });

    it('sin token → 401 UNAUTHORIZED', async () => {
      const res = await api().get('/api/sales');
      assertError(res, 401, 'UNAUTHORIZED');
    });
  });
});
