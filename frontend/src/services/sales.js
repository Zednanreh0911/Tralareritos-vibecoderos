// Punto único para registrar una venta. Toda venta de la caja pasa por aquí.
// Hoy: POST /api/sales. En el paso F8 (modo offline) esta misma función guardará
// la venta en la cola local cuando no haya conexión, sin tocar la pantalla de caja.
import { salesApi } from '../api/endpoints.js';

/**
 * @param {object} saleInput SaleInput del contrato (§4). El client_sale_id se genera
 *   UNA vez al abrir el cobro: reintentar con el mismo id nunca duplica la venta.
 * @returns {Promise<{ sale, already_existed, updated_stock }>}
 * @throws ApiError (rechazo del servidor) o NetworkError (sin conexión)
 */
export async function saveSale(saleInput) {
  return salesApi.create(saleInput);
}
