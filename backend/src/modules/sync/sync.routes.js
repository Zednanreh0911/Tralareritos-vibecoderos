import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/role.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';
import { parseRate, formatRate, computeTotals, checkPayments } from '../../utils/money.js';
import { createSaleSchema } from '../sales/sales.routes.js';

const router = Router();
router.use(requireAuth, requireRole('emprendedor'));

// GET /api/sync/bootstrap
router.get('/bootstrap', async (req, res) => {
  const { rows: [rateRow] } = await query(
    'SELECT rate_bs_per_usd FROM exchange_rates ORDER BY created_at DESC, id DESC LIMIT 1',
  );
  if (!rateRow) throw AppError.notFound('No hay tasa configurada');

  const { rows: [stand] } = await query(
    'SELECT id, name, slug FROM stands WHERE id = $1',
    [req.user.stand_id],
  );
  if (!stand) throw AppError.notFound('Stand no encontrado');

  const { rows: products } = await query(
    `SELECT id, stand_id, name, description, price_usd_cents, stock, active, updated_at
     FROM products
     WHERE stand_id = $1 AND active = TRUE
     ORDER BY name`,
    [req.user.stand_id],
  );

  const { rows: refRows } = await query(
    `SELECT DISTINCT sp.reference_code
     FROM sale_payments sp
     JOIN sales s ON s.id = sp.sale_id
     WHERE sp.method = 'PAGO_MOVIL'
       AND sp.direction = 'IN'
       AND sp.reference_code IS NOT NULL
       AND s.status = 'COMPLETED'
       AND (s.sold_at AT TIME ZONE 'America/Caracas')::date = (NOW() AT TIME ZONE 'America/Caracas')::date
     ORDER BY sp.reference_code`,
  );

  res.json({
    server_time: new Date().toISOString(),
    rate_bs_per_usd: Number(rateRow.rate_bs_per_usd),
    stand,
    products,
    recent_pago_movil_refs: refRows.map((r) => r.reference_code),
  });
});

const syncBatchSchema = z.object({
  sales: z.array(z.any()).max(100, 'Máximo 100 ventas por lote'),
});

function rejected(clientSaleId, code, error, details = null) {
  return {
    client_sale_id: clientSaleId ?? null,
    status: 'REJECTED',
    error: { error, code, details },
  };
}

async function insertSaleHeaderAndItems(db, {
  clientSaleId, standId, sellerId, rateStr, totalUsd, totalBs, status, conflictReason, soldAt, sortedItems, productMap,
}) {
  const { rows: [inserted] } = await db.query(
    `INSERT INTO sales (
       client_sale_id, stand_id, seller_id, rate_applied,
       total_usd_cents, total_bs_cents, status, conflict_reason, sold_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [clientSaleId, standId, sellerId, rateStr, totalUsd, totalBs, status, conflictReason, soldAt],
  );

  for (const item of sortedItems) {
    const product = productMap.get(item.product_id);
    await db.query(
      `INSERT INTO sale_items (sale_id, product_id, product_name_snapshot, quantity, unit_price_usd_cents)
       VALUES ($1, $2, $3, $4, $5)`,
      [inserted.id, item.product_id, product.name, item.quantity, item.unit_price_usd_cents],
    );
  }

  return inserted.id;
}

async function processOfflineSale(rawSale, user) {
  const rawId = typeof rawSale?.client_sale_id === 'string' ? rawSale.client_sale_id : null;

  const parsed = createSaleSchema.safeParse(rawSale);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    return rejected(rawId, 'VALIDATION_ERROR', 'Datos inválidos', issues);
  }
  const body = parsed.data;

  let rateE4;
  try {
    rateE4 = parseRate(body.rate_applied);
  } catch {
    return rejected(body.client_sale_id, 'VALIDATION_ERROR', 'Tasa inválida', [
      { path: 'rate_applied', message: 'Formato de tasa inválido' },
    ]);
  }
  if (rateE4 <= 0) {
    return rejected(body.client_sale_id, 'VALIDATION_ERROR', 'Tasa inválida', [
      { path: 'rate_applied', message: 'Debe ser mayor a 0' },
    ]);
  }
  const rateStr = formatRate(rateE4);

  return withTransaction(async (db) => {
    // 1. Idempotencia
    const { rows: [existing] } = await db.query(
      'SELECT id FROM sales WHERE client_sale_id = $1',
      [body.client_sale_id],
    );
    if (existing) {
      return {
        client_sale_id: body.client_sale_id,
        status: 'ALREADY_SYNCED',
        sale_id: existing.id,
      };
    }

    // 2. Validar que la tasa exista en exchange_rates
    const { rows: [rateRow] } = await db.query(
      'SELECT 1 FROM exchange_rates WHERE rate_bs_per_usd = $1 LIMIT 1',
      [rateStr],
    );
    if (!rateRow) {
      return rejected(body.client_sale_id, 'INVALID_RATE', 'La tasa aplicada no existe en exchange_rates');
    }

    // 3. Bloquear productos ordenados por product_id (sin PRICE_CHANGED en sync)
    const sortedItems = [...body.items].sort((a, b) => a.product_id.localeCompare(b.product_id));
    const productIds = sortedItems.map((it) => it.product_id);

    const { rows: productRows } = await db.query(
      `SELECT id, stand_id, name, stock
       FROM products
       WHERE id = ANY($1::uuid[])
       ORDER BY id
       FOR UPDATE`,
      [productIds],
    );
    const productMap = new Map(productRows.map((p) => [p.id, p]));

    for (const item of sortedItems) {
      const product = productMap.get(item.product_id);
      if (!product) {
        return rejected(body.client_sale_id, 'NOT_FOUND', 'Producto no encontrado');
      }
      if (product.stand_id !== user.stand_id) {
        return rejected(body.client_sale_id, 'FORBIDDEN', 'No puedes sincronizar productos de otro stand');
      }
    }

    // 4. Calcular totales y validar cuadre de pagos
    const { total_usd_cents, total_bs_cents } = computeTotals(sortedItems, rateE4);
    const check = checkPayments(total_bs_cents, body.payments, rateE4);
    if (!check.ok) {
      return rejected(body.client_sale_id, 'PAYMENT_MISMATCH', 'Los pagos no cuadran con el total', {
        total_bs_cents,
        net_bs: check.net_bs,
        diff_bs: check.diff_bs,
      });
    }

    // 5. Verificar stock (en conflicto de stock vs pago, gana CONFLICT_STOCK)
    const failedItems = [];
    for (const item of sortedItems) {
      const product = productMap.get(item.product_id);
      if (product.stock < item.quantity) {
        failedItems.push({
          product_id: product.id,
          product_name: product.name,
          requested: item.quantity,
          available: product.stock,
        });
      }
    }

    if (failedItems.length > 0) {
      const conflictReason = `${failedItems.map((f) => f.product_name).join(', ')} sin stock suficiente al sincronizar`;
      const saleId = await insertSaleHeaderAndItems(db, {
        clientSaleId: body.client_sale_id,
        standId: user.stand_id,
        sellerId: user.id,
        rateStr,
        totalUsd: total_usd_cents,
        totalBs: total_bs_cents,
        status: 'CONFLICT_STOCK',
        conflictReason,
        soldAt: body.sold_at,
        sortedItems,
        productMap,
      });
      return {
        client_sale_id: body.client_sale_id,
        status: 'CONFLICT_STOCK',
        sale_id: saleId,
        conflict_reason: conflictReason,
        failed_items: failedItems,
      };
    }

    // 6. Verificar pago móvil duplicado (IN)
    const pagoMovilRefs = body.payments
      .filter((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN')
      .map((p) => p.reference_code);

    if (pagoMovilRefs.length > 0) {
      let dupRef = null;
      const uniqueRefs = new Set(pagoMovilRefs);
      if (uniqueRefs.size !== pagoMovilRefs.length) {
        dupRef = pagoMovilRefs.find((r, idx) => pagoMovilRefs.indexOf(r) !== idx);
      } else {
        const { rows: [dup] } = await db.query(
          `SELECT sp.reference_code
           FROM sale_payments sp
           JOIN sales s ON s.id = sp.sale_id
           WHERE sp.method = 'PAGO_MOVIL'
             AND sp.direction = 'IN'
             AND sp.reference_code = ANY($1::text[])
             AND s.status = 'COMPLETED'
           LIMIT 1`,
          [pagoMovilRefs],
        );
        if (dup) dupRef = dup.reference_code;
      }

      if (dupRef) {
        const conflictReason = `Referencia #${dupRef} ya registrada en otra venta`;
        const saleId = await insertSaleHeaderAndItems(db, {
          clientSaleId: body.client_sale_id,
          standId: user.stand_id,
          sellerId: user.id,
          rateStr,
          totalUsd: total_usd_cents,
          totalBs: total_bs_cents,
          status: 'CONFLICT_PAYMENT',
          conflictReason,
          soldAt: body.sold_at,
          sortedItems,
          productMap,
        });
        return {
          client_sale_id: body.client_sale_id,
          status: 'CONFLICT_PAYMENT',
          sale_id: saleId,
          conflict_reason: conflictReason,
        };
      }
    }

    // 7. Descontar stock y guardar venta COMPLETED con sus pagos
    for (const item of sortedItems) {
      await db.query(
        'UPDATE products SET stock = stock - $2, updated_at = NOW() WHERE id = $1',
        [item.product_id, item.quantity],
      );
    }

    const saleId = await insertSaleHeaderAndItems(db, {
      clientSaleId: body.client_sale_id,
      standId: user.stand_id,
      sellerId: user.id,
      rateStr,
      totalUsd: total_usd_cents,
      totalBs: total_bs_cents,
      status: 'COMPLETED',
      conflictReason: null,
      soldAt: body.sold_at,
      sortedItems,
      productMap,
    });

    for (const p of body.payments) {
      await db.query(
        `INSERT INTO sale_payments (sale_id, direction, method, currency, amount_cents, reference_code, bank_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [saleId, p.direction, p.method, p.currency, p.amount_cents, p.reference_code ?? null, p.bank_code ?? null],
      );
    }

    return {
      client_sale_id: body.client_sale_id,
      status: 'COMPLETED',
      sale_id: saleId,
    };
  });
}

// POST /api/sync/sales
router.post('/sales', async (req, res) => {
  const { sales } = parse(syncBatchSchema, req.body);
  const results = [];
  for (const rawSale of sales) {
    results.push(await processOfflineSale(rawSale, req.user));
  }
  res.json({ results });
});

export default router;
