// Envía al servidor las ventas hechas sin conexión (contrato §7.2).
// - Toma las PENDING_SYNC ordenadas por sold_at, en lotes de 100, a POST /api/sync/sales.
// - Resultado por venta: COMPLETED / ALREADY_SYNCED → SYNCED; CONFLICT_* / REJECTED → CONFLICT.
// - Error de red: siguen PENDING_SYNC y se reintenta después.
// - Plan B mientras el backend no tenga /sync/sales (404): cada venta por POST /api/sales,
//   que también es idempotente por client_sale_id (nunca duplica).
// Un candado evita dos sincronizaciones a la vez (el evento 'online' puede llegar dos veces).
import { salesApi, syncApi } from '../api/endpoints.js';
import { ApiError, NetworkError } from '../api/client.js';
import { notifyOutbox, pendingSales, updateOutbox } from './outbox.js';
import { offlineDb, setMeta } from './db.js';

const BATCH = 100;
let running = null;

const notFound = (err) => err instanceof ApiError && err.status === 404 && err.code === 'NOT_FOUND';

function conflictReason(result) {
  if (result.status === 'REJECTED') return result.error?.error ?? 'El servidor rechazó la venta';
  if (result.conflict_reason) return result.conflict_reason;
  return result.status === 'CONFLICT_STOCK' ? 'Producto agotado en el servidor' : 'Pago Móvil repetido';
}

async function applyResult(userId, sale, result) {
  const now = new Date().toISOString();
  if (result.status === 'COMPLETED' || result.status === 'ALREADY_SYNCED') {
    await updateOutbox(userId, sale.client_sale_id, { status: 'SYNCED', synced_at: now, sale_id: result.sale_id ?? null, server_status: result.status });
  } else {
    await updateOutbox(userId, sale.client_sale_id, {
      status: 'CONFLICT',
      synced_at: now,
      server_status: result.status,
      sale_id: result.sale_id ?? null,
      conflict_reason: conflictReason(result),
      failed_items: result.failed_items ?? null,
    });
  }
}

// Plan B: una venta por POST /api/sales, traduciendo sus errores a los resultados del §7.2
async function sendOneByOne(sale) {
  try {
    const { sale: saved, already_existed: existed } = await salesApi.create(sale.input);
    return { client_sale_id: sale.client_sale_id, status: existed ? 'ALREADY_SYNCED' : 'COMPLETED', sale_id: saved.id };
  } catch (err) {
    if (!(err instanceof ApiError)) throw err;
    const base = { client_sale_id: sale.client_sale_id };
    if (err.code === 'STOCK_INSUFICIENTE') {
      const d = err.details ?? {};
      return {
        ...base,
        status: 'CONFLICT_STOCK',
        conflict_reason: `${d.product_name ?? 'Un producto'} se agotó antes de sincronizar`,
        failed_items: d.product_id ? [d] : null,
      };
    }
    if (err.code === 'DUPLICATE_PAGO_MOVIL') {
      return { ...base, status: 'CONFLICT_PAYMENT', conflict_reason: `Referencia #${err.details?.reference_code ?? ''} ya registrada en otra venta` };
    }
    if (err.code === 'PRICE_CHANGED') {
      return { ...base, status: 'REJECTED', error: { error: `${err.message} mientras no había conexión; revisa la venta` } };
    }
    if (err.status === 401) throw err; // sesión vencida: se reintenta tras volver a entrar
    return { ...base, status: 'REJECTED', error: { error: err.message, code: err.code } };
  }
}

async function run(userId) {
  const db = offlineDb(userId);
  let synced = 0;
  let conflicts = 0;
  let useFallback = false; // se decide en cada sincronización: si el backend ya tiene /sync/sales, se usa

  for (;;) {
    const pending = (await pendingSales(userId)).slice(0, BATCH);
    if (!pending.length) break;

    let results;
    if (!useFallback) {
      try {
        ({ results } = await syncApi.sales(pending.map((s) => s.input)));
      } catch (err) {
        if (!notFound(err)) throw err;
        useFallback = true;
      }
    }
    if (useFallback) {
      results = [];
      for (const sale of pending) results.push(await sendOneByOne(sale));
    }

    for (const sale of pending) {
      const result = results.find((r) => r.client_sale_id === sale.client_sale_id);
      if (!result) continue;
      await applyResult(userId, sale, result);
      if (result.status === 'COMPLETED' || result.status === 'ALREADY_SYNCED') synced++;
      else conflicts++;
    }
    notifyOutbox();
  }

  await setMeta(db, 'last_sync_at', new Date().toISOString());
  return { synced, conflicts };
}

/**
 * Sincroniza las ventas pendientes del usuario. Si ya hay una sincronización en curso,
 * devuelve esa misma. Lanza NetworkError si se cae la conexión a mitad (lo ya enviado queda marcado).
 */
export function syncPending(userId) {
  if (!running) {
    running = run(userId).finally(() => {
      running = null;
      notifyOutbox();
    });
  }
  return running;
}

// Snapshot para trabajar sin conexión (§7.1). Con 404 (sin /sync/bootstrap) no hace nada:
// el catálogo se guarda igual cada vez que se carga GET /api/products.
export async function fetchBootstrap() {
  try {
    return await syncApi.bootstrap();
  } catch (err) {
    if (notFound(err) || err instanceof NetworkError) return null;
    throw err;
  }
}

