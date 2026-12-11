import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { requireAuth, signToken } from '../../src/middlewares/auth.js';
import { errorHandler, notFoundHandler } from '../../src/middlewares/errorHandler.js';
import { requireRole } from '../../src/middlewares/role.js';
import { AppError } from '../../src/utils/AppError.js';

/** Ejecuta un middleware y devuelve lo que se pasó a next(). */
function run(mw, req) {
  let arg = 'no-llamado';
  mw(req, {}, (x) => { arg = x; });
  return arg;
}

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

describe('requireAuth / signToken', () => {
  const user = { id: 'u1', role: 'emprendedor', stand_id: 's1' };

  test('token válido → next() sin error y req.user poblado', () => {
    const req = { headers: { authorization: `Bearer ${signToken(user)}` } };
    assert.equal(run(requireAuth, req), undefined);
    assert.deepEqual(req.user, { id: 'u1', role: 'emprendedor', stand_id: 's1' });
  });

  test('organizador sin stand → stand_id null', () => {
    const token = jwt.sign({ sub: 'u2', role: 'organizador' }, process.env.JWT_SECRET);
    const req = { headers: { authorization: `Bearer ${token}` } };
    run(requireAuth, req);
    assert.equal(req.user.stand_id, null);
  });

  for (const [caso, headers] of [
    ['sin header', {}],
    ['esquema Basic', { authorization: 'Basic abc' }],
    ['token basura', { authorization: 'Bearer abc.def.ghi' }],
  ]) {
    test(`${caso} → AppError 401`, () => {
      const err = run(requireAuth, { headers });
      assert.ok(err instanceof AppError);
      assert.equal(err.status, 401);
    });
  }
});

describe('requireRole', () => {
  test('rol permitido → next()', () => {
    assert.equal(run(requireRole('organizador', 'emprendedor'), { user: { role: 'emprendedor' } }), undefined);
  });

  test('rol no permitido → 403', () => {
    assert.equal(run(requireRole('organizador'), { user: { role: 'emprendedor' } }).status, 403);
  });

  test('sin req.user → 401', () => {
    assert.equal(run(requireRole('organizador'), {}).status, 401);
  });
});

describe('notFoundHandler', () => {
  test('genera 404 con método y ruta', () => {
    const err = run(notFoundHandler, { method: 'DELETE', originalUrl: '/api/x' });
    assert.equal(err.status, 404);
    assert.match(err.message, /DELETE \/api\/x/);
  });
});

describe('errorHandler', () => {
  const handle = (err) => {
    const res = fakeRes();
    errorHandler(err, {}, res, () => {});
    return res;
  };

  test('AppError → su status y { error, code, details }', () => {
    const res = handle(AppError.conflict('X', 'conflicto', { a: 1 }));
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, { error: 'conflicto', code: 'X', details: { a: 1 } });
  });

  test('AppError sin details → details null', () => {
    assert.equal(handle(AppError.forbidden()).body.details, null);
  });

  test('JSON inválido de express → 400 BAD_JSON', () => {
    const res = handle(Object.assign(new SyntaxError('x'), { type: 'entity.parse.failed' }));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'BAD_JSON');
  });

  test('unique_violation de Postgres (23505) → 409 DUPLICATE', () => {
    const res = handle(Object.assign(new Error('dup'), { code: '23505', detail: 'Key (x)=(1)' }));
    assert.equal(res.statusCode, 409);
    assert.deepEqual(res.body, { error: 'Registro duplicado', code: 'DUPLICATE', details: 'Key (x)=(1)' });
  });

  test('texto inválido para UUID en Postgres (22P02) → 400', () => {
    const res = handle(Object.assign(new Error('bad'), { code: '22P02' }));
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.code, 'BAD_REQUEST');
  });

  test('error desconocido → 500 INTERNAL sin filtrar el mensaje interno', (t) => {
    const log = t.mock.method(console, 'error', () => {});
    const res = handle(new Error('detalle secreto de la BD'));
    assert.equal(res.statusCode, 500);
    assert.deepEqual(res.body, { error: 'Error interno del servidor', code: 'INTERNAL', details: null });
    assert.equal(log.mock.callCount(), 1);
  });
});
