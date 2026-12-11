// Reporte del día del stand del emprendedor.
// Pide en paralelo el resumen (GET /api/reports/stand) y el detalle (GET /api/sales).
// Plan B: si el backend todavía no tiene /reports/stand (404 NOT_FOUND), el resumen
// se calcula aquí con las mismas reglas del contrato. Cuando exista, no hay que tocar nada.
import { reportsApi, salesApi } from '../api/endpoints.js';
import { ApiError } from '../api/client.js';
import { summarizeSales } from '../utils/reports.js';

/**
 * @param {{ date: string, stand: { id, name } }} args date en YYYY-MM-DD (zona Caracas)
 * @returns {Promise<{ report, sales, computedLocally: boolean }>}
 */
export async function getStandDayReport({ date, stand }) {
  const [reportResult, { sales }] = await Promise.all([
    reportsApi.stand({ date }).catch((err) => {
      if (err instanceof ApiError && err.status === 404 && err.code === 'NOT_FOUND') return null;
      throw err;
    }),
    salesApi.list({ date }),
  ]);

  if (reportResult) return { report: reportResult, sales, computedLocally: false };
  return { report: { date, stand, ...summarizeSales(sales) }, sales, computedLocally: true };
}
