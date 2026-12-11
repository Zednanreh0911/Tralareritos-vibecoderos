// Tasas de referencia externas (solo sugerencias: la tasa oficial de la feria
// la fija siempre el organizador con PUT /api/settings/rate).
const DOLARAPI = 'https://ve.dolarapi.com/v1';
const TIMEOUT_MS = 8000;
const CACHE_MS = 5 * 60 * 1000;

let cache = { at: 0, data: null };

/** Solo para tests. */
export function clearRateCache() {
  cache = { at: 0, data: null };
}

async function fetchJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`HTTP ${res.status} en ${url}`);
  return res.json();
}

/** Devuelve [{ source, label, rate_bs_per_usd, updated_at }] desde DolarApi. */
export async function getSuggestedRates() {
  if (cache.data && Date.now() - cache.at < CACHE_MS) return cache.data;
  const list = await fetchJson(`${DOLARAPI}/dolares`);
  const labels = { oficial: 'BCV (oficial)', paralelo: 'Paralelo' };
  const data = list
    .filter((d) => d.moneda === 'USD' && typeof d.promedio === 'number' && d.promedio > 0)
    .map((d) => ({
      source: d.fuente === 'oficial' ? 'BCV' : d.fuente.toUpperCase(),
      label: labels[d.fuente] ?? d.nombre,
      rate_bs_per_usd: Number(d.promedio.toFixed(4)),
      updated_at: d.fechaActualizacion,
    }));
  cache = { at: Date.now(), data };
  return data;
}
