import { AppError } from '../utils/AppError.js';

/** Uso: router.put('/x', requireAuth, requireRole('organizador'), handler) */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(AppError.unauthorized());
  if (!roles.includes(req.user.role)) return next(AppError.forbidden());
  next();
};
