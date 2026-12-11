import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { withTransaction } from '../../src/config/db.js';
import { runMigrations } from '../../src/db/migrate.js';
import { closeDatabase, pool, resetDatabase } from '../helpers.js';

before(resetDatabase);
after(closeDatabase);

const countStands = async () => (await pool.query('SELECT count(*) AS n FROM stands')).rows[0].n;

describe('withTransaction', () => {
  test('hace COMMIT y devuelve el resultado de la función', async () => {
    const before = await countStands();
    const id = await withTransaction(async (db) => {
      const { rows } = await db.query(
        "INSERT INTO stands (name, slug) VALUES ('Tx OK', 'tx-ok') RETURNING id");
      return rows[0].id;
    });
    assert.ok(id);
    assert.equal(await countStands(), before + 1);
  });

  test('hace ROLLBACK si la función lanza y propaga el error', async () => {
    const before = await countStands();
    await assert.rejects(
      withTransaction(async (db) => {
        await db.query("INSERT INTO stands (name, slug) VALUES ('Tx KO', 'tx-ko')");
        throw new Error('falla a propósito');
      }),
      /falla a propósito/,
    );
    assert.equal(await countStands(), before);
  });
});

describe('Migraciones', () => {
  test('son idempotentes: correrlas de nuevo no aplica nada', async () => {
    const logs = [];
    await runMigrations({ log: (m) => logs.push(m) });
    assert.deepEqual(logs, ['Migraciones al día.']);
  });
});

describe('Restricciones del esquema (protección extra en la BD)', () => {
  test('el stock nunca puede quedar negativo', async () => {
    await assert.rejects(
      pool.query("UPDATE products SET stock = -1 WHERE name = 'Pastelito de carne'"),
      { code: '23514' },
    );
  });

  test('un emprendedor siempre debe tener stand', async () => {
    await assert.rejects(
      pool.query(`INSERT INTO users (name, email, password_hash, role)
                  VALUES ('X', 'x@x.com', 'h', 'emprendedor')`),
      { code: '23514' },
    );
  });

  test('no se pueden repetir emails', async () => {
    await assert.rejects(
      pool.query(`INSERT INTO users (name, email, password_hash, role)
                  VALUES ('X', 'organizador@feria.com', 'h', 'organizador')`),
      { code: '23505' },
    );
  });
});

describe('Seed', () => {
  test('incluye los casos borde: productos con stock 1 y 0', async () => {
    const { rows } = await pool.query('SELECT name, stock FROM products ORDER BY name');
    assert.equal(rows.length, 8);
    assert.ok(rows.filter((r) => r.stock === 1).length >= 1);
    assert.ok(rows.some((r) => r.stock === 0));
  });
});
