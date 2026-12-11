import { Router } from 'express';
import { query } from '../../config/db.js';
import { AppError } from '../../utils/AppError.js';
import { parseRate, usdToBs } from '../../utils/money.js';

const router = Router();

async function getCurrentRate() {
  const { rows: [row] } = await query(
    'SELECT rate_bs_per_usd FROM exchange_rates ORDER BY created_at DESC, id DESC LIMIT 1',
  );
  if (!row) throw AppError.notFound('No hay tasa configurada');
  const rateNumber = Number(row.rate_bs_per_usd);
  const rateE4 = parseRate(row.rate_bs_per_usd);
  return { rateNumber, rateE4 };
}

function mapCatalogProduct(p, rateE4) {
  return {
    id: p.id,
    name: p.name,
    description: p.description,
    price_usd_cents: p.price_usd_cents,
    price_bs_cents: usdToBs(p.price_usd_cents, rateE4),
    stock: p.stock,
    in_stock: p.stock > 0,
  };
}

// GET /api/public/stands/:slug/catalog — público (QR)
router.get('/stands/:slug/catalog', async (req, res) => {
  const { rows: [stand] } = await query(
    'SELECT id, name, slug, description FROM stands WHERE slug = $1 AND active = TRUE',
    [req.params.slug],
  );
  if (!stand) {
    throw new AppError(404, 'STAND_NOT_FOUND', 'Stand no encontrado');
  }

  const { rateNumber, rateE4 } = await getCurrentRate();
  const { rows: products } = await query(
    `SELECT id, name, description, price_usd_cents, stock
     FROM products
     WHERE stand_id = $1 AND active = TRUE
     ORDER BY name`,
    [stand.id],
  );

  res.json({
    stand: { name: stand.name, slug: stand.slug, description: stand.description },
    rate_bs_per_usd: rateNumber,
    products: products.map((p) => mapCatalogProduct(p, rateE4)),
  });
});

// GET /api/public/catalog — público (toda la feria)
router.get('/catalog', async (_req, res) => {
  const { rateNumber, rateE4 } = await getCurrentRate();
  const { rows: stands } = await query(
    'SELECT id, name, slug, description FROM stands WHERE active = TRUE ORDER BY name',
  );
  const { rows: products } = await query(
    `SELECT id, stand_id, name, description, price_usd_cents, stock
     FROM products
     WHERE active = TRUE
     ORDER BY name`,
  );

  const byStand = new Map();
  for (const p of products) {
    if (!byStand.has(p.stand_id)) byStand.set(p.stand_id, []);
    byStand.get(p.stand_id).push(mapCatalogProduct(p, rateE4));
  }

  res.json({
    rate_bs_per_usd: rateNumber,
    stands: stands.map((s) => ({
      stand: { name: s.name, slug: s.slug, description: s.description },
      products: byStand.get(s.id) ?? [],
    })),
  });
});

export default router;
