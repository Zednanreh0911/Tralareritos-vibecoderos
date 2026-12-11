// Cola de ventas hechas en este equipo y stock local.
//
// Stock que ve la caja = stock de la última copia del servidor
//   − unidades de ventas PENDING_SYNC (el servidor aún no las conoce)
//   − unidades de ventas SYNCED después de esa copia (el servidor ya las descontó,
//     pero nuestra copia es anterior).
// Las ventas en CONFLICT no descuentan stock en el servidor, así que no se restan.
// Así el mismo equipo nunca vende dos veces el último producto, con o sin internet.
import { getMeta, offlineDb, setMeta } from './db.js';

const listeners = new Set();
export function onOutboxChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notifyOutbox() {
  for (const fn of listeners) fn();
}

// --- Catálogo local ---

// requestedAt: cuándo se PIDIÓ la copia (no cuándo llegó), para no dar por incluidas
// en ella ventas sincronizadas mientras la respuesta venía en camino.
export async function saveProductsSnapshot(userId, products, requestedAt = new Date().toISOString()) {
  const db = offlineDb(userId);
  await db.transaction('rw', db.products, db.meta, async () => {
    await db.products.clear();
    await db.products.bulkPut(products);
    await setMeta(db, 'snapshot_at', requestedAt);
  });
  notifyOutbox();
}

// Stock que devolvió el servidor tras una venta en línea (ya incluye esa venta)
export async function applyServerStock(userId, updated) {
  const db = offlineDb(userId);
  await db.transaction('rw', db.products, async () => {
    for (const u of updated) {
      const p = await db.products.get(u.product_id);
      if (p) await db.products.put({ ...p, stock: u.stock });
    }
  });
}

export async function readProductsSnapshot(userId) {
  const db = offlineDb(userId);
  const products = await db.products.toArray();
  return products.length ? products : null;
}

// Unidades por producto que todavía hay que restar a la copia del servidor
async function reservedQuantities(db) {
  const snapshotAt = (await getMeta(db, 'snapshot_at')) ?? '';
  const reserved = new Map();
  const sales = await db.outbox.where('status').anyOf('PENDING_SYNC', 'SYNCED').toArray();
  for (const s of sales) {
    if (s.status === 'SYNCED' && (s.synced_at ?? '') <= snapshotAt) continue;
    for (const it of s.input.items) {
      reserved.set(it.product_id, (reserved.get(it.product_id) ?? 0) + it.quantity);
    }
  }
  return reserved;
}

export async function withLocalStock(userId, products) {
  const reserved = await reservedQuantities(offlineDb(userId));
  return products.map((p) => (reserved.has(p.id) ? { ...p, stock: Math.max(0, p.stock - reserved.get(p.id)) } : p));
}

// --- Referencias de Pago Móvil ---

const pagoMovilRefs = (input) =>
  input.payments.filter((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN' && p.reference_code).map((p) => p.reference_code);

export async function rememberRefs(userId, refs) {
  if (!refs.length) return;
  await offlineDb(userId).usedRefs.bulkPut(refs.map((ref) => ({ ref })));
}

export async function replaceKnownRefs(userId, refs) {
  const db = offlineDb(userId);
  // Se conservan las de ventas de este equipo aún no sincronizadas
  const pending = (await db.outbox.where('status').equals('PENDING_SYNC').toArray()).flatMap((s) => pagoMovilRefs(s.input));
  await db.transaction('rw', db.usedRefs, async () => {
    await db.usedRefs.clear();
    await db.usedRefs.bulkPut([...new Set([...refs, ...pending])].map((ref) => ({ ref })));
  });
}

export async function findUsedRef(userId, input) {
  const db = offlineDb(userId);
  for (const ref of pagoMovilRefs(input)) {
    if (await db.usedRefs.get(ref)) return ref;
  }
  return null;
}

// --- Cola ---

export async function enqueueSale(userId, input, summary) {
  const db = offlineDb(userId);
  await db.transaction('rw', db.outbox, db.usedRefs, async () => {
    // Si ya estaba (reintento del mismo cobro), no se duplica
    if (await db.outbox.get(input.client_sale_id)) return;
    await db.outbox.put({
      client_sale_id: input.client_sale_id,
      input,
      summary, // { total_usd_cents, total_bs_cents, items: [{ name, quantity }] } para mostrar
      status: 'PENDING_SYNC',
      sold_at: input.sold_at,
      queued_at: new Date().toISOString(),
    });
    const refs = pagoMovilRefs(input);
    if (refs.length) await db.usedRefs.bulkPut(refs.map((ref) => ({ ref })));
  });
  notifyOutbox();
}

export async function listOutbox(userId) {
  return offlineDb(userId).outbox.orderBy('sold_at').toArray();
}

export async function pendingSales(userId) {
  return offlineDb(userId).outbox.where('status').equals('PENDING_SYNC').sortBy('sold_at');
}

export async function updateOutbox(userId, clientSaleId, patch) {
  await offlineDb(userId).outbox.update(clientSaleId, patch);
}

export async function resolveConflict(userId, clientSaleId) {
  await updateOutbox(userId, clientSaleId, { status: 'RESOLVED', resolved_at: new Date().toISOString() });
  notifyOutbox();
}

export async function outboxCounts(userId) {
  const db = offlineDb(userId);
  const [pending, conflicts] = await Promise.all([
    db.outbox.where('status').equals('PENDING_SYNC').count(),
    db.outbox.where('status').equals('CONFLICT').count(),
  ]);
  return { pending, conflicts };
}
