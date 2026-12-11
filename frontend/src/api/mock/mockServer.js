// Servidor simulado en memoria (persistido en localStorage) que imita al backend
// según docs/contrato-api.md. Sirve para trabajar sin backend y para la demo.
// Para reiniciar los datos: localStorage.removeItem('iw.mockdb') y recargar.

import { createSeed } from './mockData.js';
import { checkPayments, computeTotals, parseRate, usdToBs, METHOD_CURRENCY } from '../../utils/money.js';
import { uuid } from '../../utils/uuid.js';
import { summarizeSales as summarize } from '../../utils/reports.js';
import { NATIONAL_BANKS, isValidBankCode } from '../../utils/banks.js';

// v2: datos alineados con el seed del backend (cambiar la versión borra los datos viejos)
const DB_KEY = 'iw.mockdb.v2';

function load() {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* datos corruptos: se vuelve al seed */
  }
  const seed = createSeed();
  localStorage.setItem(DB_KEY, JSON.stringify(seed));
  return seed;
}
const save = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));

const ok = (data, status = 200) => ({ status, data });
const fail = (status, code, error, details = {}) => ({ status, data: { error, code, details } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const caracasDate = (iso) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date(iso));

function currentRate(db) {
  return db.rates[db.rates.length - 1];
}

function publicUser(db, u) {
  const stand = db.stands.find((s) => s.id === u.stand_id);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    stand_id: stand?.id ?? null,
    stand_name: stand?.name ?? null,
    stand_slug: stand?.slug ?? null,
  };
}

// Misma forma que el backend real (backend/src/modules/settings/dailyRate.js)
function rateResponse(db) {
  const r = currentRate(db);
  const by = db.users.find((u) => u.id === r.updated_by);
  const rateDate = caracasDate(r.created_at);
  return {
    rate_bs_per_usd: Number(r.rate_bs_per_usd),
    source: 'MANUAL',
    updated_at: r.created_at,
    updated_by: by?.name ?? 'Sistema (automático)',
    rate_date: rateDate,
    is_today: rateDate === caracasDate(new Date().toISOString()),
  };
}

function standResponse(db, s) {
  const owners = db.users
    .filter((x) => x.stand_id === s.id && x.role === 'emprendedor')
    .map((u) => ({ id: u.id, name: u.name, email: u.email }));
  return { ...s, owners };
}

function saleResponse(db, sale) {
  const stand = db.stands.find((s) => s.id === sale.stand_id);
  const seller = db.users.find((u) => u.id === sale.seller_id);
  return { ...sale, stand_name: stand?.name ?? null, seller_name: seller?.name ?? null };
}

function slugify(text) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function findUsedRef(db, ref) {
  for (const sale of db.sales) {
    if (sale.status !== 'COMPLETED') continue;
    const pay = sale.payments.find(
      (p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN' && p.reference_code === ref,
    );
    if (pay) return sale;
  }
  return null;
}

function validateSaleInput(input) {
  const issues = [];
  if (!input?.client_sale_id) issues.push('client_sale_id requerido');
  if (!Array.isArray(input?.items) || input.items.length === 0) issues.push('items vacío');
  if (!Array.isArray(input?.payments) || !input.payments.some((p) => p.direction === 'IN'))
    issues.push('se requiere al menos un pago IN');
  for (const it of input?.items ?? []) {
    if (!Number.isInteger(it.quantity) || it.quantity <= 0) issues.push('quantity inválida');
  }
  for (const p of input?.payments ?? []) {
    if (!Number.isInteger(p.amount_cents) || p.amount_cents <= 0) issues.push('amount_cents inválido');
    if (METHOD_CURRENCY[p.method] !== p.currency) issues.push(`currency no coincide con ${p.method}`);
    if (p.method === 'PAGO_MOVIL' && p.direction === 'IN' && !/^\d{4,20}$/.test(p.reference_code ?? ''))
      issues.push('Pago Móvil requiere referencia de 4 a 20 dígitos');
    if (p.method === 'PAGO_MOVIL' && p.direction === 'IN' && !isValidBankCode(p.bank_code))
      issues.push('Código de banco obligatorio para Pago Móvil');
    else if (p.bank_code != null && p.bank_code !== '' && !isValidBankCode(p.bank_code))
      issues.push('Código de banco nacional no válido');
  }
  return issues;
}

function createSale(db, user, input) {
  const existing = db.sales.find((s) => s.client_sale_id === input.client_sale_id);
  if (existing) return ok({ sale: saleResponse(db, existing), already_existed: true, updated_stock: [] });

  const issues = validateSaleInput(input);
  if (issues.length) return fail(400, 'VALIDATION_ERROR', issues[0], { issues });

  if (!db.rates.some((r) => r.rate_bs_per_usd === input.rate_applied))
    return fail(422, 'INVALID_RATE', 'La tasa enviada no existe');
  const rateE4 = parseRate(input.rate_applied);

  const items = [];
  for (const it of input.items) {
    const prod = db.products.find((x) => x.id === it.product_id && x.stand_id === user.stand_id && x.active);
    if (!prod) return fail(404, 'NOT_FOUND', 'Producto no encontrado');
    if (prod.price_usd_cents !== it.unit_price_usd_cents)
      return fail(409, 'PRICE_CHANGED', `El precio de ${prod.name} cambió`, {
        product_id: prod.id,
        sent_price_usd_cents: it.unit_price_usd_cents,
        current_price_usd_cents: prod.price_usd_cents,
      });
    items.push({ prod, it });
  }

  const totals = computeTotals(input.items, rateE4);
  const check = checkPayments(totals.total_bs_cents, input.payments, rateE4);
  if (!check.ok)
    return fail(422, 'PAYMENT_MISMATCH', 'Los pagos no cuadran con el total', {
      total_bs_cents: totals.total_bs_cents,
      net_bs: check.net_bs,
      diff_bs: check.diff_bs,
    });

  for (const p of input.payments) {
    if (p.method !== 'PAGO_MOVIL' || p.direction !== 'IN') continue;
    const used = findUsedRef(db, p.reference_code);
    if (used) {
      const hour = new Date(used.sold_at).toLocaleTimeString('es-VE', { hour: 'numeric', minute: '2-digit' });
      return fail(409, 'DUPLICATE_PAGO_MOVIL', `Referencia #${p.reference_code} ya registrada a las ${hour}`, {
        reference_code: p.reference_code,
        sale_id: used.id,
        stand_name: db.stands.find((s) => s.id === used.stand_id)?.name ?? null,
        used_at: used.sold_at,
      });
    }
  }

  for (const { prod, it } of items) {
    if (prod.stock < it.quantity)
      return fail(409, 'STOCK_INSUFICIENTE', `Stock insuficiente para ${prod.name}`, {
        product_id: prod.id,
        product_name: prod.name,
        requested: it.quantity,
        available: prod.stock,
      });
  }

  const now = new Date().toISOString();
  for (const { prod, it } of items) {
    prod.stock -= it.quantity;
    prod.updated_at = now;
  }

  const sale = {
    id: uuid(),
    client_sale_id: input.client_sale_id,
    stand_id: user.stand_id,
    seller_id: user.id,
    rate_applied: input.rate_applied,
    ...totals,
    status: 'COMPLETED',
    conflict_reason: null,
    sold_at: input.sold_at ?? now,
    synced_at: now,
    items: items.map(({ prod, it }) => ({
      product_id: prod.id,
      product_name_snapshot: prod.name,
      quantity: it.quantity,
      unit_price_usd_cents: it.unit_price_usd_cents,
    })),
    payments: input.payments.map((p) => ({
      direction: p.direction,
      method: p.method,
      currency: p.currency,
      amount_cents: p.amount_cents,
      reference_code: p.reference_code ?? null,
      bank_code: p.bank_code ?? null,
    })),
  };
  db.sales.push(sale);
  save(db);
  return ok(
    {
      sale: saleResponse(db, sale),
      already_existed: false,
      updated_stock: items.map(({ prod }) => ({ product_id: prod.id, stock: prod.stock })),
    },
    201,
  );
}

// Una venta hecha sin conexión (contrato §7.2): el dinero ya se cobró, así que se acepta
// el precio del cliente y cualquier tasa existente; los conflictos se guardan sin tocar stock.
function syncSale(db, user, input) {
  const base = { client_sale_id: input?.client_sale_id };
  const existing = db.sales.find((s) => s.client_sale_id === input?.client_sale_id);
  if (existing) return { ...base, status: 'ALREADY_SYNCED', sale_id: existing.id };
  const reject = (code, error, details = {}) => ({ ...base, status: 'REJECTED', error: { error, code, details } });

  const issues = validateSaleInput(input);
  if (issues.length) return reject('VALIDATION_ERROR', issues[0], { issues });
  if (!db.rates.some((r) => r.rate_bs_per_usd === input.rate_applied)) return reject('INVALID_RATE', 'La tasa enviada no existe');
  const rateE4 = parseRate(input.rate_applied);

  const items = [];
  for (const it of input.items) {
    const prod = db.products.find((x) => x.id === it.product_id && x.stand_id === user.stand_id);
    if (!prod) return reject('NOT_FOUND', 'Producto no encontrado');
    items.push({ prod, it });
  }
  const totals = computeTotals(input.items, rateE4);
  const check = checkPayments(totals.total_bs_cents, input.payments, rateE4);
  if (!check.ok) return reject('PAYMENT_MISMATCH', 'Los pagos no cuadran con el total', { total_bs_cents: totals.total_bs_cents, net_bs: check.net_bs, diff_bs: check.diff_bs });

  const failed_items = items
    .filter(({ prod, it }) => prod.stock < it.quantity)
    .map(({ prod, it }) => ({ product_id: prod.id, product_name: prod.name, requested: it.quantity, available: prod.stock }));
  const dupRef = input.payments.find((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN' && findUsedRef(db, p.reference_code))?.reference_code;

  let status = 'COMPLETED';
  let conflict_reason = null;
  if (failed_items.length) {
    status = 'CONFLICT_STOCK';
    conflict_reason = `${failed_items.map((f) => f.product_name).join(', ')} agotado antes de sincronizar`;
  } else if (dupRef) {
    status = 'CONFLICT_PAYMENT';
    conflict_reason = `Referencia #${dupRef} ya registrada en otra venta`;
  }

  const now = new Date().toISOString();
  if (status === 'COMPLETED') for (const { prod, it } of items) { prod.stock -= it.quantity; prod.updated_at = now; }
  const sale = {
    id: uuid(), client_sale_id: input.client_sale_id, stand_id: user.stand_id, seller_id: user.id,
    rate_applied: input.rate_applied, ...totals, status, conflict_reason, sold_at: input.sold_at ?? now, synced_at: now,
    items: items.map(({ prod, it }) => ({ product_id: prod.id, product_name_snapshot: prod.name, quantity: it.quantity, unit_price_usd_cents: it.unit_price_usd_cents })),
    payments: input.payments.map((p) => ({ direction: p.direction, method: p.method, currency: p.currency, amount_cents: p.amount_cents, reference_code: p.reference_code ?? null, bank_code: p.bank_code ?? null })),
  };
  db.sales.push(sale);
  return { ...base, status, sale_id: sale.id, ...(conflict_reason && { conflict_reason }), ...(failed_items.length && { failed_items }) };
}

export async function handleMock(method, fullPath, body, token) {
  await sleep(150 + Math.random() * 250);
  // DevTools > Network > Offline también apaga el servidor simulado
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new TypeError('Failed to fetch');

  const db = load();
  const [path, query = ''] = fullPath.split('?');
  const q = Object.fromEntries(new URLSearchParams(query));
  const route = `${method} ${path}`;
  let m;

  const userId = token?.startsWith('mock.') ? token.slice(5) : null;
  const user = db.users.find((u) => u.id === userId) ?? null;
  const requireUser = () => (user ? null : fail(401, 'UNAUTHORIZED', 'Sesión no válida'));
  const requireRole = (role) =>
    requireUser() ?? (user.role === role ? null : fail(403, 'FORBIDDEN', 'No tienes permiso para esto'));

  // --- Públicos ---
  if (route === 'GET /health') return ok({ ok: true, time: new Date().toISOString() });

  if (route === 'POST /auth/login') {
    const u = db.users.find((x) => x.email === body?.email?.trim().toLowerCase() && x.password === body?.password);
    if (!u) return fail(401, 'INVALID_CREDENTIALS', 'Correo o contraseña incorrectos');
    return ok({ token: `mock.${u.id}`, user: publicUser(db, u) });
  }

  if (route === 'GET /settings/rate') return ok(rateResponse(db));

  if (route === 'GET /payments/banks') return ok({ banks: NATIONAL_BANKS });

  if ((m = path.match(/^\/public\/stands\/([^/]+)\/catalog$/)) && method === 'GET') {
    const stand = db.stands.find((s) => s.slug === m[1] && s.active);
    if (!stand) return fail(404, 'STAND_NOT_FOUND', 'Ese stand no existe');
    const rate = currentRate(db).rate_bs_per_usd;
    const rateE4 = parseRate(rate);
    return ok({
      stand: { name: stand.name, slug: stand.slug, description: stand.description },
      rate_bs_per_usd: rate,
      products: db.products
        .filter((x) => x.stand_id === stand.id && x.active)
        .map((x) => ({
          id: x.id,
          name: x.name,
          description: x.description,
          price_usd_cents: x.price_usd_cents,
          price_bs_cents: usdToBs(x.price_usd_cents, rateE4),
          stock: x.stock,
          in_stock: x.stock > 0,
        })),
    });
  }

  // --- Autenticados ---
  let denied;
  if ((denied = requireUser())) return denied;

  if (route === 'GET /auth/me') return ok({ user: publicUser(db, user) });

  if (route === 'PUT /settings/rate') {
    if ((denied = requireRole('organizador'))) return denied;
    // El simulador no tiene acceso a DolarApi: responde como el backend cuando no hay internet
    if (body?.source)
      return fail(502, 'RATE_PROVIDER_UNAVAILABLE', 'No se pudo consultar la tasa externa; ingrésala manualmente');
    let e4;
    try {
      e4 = parseRate(body?.rate_bs_per_usd);
    } catch {
      return fail(400, 'VALIDATION_ERROR', 'Tasa inválida');
    }
    if (e4 <= 0) return fail(400, 'VALIDATION_ERROR', 'La tasa debe ser mayor a 0');
    const rate = `${Math.floor(e4 / 10000)}.${String(e4 % 10000).padStart(4, '0')}`;
    db.rates.push({ rate_bs_per_usd: rate, created_at: new Date().toISOString(), updated_by: user.id });
    save(db);
    return ok(rateResponse(db), 201);
  }

  if (route === 'GET /settings/rate/status') {
    if ((denied = requireRole('organizador'))) return denied;
    // El simulador no tiene DolarApi: "hay tasa de hoy" si la última se cargó hoy
    const r = currentRate(db);
    const today = caracasDate(new Date().toISOString());
    const hasToday = caracasDate(r.created_at) === today;
    return ok({
      date: today,
      has_rate_today: hasToday,
      requires_manual_rate: !hasToday,
      rate: hasToday ? rateResponse(db) : null,
      last_known_rate: hasToday ? null : rateResponse(db),
      provider: { name: 'DolarApi (BCV)', available: false, last_attempt_at: new Date().toISOString(), last_success_at: null, error: 'simulador sin internet', bcv_rate: null },
      message: hasToday ? null : 'No se pudo obtener la tasa del BCV automáticamente (sin conexión con el proveedor de tasas). Ingresa manualmente la tasa del día para poder cobrar.',
    });
  }

  if (route === 'GET /settings/rate/suggested') {
    if ((denied = requireRole('organizador'))) return denied;
    return fail(502, 'RATE_PROVIDER_UNAVAILABLE', 'No se pudo consultar la tasa externa; ingrésala manualmente');
  }

  if ((m = path.match(/^\/stands\/([^/]+)\/entrepreneurs$/)) && method === 'POST') {
    if ((denied = requireRole('organizador'))) return denied;
    const stand = db.stands.find((s) => s.id === m[1]);
    if (!stand) return fail(404, 'NOT_FOUND', 'Stand no encontrado');
    const email = body?.email?.trim().toLowerCase();
    if (!body?.name?.trim() || !email || (body.password ?? '').length < 6)
      return fail(400, 'VALIDATION_ERROR', 'Nombre, correo y clave (mínimo 6) son obligatorios');
    if (db.users.some((u) => u.email === email))
      return fail(409, 'DUPLICATE', `Ya existe un usuario con el correo "${email}"`);
    db.users.push({ id: uuid(), name: body.name.trim(), email, password: body.password, role: 'emprendedor', stand_id: stand.id });
    save(db);
    return ok({ stand: standResponse(db, stand) }, 201);
  }

  if ((m = path.match(/^\/stands\/([^/]+)$/)) && method === 'PATCH') {
    if ((denied = requireRole('organizador'))) return denied;
    const stand = db.stands.find((s) => s.id === m[1]);
    if (!stand) return fail(404, 'NOT_FOUND', 'Stand no encontrado');
    if (body?.name !== undefined) {
      if (!body.name?.trim() || body.name.trim().length < 2) return fail(400, 'VALIDATION_ERROR', 'Nombre inválido');
      stand.name = body.name.trim();
    }
    if ('description' in (body ?? {})) stand.description = body.description?.trim() || null;
    if (typeof body?.active === 'boolean') stand.active = body.active;
    save(db);
    return ok({ stand: standResponse(db, stand) });
  }

  if (route === 'GET /stands') {
    if ((denied = requireRole('organizador'))) return denied;
    const stands = [...db.stands].sort((a, b) => a.name.localeCompare(b.name));
    return ok({ stands: stands.map((s) => standResponse(db, s)) });
  }

  if (route === 'POST /stands') {
    if ((denied = requireRole('organizador'))) return denied;
    const name = body?.name?.trim();
    if (!name) return fail(400, 'VALIDATION_ERROR', 'El nombre es obligatorio');
    const slug = slugify(body.slug || name);
    if (db.stands.some((s) => s.slug === slug))
      return fail(409, 'DUPLICATE_SLUG', `Ya existe un stand con el slug "${slug}"`);
    const ent = body.entrepreneur;
    if (ent?.email && db.users.some((u) => u.email === ent.email.trim().toLowerCase()))
      return fail(409, 'DUPLICATE', `Ya existe un usuario con el correo "${ent.email}"`);
    const stand = { id: uuid(), name, slug, description: body.description ?? null, active: true, created_at: new Date().toISOString() };
    db.stands.push(stand);
    if (ent?.email) {
      db.users.push({
        id: uuid(),
        name: ent.name,
        email: ent.email.trim().toLowerCase(),
        password: ent.password,
        role: 'emprendedor',
        stand_id: stand.id,
      });
    }
    save(db);
    return ok({ stand: standResponse(db, stand) }, 201);
  }

  if (route === 'GET /products') {
    const standId = user.role === 'emprendedor' ? user.stand_id : q.stand_id;
    if (!standId) return fail(400, 'VALIDATION_ERROR', 'stand_id es obligatorio');
    const all = q.include_inactive === 'true';
    return ok({ products: db.products.filter((x) => x.stand_id === standId && (all || x.active)) });
  }

  if (route === 'POST /products') {
    const standId = user.role === 'emprendedor' ? user.stand_id : body?.stand_id;
    if (!standId || !body?.name?.trim()) return fail(400, 'VALIDATION_ERROR', 'Nombre y stand son obligatorios');
    if (!Number.isInteger(body.price_usd_cents) || body.price_usd_cents < 0)
      return fail(400, 'VALIDATION_ERROR', 'Precio inválido');
    if (!Number.isInteger(body.stock) || body.stock < 0) return fail(400, 'VALIDATION_ERROR', 'Stock inválido');
    const prod = {
      id: uuid(),
      stand_id: standId,
      name: body.name.trim(),
      description: body.description ?? '',
      price_usd_cents: body.price_usd_cents,
      stock: body.stock,
      active: true,
      updated_at: new Date().toISOString(),
    };
    db.products.push(prod);
    save(db);
    return ok({ product: prod }, 201);
  }

  if ((m = path.match(/^\/products\/([^/]+)$/))) {
    const prod = db.products.find((x) => x.id === m[1]);
    if (!prod) return fail(404, 'NOT_FOUND', 'Producto no encontrado');
    if (user.role === 'emprendedor' && prod.stand_id !== user.stand_id)
      return fail(403, 'FORBIDDEN', 'Ese producto no es de tu stand');
    if (method === 'PATCH') {
      for (const k of ['name', 'description', 'price_usd_cents', 'stock', 'active']) {
        if (body?.[k] !== undefined) prod[k] = body[k];
      }
      if (prod.stock < 0 || prod.price_usd_cents < 0) return fail(400, 'VALIDATION_ERROR', 'Valores inválidos');
      prod.updated_at = new Date().toISOString();
      save(db);
      return ok({ product: prod });
    }
    if (method === 'DELETE') {
      prod.active = false;
      save(db);
      return { status: 204, data: null };
    }
  }

  if (route === 'GET /sync/bootstrap') {
    if ((denied = requireRole('emprendedor'))) return denied;
    const stand = db.stands.find((s) => s.id === user.stand_id);
    const today = caracasDate(new Date().toISOString());
    return ok({
      server_time: new Date().toISOString(),
      rate_bs_per_usd: Number(currentRate(db).rate_bs_per_usd),
      stand: { id: stand.id, name: stand.name, slug: stand.slug },
      products: db.products.filter((x) => x.stand_id === stand.id && x.active),
      recent_pago_movil_refs: db.sales
        .filter((s) => s.status === 'COMPLETED' && caracasDate(s.sold_at) === today)
        .flatMap((s) => s.payments.filter((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN').map((p) => p.reference_code)),
    });
  }

  if (route === 'POST /sync/sales') {
    if ((denied = requireRole('emprendedor'))) return denied;
    const list = Array.isArray(body?.sales) ? body.sales : null;
    if (!list || list.length > 100) return fail(400, 'VALIDATION_ERROR', 'sales debe ser una lista de máximo 100 ventas');
    const ordered = list.map((sale, i) => ({ sale, i })).sort((a, b) => (a.sale?.sold_at ?? '').localeCompare(b.sale?.sold_at ?? ''));
    const results = [];
    for (const { sale, i } of ordered) results[i] = syncSale(db, user, sale);
    save(db);
    return ok({ results });
  }

  if (route === 'POST /sales') {
    if ((denied = requireRole('emprendedor'))) return denied;
    return createSale(db, user, body);
  }

  if (route === 'GET /sales') {
    const standId = user.role === 'emprendedor' ? user.stand_id : q.stand_id;
    const sales = db.sales
      .filter((s) => (!standId || s.stand_id === standId) && (!q.date || caracasDate(s.sold_at) === q.date))
      .filter((s) => !q.status || s.status === q.status)
      .sort((a, b) => b.sold_at.localeCompare(a.sold_at))
      .map((s) => saleResponse(db, s));
    return ok({ sales });
  }

  if (route === 'GET /payments/check-reference') {
    const used = findUsedRef(db, q.ref);
    if (!used) return ok({ exists: false });
    return ok({
      exists: true,
      reference_code: q.ref,
      sale_id: used.id,
      stand_name: db.stands.find((s) => s.id === used.stand_id)?.name ?? null,
      used_at: used.sold_at,
    });
  }

  if (route === 'GET /reports/stand') {
    const standId = user.role === 'emprendedor' ? user.stand_id : q.stand_id;
    const stand = db.stands.find((s) => s.id === standId);
    if (!stand) return fail(400, 'VALIDATION_ERROR', 'stand_id es obligatorio');
    const sales = db.sales.filter((s) => s.stand_id === standId && (!q.date || caracasDate(s.sold_at) === q.date));
    return ok({ date: q.date ?? null, stand: { id: stand.id, name: stand.name }, ...summarize(sales) });
  }

  if (route === 'GET /reports/general') {
    if ((denied = requireRole('organizador'))) return denied;
    const daySales = db.sales.filter((s) => !q.date || caracasDate(s.sold_at) === q.date);
    const { top_products: _top, ...totals } = summarize(daySales);
    return ok({
      date: q.date ?? null,
      ...totals,
      stands: db.stands.map((st) => {
        const { top_products: _t, ...s } = summarize(daySales.filter((x) => x.stand_id === st.id));
        return { stand_id: st.id, stand_name: st.name, ...s };
      }),
    });
  }

  return fail(404, 'NOT_FOUND', `Ruta simulada no implementada: ${route}`);
}
