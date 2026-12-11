import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TOLERANCE_BS_CENTS,
  METHOD_CURRENCY,
  parseRate,
  formatRate,
  usdToBs,
  bsToUsd,
  paymentToBs,
  computeTotals,
  checkPayments,
} from '../../src/utils/money.js';

describe('utils/money.js (contrato §2)', () => {
  it('parseRate y formatRate manejan hasta 4 decimales', () => {
    assert.equal(parseRate('52.5'), 525000);
    assert.equal(parseRate('52.5000'), 525000);
    assert.equal(parseRate(939.3233), 9393233);
    assert.equal(formatRate(525000), '52.5000');
    assert.equal(formatRate(9393233), '939.3233');
    assert.throws(() => parseRate('abc'));
    assert.throws(() => parseRate('12.34567'));
  });

  it('usdToBs y bsToUsd redondean half-up con enteros', () => {
    assert.equal(usdToBs(800, 525000), 42000);
    assert.equal(usdToBs(1, 50000), 5); // 0.01 * 5.0000 = 0.05 -> 5
    assert.equal(usdToBs(1, 55000), 6); // 0.01 * 5.5 = 0.055 -> 5.5 -> 6 (half-up)
    assert.equal(bsToUsd(42000, 525000), 800);
  });

  it('ejemplo verificable del contrato §2', () => {
    const rateE4 = parseRate('52.5000');
    const totals = computeTotals([{ quantity: 1, unit_price_usd_cents: 800 }], rateE4);
    assert.deepEqual(totals, { total_usd_cents: 800, total_bs_cents: 42000 });

    const payments = [
      { direction: 'IN', method: 'DIVISA_USD', currency: 'USD', amount_cents: 1000 },
      { direction: 'CHANGE', method: 'DIVISA_USD', currency: 'USD', amount_cents: 100 },
      { direction: 'CHANGE', method: 'EFECTIVO_BS', currency: 'BS', amount_cents: 5250 },
    ];
    const check = checkPayments(totals.total_bs_cents, payments, rateE4);
    assert.equal(check.in_bs, 52500);
    assert.equal(check.change_bs, 10500);
    assert.equal(check.net_bs, 42000);
    assert.equal(check.diff_bs, 0);
    assert.equal(check.ok, true);
  });

  it('respeta TOLERANCE_BS_CENTS = 100 y METHOD_CURRENCY', () => {
    assert.equal(TOLERANCE_BS_CENTS, 100);
    assert.deepEqual(METHOD_CURRENCY, {
      EFECTIVO_BS: 'BS',
      PAGO_MOVIL: 'BS',
      DIVISA_USD: 'USD',
    });
    assert.equal(paymentToBs({ currency: 'BS', amount_cents: 1500 }, 525000), 1500);
    assert.equal(
      checkPayments(10000, [{ direction: 'IN', currency: 'BS', amount_cents: 9900 }], 525000).ok,
      true,
    );
    assert.equal(
      checkPayments(10000, [{ direction: 'IN', currency: 'BS', amount_cents: 9899 }], 525000).ok,
      false,
    );
  });
});
