// Base de datos local (IndexedDB con Dexie) para vender sin internet.
// Una base por usuario: si en el mismo equipo entra otro emprendedor, no ve ni
// sincroniza las ventas pendientes del anterior.
import Dexie from 'dexie';

const cache = new Map();

export function offlineDb(userId) {
  if (!cache.has(userId)) {
    const db = new Dexie(`iw-offline-${userId}`);
    db.version(1).stores({
      // Copia del catálogo del stand tal como lo dio el servidor (stock "de servidor")
      products: 'id',
      // Ventas: PENDING_SYNC → SYNCED | CONFLICT (→ RESOLVED cuando el vendedor la revisa)
      outbox: 'client_sale_id, status, sold_at',
      // Referencias de Pago Móvil ya usadas (de la feria y de este equipo)
      usedRefs: 'ref',
      // Clave/valor: snapshot_at (cuándo se copió el catálogo), last_sync_at, ...
      meta: 'key',
    });
    cache.set(userId, db);
  }
  return cache.get(userId);
}

export async function getMeta(db, key) {
  return (await db.meta.get(key))?.value ?? null;
}

export function setMeta(db, key, value) {
  return db.meta.put({ key, value });
}
