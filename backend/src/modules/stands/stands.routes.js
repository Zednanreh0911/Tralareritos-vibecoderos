import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/role.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';
import { slugify } from '../../utils/slugify.js';

const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 10;

const router = Router();
router.use(requireAuth, requireRole('organizador'));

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

const entrepreneurSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(6).max(100),
});

const createSchema = z.object({
  name: z.string().trim().min(2).max(80),
  slug: z.string().trim().max(80).optional(),
  description: z.string().trim().max(500).nullish(),
  entrepreneur: entrepreneurSchema.optional(),
});

// POST /api/stands
router.post('/', async (req, res) => {
  const body = parse(createSchema, req.body);
  const slug = slugify(body.slug || body.name);
  if (!slug) throw AppError.badRequest('No se pudo generar un slug válido');

  const stand = await withTransaction(async (db) => {
    const { rows: [exists] } = await db.query('SELECT 1 FROM stands WHERE slug = $1', [slug]);
    if (exists) throw AppError.conflict('DUPLICATE_SLUG', `Ya existe un stand con el slug "${slug}"`);

    let passwordHash = null;
    if (body.entrepreneur) {
      const { rows: [emailExists] } = await db.query(
        'SELECT 1 FROM users WHERE lower(email) = $1',
        [body.entrepreneur.email],
      );
      if (emailExists) {
        throw AppError.conflict('DUPLICATE', `Ya existe un usuario con el correo "${body.entrepreneur.email}"`);
      }
      passwordHash = await bcrypt.hash(body.entrepreneur.password, BCRYPT_ROUNDS);
    }

    const { rows: [created] } = await db.query(
      'INSERT INTO stands (name, slug, description) VALUES ($1, $2, $3) RETURNING *',
      [body.name, slug, body.description ?? null],
    );

    const owners = [];
    if (body.entrepreneur) {
      const { rows: [owner] } = await db.query(
        `INSERT INTO users (name, email, password_hash, role, stand_id)
         VALUES ($1, $2, $3, 'emprendedor', $4)
         RETURNING id, name, email`,
        [body.entrepreneur.name, body.entrepreneur.email, passwordHash, created.id],
      );
      owners.push(owner);
    }

    return { ...created, owners };
  });

  res.status(201).json({ stand });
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

// POST /api/stands/:id/entrepreneurs — añade un emprendedor a un stand existente
router.post('/:id/entrepreneurs', async (req, res) => {
  const standId = parse(z.uuid(), req.params.id);
  const body = parse(entrepreneurSchema, req.body);

  const stand = await withTransaction(async (db) => {
    const { rows: [existingStand] } = await db.query('SELECT id FROM stands WHERE id = $1', [standId]);
    if (!existingStand) throw AppError.notFound('Stand no encontrado');

    const { rows: [emailExists] } = await db.query(
      'SELECT 1 FROM users WHERE lower(email) = $1',
      [body.email],
    );
    if (emailExists) {
      throw AppError.conflict('DUPLICATE', `Ya existe un usuario con el correo "${body.email}"`);
    }

    const passwordHash = await bcrypt.hash(body.password, BCRYPT_ROUNDS);
    await db.query(
      `INSERT INTO users (name, email, password_hash, role, stand_id)
       VALUES ($1, $2, $3, 'emprendedor', $4)`,
      [body.name, body.email, passwordHash, standId],
    );

    const { rows: [full] } = await db.query(`${STAND_SELECT} WHERE s.id = $1 GROUP BY s.id`, [standId]);
    return full;
  });

  res.status(201).json({ stand });
});

export default router;
