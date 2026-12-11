import { AppError } from '../utils/AppError.js';

export function notFoundHandler(req, _res, next) {
  next(AppError.notFound(`Ruta no encontrada: ${req.method} ${req.originalUrl}`));
}

// Respuesta uniforme: { error, code, details }
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: err.message, code: err.code, details: err.details ?? null });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'JSON inválido', code: 'BAD_JSON', details: null });
  }
  // Errores de PostgreSQL que conviene traducir
  if (err.code === '23505') {
    return res.status(409).json({ error: 'Registro duplicado', code: 'DUPLICATE', details: err.detail ?? null });
  }
  if (err.code === '22P02') {
    return res.status(400).json({ error: 'Identificador inválido', code: 'BAD_REQUEST', details: null });
  }
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor', code: 'INTERNAL', details: null });
}
