// Punto único para registrar una venta. Toda venta de la caja pasa por aquí.
//
// Con conexión: POST /api/sales. Sin conexión (o si la red falla a mitad): la venta se
// guarda en la cola local (IndexedDB) y se envía sola al volver el internet (offline/syncEngine).
// El client_sale_id se genera UNA vez al abrir el cobro: reintentar nunca duplica la venta,
// ni en línea ni al sincronizar.
import { salesApi } from '../api/endpoints.js';
import { ApiError, NetworkError } from '../api/client.js';
import {
  applyServerStock,
  enqueueSale,
  findUsedRef,
  listOutbox,
  readProductsSnapshot,
  rememberRefs,
  withLocalStock,
} from '../offline/outbox.js';

const pagoMovilRefs = (input) =>
  input.payments.filter((p) => p.method === 'PAGO_MOVIL' && p.direction === 'IN' && p.reference_code).map((p) => p.reference_code);

// Stock local (copia del servidor − ventas aún no reflejadas) de los productos de la venta
async function localStockOf(userId, input) {
  const snapshot = (await readProductsSnapshot(userId)) ?? [];
  const local = await withLocalStock(userId, snapshot);
  const ids = new Set(input.items.map((it) => it.product_id));
  return local.filter((p) => ids.has(p.id));
}

async function saveOffline(userId, input, summary) {
  // Reintento de un cobro que ya quedó en la cola: no se vuelve a validar ni a encolar
  const queued = (await listOutbox(userId)).find((s) => s.client_sale_id === input.client_sale_id);
  if (!queued) {
    const ref = await findUsedRef(userId, input);
    if (ref) {
      throw new ApiError(409, {
        error: `Referencia #${ref} ya registrada en la feria`,
        code: 'DUPLICATE_PAGO_MOVIL',
        details: { reference_code: ref },
      });
    }
    const stock = await localStockOf(userId, input);
    for (const it of input.items) {
      const p = stock.find((x) => x.id === it.product_id);
      if (p && p.stock < it.quantity) {
        throw new ApiError(409, {
          error: `Stock insuficiente para ${p.name}`,
          code: 'STOCK_INSUFICIENTE',
          details: { product_id: p.id, product_name: p.name, requested: it.quantity, available: p.stock },
        });
      }
    }
    await enqueueSale(userId, input, summary);
  }
  const updated = await localStockOf(userId, input);
  return {
    sale: null,
    offline: true,
    already_existed: Boolean(queued),
    updated_stock: updated.map((p) => ({ product_id: p.id, stock: p.stock })),
  };
}

/**
 * @param {string} userId dueño de la cola local
 * @param {object} saleInput SaleInput del contrato (§4)
 * @param {{ total_usd_cents, total_bs_cents, items: {name, quantity}[] }} summary para mostrar en la cola
 * @returns {Promise<{ sale, already_existed, updated_stock, offline }>}
 * @throws ApiError si el servidor (o la validación local sin conexión) rechaza la venta
 */
export async function saveSale(userId, saleInput, summary) {
  if (navigator.onLine !== false) {
    try {
      const result = await salesApi.create(saleInput);
      await rememberRefs(userId, pagoMovilRefs(saleInput));
      await applyServerStock(userId, result.updated_stock ?? []);
      // El stock del servidor aún no incluye las ventas pendientes de este equipo
      const updated = await localStockOf(userId, saleInput);
      return {
        ...result,
        offline: false,
        updated_stock: updated.length ? updated.map((p) => ({ product_id: p.id, stock: p.stock })) : result.updated_stock,
      };
    } catch (err) {
      if (!(err instanceof NetworkError)) throw err;
    }
  }
  return saveOffline(userId, saleInput, summary);
}
