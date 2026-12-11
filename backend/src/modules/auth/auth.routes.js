import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { requireAuth, signToken } from '../../middlewares/auth.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';

const router = Router();

const USER_SELECT = `
  SELECT u.id, u.name, u.email, u.role, u.password_hash,
         u.stand_id, s.name AS stand_name, s.slug AS stand_slug
  FROM users u LEFT JOIN stands s ON s.id = u.stand_id`;

const publicUser = ({ password_hash, ...u }) => u;

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

// POST /api/auth/login → { token, user }
router.post('/login', async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const { rows: [user] } = await query(`${USER_SELECT} WHERE lower(u.email) = $1`, [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
  }
  res.json({ token: signToken(user), user: publicUser(user) });
});

// GET /api/auth/me → { user }
router.get('/me', requireAuth, async (req, res) => {
  const { rows: [user] } = await query(`${USER_SELECT} WHERE u.id = $1`, [req.user.id]);
  if (!user) throw AppError.unauthorized('Usuario no existe');
  res.json({ user: publicUser(user) });
});

export default router;
