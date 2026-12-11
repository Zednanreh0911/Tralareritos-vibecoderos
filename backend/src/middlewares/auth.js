import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

/** Exige `Authorization: Bearer <token>` y deja el payload en req.user. */
export function requireAuth(req, _res, next) {
  const header = req.headers.authorization ?? '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return next(AppError.unauthorized());
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    req.user = { id: payload.sub, role: payload.role, stand_id: payload.stand_id ?? null };
    next();
  } catch {
    next(AppError.unauthorized('Token inválido o expirado'));
  }
}

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, stand_id: user.stand_id },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn },
  );
}
