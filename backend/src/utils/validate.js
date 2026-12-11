import { AppError } from './AppError.js';

/** Valida `data` con un schema zod; lanza 400 VALIDATION_ERROR si falla. */
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new AppError(
      400,
      'VALIDATION_ERROR',
      'Datos inválidos',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}
