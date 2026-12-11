// Reportes del día (contrato §5.7).
// Plan B: si el backend todavía no tiene /reports/* (404 NOT_FOUND), el resumen se calcula
// aquí con las ventas del día y las mismas reglas del contrato. Cuando exista, no hay que tocar nada.
import { reportsApi, salesApi, standsApi } from '../api/endpoints.js';
import { ApiError } from '../api/client.js';
import { summarizeSales } from '../utils/reports.js';

const notFound = (err) => err instanceof ApiError && err.status === 404 && err.code === 'NOT_FOUND';

/**
 * @param {{ date: string, stand: { id, name } }} args date en YYYY-MM-DD (zona Caracas)
 * @returns {Promise<{ report, sales, computedLocally: boolean }>}
 */
export async function getStandDayReport({ date, stand }) {
  const [reportResult, { sales }] = await Promise.all([
    reportsApi.stand({ date }).catch((err) => {
      if (notFound(err)) return null;
      throw err;
    }),
    salesApi.list({ date }),
  ]);

  if (reportResult) return { report: reportResult, sales, computedLocally: false };
  return { report: { date, stand, ...summarizeSales(sales) }, sales, computedLocally: true };
}

/**
 * Reporte general de la feria (organizador): GET /api/reports/general.
 * Plan B con 404: ventas de todos los stands (GET /api/sales sin stand_id) + lista de stands.
 * @returns {Promise<{ report, computedLocally: boolean }>}
 */
export async function getGeneralDayReport({ date }) {
  try {
    return { report: await reportsApi.general({ date }), computedLocally: false };
  } catch (err) {
    if (!notFound(err)) throw err;
  }
  const [{ sales }, { stands }] = await Promise.all([salesApi.list({ date }), standsApi.list()]);
  const { top_products: _top, ...totals } = summarizeSales(sales);
  return {
    report: {
      date,
      ...totals,
      stands: stands.map((st) => {
        const { top_products: _t, ...s } = summarizeSales(sales.filter((x) => x.stand_id === st.id));
        return { stand_id: st.id, stand_name: st.name, ...s };
      }),
    },
    computedLocally: true,
  };
}
