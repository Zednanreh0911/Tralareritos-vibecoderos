import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';

const router = Router();
router.use(requireAuth);

const PRODUCT_COLUMNS = 'id, stand_id, name, description, price_usd_cents, stock, active, updated_at';

const listQuerySchema = z.object({
  stand_id: z.uuid().optional(),
  include_inactive: z.enum(['true', 'false']).optional(),
});

// GET /api/products?stand_id=uuid&include_inactive=false
router.get('/', async (req, res) => {
  const q = parse(listQuerySchema, req.query);
  let standId;
  if (req.user.role === 'emprendedor') {
    standId = req.user.stand_id;
  } else {
    if (!q.stand_id) {
      throw new AppError(400, 'VALIDATION_ERROR', 'stand_id es obligatorio para organizador', [
        { path: 'stand_id', message: 'Requerido' },
      ]);
    }
    standId = q.stand_id;
  }

  const includeInactive = q.include_inactive === 'true';
  const sql = includeInactive
    ? `SELECT ${PRODUCT_COLUMNS} FROM products WHERE stand_id = $1 ORDER BY name`
    : `SELECT ${PRODUCT_COLUMNS} FROM products WHERE stand_id = $1 AND active = TRUE ORDER BY name`;

  const { rows } = await query(sql, [standId]);
  res.json({ products: rows });
});

const createSchema = z.object({
  stand_id: z.uuid().optional(),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullish(),
  price_usd_cents: z.number().int().min(0),
  stock: z.number().int().min(0),
});

// POST /api/products
router.post('/', async (req, res) => {
  const body = parse(createSchema, req.body);
  let standId;
  if (req.user.role === 'emprendedor') {
    standId = req.user.stand_id;
  } else {
    if (!body.stand_id) {
      throw new AppError(400, 'VALIDATION_ERROR', 'stand_id es obligatorio para organizador', [
        { path: 'stand_id', message: 'Requerido' },
      ]);
    }
    const { rows: [stand] } = await query('SELECT id FROM stands WHERE id = $1', [body.stand_id]);
    if (!stand) throw AppError.notFound('Stand no encontrado');
    standId = body.stand_id;
  }

  const { rows: [product] } = await query(
    `INSERT INTO products (stand_id, name, description, price_usd_cents, stock)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING ${PRODUCT_COLUMNS}`,
    [standId, body.name, body.description ?? null, body.price_usd_cents, body.stock],
  );
  res.status(201).json({ product });
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(500).nullish(),
  price_usd_cents: z.number().int().min(0).optional(),
  stock: z.number().int().min(0).optional(),
  active: z.boolean().optional(),
}).refine((b) => Object.keys(b).length > 0, { message: 'Nada que actualizar' });

async function findOwnedProduct(id, user) {
  const { rows: [product] } = await query(
    `SELECT ${PRODUCT_COLUMNS} FROM products WHERE id = $1`,
    [id],
  );
  if (!product) throw AppError.notFound('Producto no encontrado');
  if (user.role === 'emprendedor' && product.stand_id !== user.stand_id) {
    throw AppError.forbidden('No puedes modificar productos de otro stand');
  }
  return product;
}

// PATCH /api/products/:id
router.patch('/:id', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const body = parse(updateSchema, req.body);
  await findOwnedProduct(id, req.user);

  const { rows: [product] } = await query(
    `UPDATE products SET
       name = COALESCE($2, name),
       description = CASE WHEN $3::boolean THEN $4 ELSE description END,
       price_usd_cents = COALESCE($5, price_usd_cents),
       stock = COALESCE($6, stock),
       active = COALESCE($7, active),
       updated_at = NOW()
     WHERE id = $1
     RETURNING ${PRODUCT_COLUMNS}`,
    [
      id,
      body.name ?? null,
      'description' in body,
      body.description ?? null,
      body.price_usd_cents ?? null,
      body.stock ?? null,
      body.active ?? null,
    ],
  );
  res.json({ product });
});

// DELETE /api/products/:id (soft delete)
router.delete('/:id', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  await findOwnedProduct(id, req.user);
  await query('UPDATE products SET active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
  res.status(204).end();
});

export default router;
