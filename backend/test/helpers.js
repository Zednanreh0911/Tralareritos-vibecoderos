import assert from 'node:assert/strict';
import pg from 'pg';
import request from 'supertest';
import { app } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { runMigrations } from '../src/db/migrate.js';
import { PASSWORD, seedDatabase } from '../src/db/seed.js';

const silent = () => {};

/** Crea la BD de pruebas si no existe (conectándose a la BD "postgres"). */
async function ensureTestDatabase() {
  const url = new URL(process.env.DATABASE_URL);
  const dbName = url.pathname.slice(1);
  assert.match(dbName, /_test$/, 'Los tests solo corren contra una BD cuyo nombre termina en _test');
  url.pathname = '/postgres';
  const admin = new pg.Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (!rowCount) await admin.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await admin.end();
  }
}

/** Deja la BD de pruebas con el esquema al día y los datos de demo frescos. */
export async function resetDatabase() {
  await ensureTestDatabase();
  await runMigrations({ log: silent });
  await seedDatabase({ log: silent });
}

export const closeDatabase = () => pool.end();

export const api = () => request(app);
export { pool, PASSWORD };

export const USERS = {
  org: 'organizador@feria.com',
  arepas: 'arepas@feria.com',
  artesania: 'artesania@feria.com',
};

export async function login(email) {
  const res = await api().post('/api/auth/login').send({ email, password: PASSWORD });
  assert.equal(res.status, 200, `login de ${email} falló: ${JSON.stringify(res.body)}`);
  return res.body.token;
}

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

/** Verifica el formato uniforme de error { error, code, details }. */
export function assertError(res, status, code) {
  assert.equal(res.status, status, `esperaba ${status}, llegó ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body.code, code);
  assert.equal(typeof res.body.error, 'string');
  assert.ok('details' in res.body);
}

/** Respuesta de ejemplo de https://ve.dolarapi.com/v1/dolares */
export const DOLARAPI_SAMPLE = [
  { moneda: 'USD', fuente: 'oficial', nombre: 'Dólar', compra: null, venta: null,
    promedio: 939.3233, fechaActualizacion: '2026-12-11T00:00:00-04:00' },
  { moneda: 'USD', fuente: 'paralelo', nombre: 'Paralelo', compra: null, venta: null,
    promedio: 1090.76518, fechaActualizacion: '2026-12-11T15:06:44.332Z' },
];

/** Reemplaza fetch global (supertest no lo usa, así que no interfiere). */
export function mockFetch(t, impl) {
  return t.mock.method(globalThis, 'fetch', impl);
}

export const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
