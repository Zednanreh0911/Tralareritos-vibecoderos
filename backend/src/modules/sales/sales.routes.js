import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/role.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';
import {
  METHOD_CURRENCY,
  parseRate,
  formatRate,
  computeTotals,
  checkPayments,
} from '../../utils/money.js';
import { isValidBankCode } from '../../utils/banks.js';

const router = Router();
router.use(requireAuth);

const itemSchema = z.object({
  product_id: z.uuid(),
  quantity: z.number().int().positive(),
  unit_price_usd_cents: z.number().int().min(0),
});

const paymentSchema = z.object({
  direction: z.enum(['IN', 'CHANGE']),
  method: z.enum(['EFECTIVO_BS', 'PAGO_MOVIL', 'DIVISA_USD']),
  currency: z.enum(['USD', 'BS']),
  amount_cents: z.number().int().positive(),
  reference_code: z.string().trim().nullish(),
  bank_code: z.string().trim().nullish(),
}).superRefine((p, ctx) => {
  if (METHOD_CURRENCY[p.method] !== p.currency) {
    ctx.addIssue({
      code: 'custom',
      path: ['currency'],
      message: `${p.method} requiere moneda ${METHOD_CURRENCY[p.method]}`,
    });
  }
  if (p.bank_code != null && p.bank_code !== '' && !isValidBankCode(p.bank_code)) {
    ctx.addIssue({
      code: 'custom',
      path: ['bank_code'],
      message: 'Código de banco nacional no válido',
    });
  }
  if (p.method === 'PAGO_MOVIL' && p.direction === 'IN') {
    if (!p.reference_code || !/^\d{4,20}$/.test(p.reference_code)) {
      ctx.addIssue({
        code: 'custom',
        path: ['reference_code'],
        message: 'Referencia de pago móvil obligatoria (4 a 20 dígitos)',
      });
    }
    if (!p.bank_code || !isValidBankCode(p.bank_code)) {
      ctx.addIssue({
        code: 'custom',
        path: ['bank_code'],
        message: 'Código de banco obligatorio para Pago Móvil',
      });
    }
  }
});

export const createSaleSchema = z.object({
  client_sale_id: z.uuid(),
  rate_applied: z.union([z.string(), z.number()]),
  sold_at: z.iso.datetime({ offset: true }),
  items: z.array(itemSchema).min(1),
  payments: z.array(paymentSchema).min(1),
}).superRefine((s, ctx) => {
  const seen = new Set();
  for (let i = 0; i < s.items.length; i += 1) {
    const pid = s.items[i].product_id;
    if (seen.has(pid)) {
      ctx.addIssue({
        code: 'custom',
        path: ['items', i, 'product_id'],
        message: 'No se puede repetir product_id en items',
      });
    }
    seen.add(pid);
  }
  if (!s.payments.some((p) => p.direction === 'IN')) {
    ctx.addIssue({
      code: 'custom',
      path: ['payments'],
      message: 'Debe incluir al menos un pago con direction IN',
    });
  }
});

const SALE_SELECT = `
  SELECT
    s.id, s.client_sale_id, s.stand_id, st.name AS stand_name,
    s.seller_id, u.name AS seller_name, s.rate_applied,
    s.total_usd_cents, s.total_bs_cents, s.status, s.conflict_reason,
    s.sold_at, s.synced_at,
    COALESCE((
      SELECT json_agg(json_build_object(
        'product_id', si.product_id,
        'product_name_snapshot', si.product_name_snapshot,
        'quantity', si.quantity,
        'unit_price_usd_cents', si.unit_price_usd_cents
      ) ORDER BY si.id)
      FROM sale_items si WHERE si.sale_id = s.id
    ), '[]') AS items,
    COALESCE((
      SELECT json_agg(json_build_object(
        'direction', sp.direction,
        'method', sp.method,
        'currency', sp.currency,
        'amount_cents', sp.amount_cents,
        'reference_code', sp.reference_code,
        'bank_code', sp.bank_code
      ) ORDER BY sp.created_at, sp.id)
      FROM sale_payments sp WHERE sp.sale_id = s.id
    ), '[]') AS payments
  FROM sales s
  JOIN stands st ON st.id = s.stand_id
  JOIN users u ON u.id = s.seller_id`;

async function fetchSaleById(db, saleId) {
  const { rows: [sale] } = await db.query(`${SALE_SELECT} WHERE s.id = $1`, [saleId]);
  return sale;
}

// POST /api/sales
router.post('/', requireRole('emprendedor'), async (req, res) => {
  const body = parse(createSaleSchema, req.body);

  let rateE4;
  try {
    rateE4 = parseRate(body.rate_applied);
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tasa inválida', [
      { path: 'rate_applied', message: 'Formato de tasa inválido' },
    ]);
  }
  if (rateE4 <= 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Tasa inválida', [
      { path: 'rate_applied', message: 'Debe ser mayor a 0' },
    ]);
  }
  const rateStr = formatRate(rateE4);

  const result = await withTransaction(async (db) => {
    // 1. Idempotencia por client_sale_id
    const { rows: [existing] } = await db.query(
      'SELECT id FROM sales WHERE client_sale_id = $1',
      [body.client_sale_id],
    );
    if (existing) {
      const sale = await fetchSaleById(db, existing.id);
      return { status: 200, body: { sale, already_existed: true, updated_stock: [] } };
    }

    // 2. Validar rate_applied en exchange_rates
    const { rows: [rateRow] } = await db.query(
      'SELECT 1 FROM exchange_rates WHERE rate_bs_per_usd = $1 LIMIT 1',
      [rateStr],
    );
    if (!rateRow) {
      throw new AppError(422, 'INVALID_RATE', 'La tasa aplicada no existe en exchange_rates');
    }

    // 3. Bloquear productos ordenados por product_id y validar existencia, dueño y precio
    const sortedItems = [...body.items].sort((a, b) => a.product_id.localeCompare(b.product_id));
    const productIds = sortedItems.map((it) => it.product_id);

    const { rows: productRows } = await db.query(
      `SELECT id, stand_id, name, price_usd_cents, stock, active
       FROM products
       WHERE id = ANY($1::uuid[])
       ORDER BY id
       FOR UPDATE`,
      [productIds],
    );
    const productMap = new Map(productRows.map((p) => [p.id, p]));

    for (const item of sortedItems) {
      const product = productMap.get(item.product_id);
      if (!product || !product.active) {
        throw AppError.notFound('Producto no encontrado');
      }
      if (product.stand_id !== req.user.stand_id) {
        throw AppError.forbidden('No puedes vender productos de otro stand');
      }
      if (item.unit_price_usd_cents !== product.price_usd_cents) {
        throw AppError.conflict('PRICE_CHANGED', `El precio de ${product.name} cambió`, {
          product_id: product.id,
          sent_price_usd_cents: item.unit_price_usd_cents,
          current_price_usd_cents: product.price_usd_cents,
        });
      }
    }

    // 4. Calcular totales y validar cuadre de pagos
    const { total_usd_cents, total_bs_cents } = computeTotals(sortedItems, rateE4);
    const check = checkPayments(total_bs_cents, body.payments, rateE4);
    if (!check.ok) {
      throw new AppError(422, 'PAYMENT_MISMATCH', 'Los pagos no cuadran con el total', {
        total_bs_cents,
        net_bs: check.net_bs,
        diff_bs: check.diff_bs,
      });
    }

    // 5. Validar pago móvil duplicado (IN)
    const pagoMovilRefs = body.payments
      .filter((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN')
      .map((p) => p.reference_code);

    if (pagoMovilRefs.length > 0) {
      const uniqueRefs = new Set(pagoMovilRefs);
      if (uniqueRefs.size !== pagoMovilRefs.length) {
        const dupRef = pagoMovilRefs.find((r, idx) => pagoMovilRefs.indexOf(r) !== idx);
        throw AppError.conflict('DUPLICATE_PAGO_MOVIL', `Referencia #${dupRef} repetida en la venta`, {
          reference_code: dupRef,
        });
      }

      const { rows: [dup] } = await db.query(
        `SELECT sp.reference_code, s.id AS sale_id, st.name AS stand_name, s.sold_at AS used_at
         FROM sale_payments sp
         JOIN sales s ON s.id = sp.sale_id
         JOIN stands st ON st.id = s.stand_id
         WHERE sp.method = 'PAGO_MOVIL'
           AND sp.direction = 'IN'
           AND sp.reference_code = ANY($1::text[])
           AND s.status = 'COMPLETED'
         LIMIT 1`,
        [pagoMovilRefs],
      );
      if (dup) {
        throw AppError.conflict(
          'DUPLICATE_PAGO_MOVIL',
          `Referencia #${dup.reference_code} ya registrada`,
          {
            reference_code: dup.reference_code,
            sale_id: dup.sale_id,
            stand_name: dup.stand_name,
            used_at: dup.used_at,
          },
        );
      }
    }

    // 6. Descontar stock atómicamente (ordenados por product_id)
    const updatedStock = [];
    for (const item of sortedItems) {
      const product = productMap.get(item.product_id);
      const { rows: [updated] } = await db.query(
        `UPDATE products
         SET stock = stock - $2, updated_at = NOW()
         WHERE id = $1 AND stock >= $2
         RETURNING id AS product_id, stock`,
        [item.product_id, item.quantity],
      );
      if (!updated) {
        throw AppError.conflict('STOCK_INSUFICIENTE', `Stock insuficiente para ${product.name}`, {
          product_id: product.id,
          product_name: product.name,
          requested: item.quantity,
          available: product.stock,
        });
      }
      updatedStock.push(updated);
    }

    // 7. Insertar sales, sale_items y sale_payments
    const { rows: [insertedSale] } = await db.query(
      `INSERT INTO sales (
         client_sale_id, stand_id, seller_id, rate_applied,
         total_usd_cents, total_bs_cents, status, sold_at
       ) VALUES ($1, $2, $3, $4, $5, $6, 'COMPLETED', $7)
       RETURNING id`,
      [
        body.client_sale_id,
        req.user.stand_id,
        req.user.id,
        rateStr,
        total_usd_cents,
        total_bs_cents,
        body.sold_at,
      ],
    );

    for (const item of sortedItems) {
      const product = productMap.get(item.product_id);
      await db.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name_snapshot, quantity, unit_price_usd_cents)
         VALUES ($1, $2, $3, $4, $5)`,
        [insertedSale.id, item.product_id, product.name, item.quantity, item.unit_price_usd_cents],
      );
    }

    for (const p of body.payments) {
      await db.query(
        `INSERT INTO sale_payments (sale_id, direction, method, currency, amount_cents, reference_code, bank_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          insertedSale.id,
          p.direction,
          p.method,
          p.currency,
          p.amount_cents,
          p.reference_code ?? null,
          p.bank_code ?? null,
        ],
      );
    }

    const sale = await fetchSaleById(db, insertedSale.id);
    return { status: 201, body: { sale, already_existed: false, updated_stock: updatedStock } };
  });

  res.status(result.status).json(result.body);
});

const listQuerySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Formato YYYY-MM-DD').optional(),
  stand_id: z.uuid().optional(),
  status: z.enum(['COMPLETED', 'CONFLICT_STOCK', 'CONFLICT_PAYMENT']).optional(),
});

// GET /api/sales?date=YYYY-MM-DD&stand_id=uuid&status=
router.get('/', async (req, res) => {
  const q = parse(listQuerySchema, req.query);

  const conditions = [];
  const params = [];

  if (req.user.role === 'emprendedor') {
    params.push(req.user.stand_id);
    conditions.push(`s.stand_id = $${params.length}`);
  } else if (q.stand_id) {
    params.push(q.stand_id);
    conditions.push(`s.stand_id = $${params.length}`);
  }

  if (q.date) {
    params.push(q.date);
    conditions.push(`(s.sold_at AT TIME ZONE 'America/Caracas')::date = $${params.length}::date`);
  }

  if (q.status) {
    params.push(q.status);
    conditions.push(`s.status = $${params.length}`);
  }

  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows } = await query(`${SALE_SELECT} ${where} ORDER BY s.sold_at DESC`, params);
  res.json({ sales: rows });
});

export default router;
