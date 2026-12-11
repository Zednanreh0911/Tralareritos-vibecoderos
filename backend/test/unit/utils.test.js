import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { z } from 'zod';
import { AppError } from '../../src/utils/AppError.js';
import { slugify } from '../../src/utils/slugify.js';
import { parse } from '../../src/utils/validate.js';

describe('slugify', () => {
  for (const [input, expected] of [
    ['Café Táchira', 'cafe-tachira'],
    ['  Arepas   La Gocha  ', 'arepas-la-gocha'],
    ['Ñoño & Cía. #1', 'nono-cia-1'],
    ['---ya-con-guiones---', 'ya-con-guiones'],
    ['¡¡¡???', ''],
  ]) {
    test(`"${input}" → "${expected}"`, () => assert.equal(slugify(input), expected));
  }
});

describe('AppError', () => {
  for (const [factory, args, status, code] of [
    ['badRequest', ['m', { a: 1 }], 400, 'BAD_REQUEST'],
    ['unauthorized', [], 401, 'UNAUTHORIZED'],
    ['forbidden', [], 403, 'FORBIDDEN'],
    ['notFound', [], 404, 'NOT_FOUND'],
    ['conflict', ['DUPLICATE_X', 'm', { b: 2 }], 409, 'DUPLICATE_X'],
  ]) {
    test(`${factory}() → ${status} ${code}`, () => {
      const err = AppError[factory](...args);
      assert.ok(err instanceof Error);
      assert.equal(err.status, status);
      assert.equal(err.code, code);
      assert.ok(err.message.length > 0);
    });
  }

  test('conserva los details', () => {
    assert.deepEqual(AppError.conflict('X', 'm', { id: 1 }).details, { id: 1 });
  });
});

describe('parse (validación zod)', () => {
  const schema = z.object({ n: z.number().int(), s: z.string() });

  test('devuelve los datos válidos', () => {
    assert.deepEqual(parse(schema, { n: 1, s: 'a' }), { n: 1, s: 'a' });
  });

  test('lanza 400 VALIDATION_ERROR con la ruta de cada campo inválido', () => {
    assert.throws(() => parse(schema, { n: 1.5 }), (err) => {
      assert.ok(err instanceof AppError);
      assert.equal(err.status, 400);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.deepEqual(err.details.map((d) => d.path).sort(), ['n', 's']);
      return true;
    });
  });
});
