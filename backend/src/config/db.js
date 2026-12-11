import pg from 'pg';
import { env } from './env.js';

// Devolver BIGINT (count, sum) como número JS en lugar de string.
pg.types.setTypeParser(pg.types.builtins.INT8, (v) => Number(v));

export const pool = new pg.Pool({ connectionString: env.databaseUrl });

export const query = (text, params) => pool.query(text, params);

/**
 * Ejecuta fn(client) dentro de BEGIN/COMMIT; hace ROLLBACK si lanza.
 */
export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
