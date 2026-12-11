import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/role.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';

const router = Router();
router.use(requireAuth, requireRole('organizador'));

const slugify = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const STAND_SELECT = `
  SELECT s.id, s.name, s.slug, s.description, s.active, s.created_at,
         COALESCE(json_agg(json_build_object('id', u.id, 'name', u.name, 'email', u.email))
                  FILTER (WHERE u.id IS NOT NULL), '[]') AS owners
  FROM stands s LEFT JOIN users u ON u.stand_id = s.id`;

// GET /api/stands
router.get('/', async (_req, res) => {
  const { rows } = await query(`${STAND_SELECT} GROUP BY s.id ORDER BY s.name`);
  res.json({ stands: rows });
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().max(80).optional(),
  description: z.string().trim().max(500).nullish(),
});

// POST /api/stands
router.post('/', async (req, res) => {
  const body = parse(createSchema, req.body);
  const slug = slugify(body.slug || body.name);
  if (!slug) throw AppError.badRequest('No se pudo generar un slug válido');
  const { rows: [exists] } = await query('SELECT 1 FROM stands WHERE slug = $1', [slug]);
  if (exists) throw AppError.conflict('DUPLICATE_SLUG', `Ya existe un stand con el slug "${slug}"`);
  const { rows: [stand] } = await query(
    'INSERT INTO stands (name, slug, description) VALUES ($1, $2, $3) RETURNING *',
    [body.name, slug, body.description ?? null],
  );
  res.status(201).json({ stand: { ...stand, owners: [] } });
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(500).nullish(),
  active: z.boolean().optional(),
}).refine((b) => Object.keys(b).length > 0, { message: 'Nada que actualizar' });

// PATCH /api/stands/:id
router.patch('/:id', async (req, res) => {
  const id = parse(z.uuid(), req.params.id);
  const body = parse(updateSchema, req.body);
  const { rows: [stand] } = await query(
    `UPDATE stands SET
       name = COALESCE($2, name),
       description = CASE WHEN $3::boolean THEN $4 ELSE description END,
       active = COALESCE($5, active)
     WHERE id = $1 RETURNING id`,
    [id, body.name ?? null, 'description' in body, body.description ?? null, body.active ?? null],
  );
  if (!stand) throw AppError.notFound('Stand no encontrado');
  const { rows: [full] } = await query(`${STAND_SELECT} WHERE s.id = $1 GROUP BY s.id`, [id]);
  res.json({ stand: full });
});

export default router;
