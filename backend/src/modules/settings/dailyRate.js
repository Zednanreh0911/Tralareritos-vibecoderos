// "Tasa del día" con respaldo para cuando no hay internet.
//
// Escenario 1 — sin internet desde el inicio del día:
//   ensureTodayRate() intenta traer la tasa BCV de DolarApi. Si falla, NO inventa
//   una tasa: deja registrado el error y GET /api/settings/rate/status responde
//   requires_manual_rate = true con un mensaje para que el organizador la ingrese.
//
// Escenario 2 — se cae el internet después:
//   Una vez guardada en exchange_rates, la tasa del día se lee siempre de
//   PostgreSQL. Ningún endpoint de cobro/catálogo depende de DolarApi.
import { query, withTransaction } from '../../config/db.js';
import { getSuggestedRates } from './rateProviders.js';

export const AUTO_SOURCE = 'BCV';
const RETRY_THROTTLE_MS = 60 * 1000; // no reintentar DolarApi más de 1 vez por minuto

const TODAY_SQL = "(NOW() AT TIME ZONE 'America/Caracas')::date";
const RATE_DATE_SQL = "(r.created_at AT TIME ZONE 'America/Caracas')::date";

let provider = emptyProviderState();
let inFlight = null;

function emptyProviderState() {
  return { last_attempt_at: null, last_success_at: null, last_error: null, last_bcv_rate: null };
}

/** Solo para tests. */
export function resetDailyRateState() {
  provider = emptyProviderState();
  inFlight = null;
}

export const getProviderState = () => ({ ...provider });

const RATE_SELECT = `
  SELECT r.rate_bs_per_usd, r.source, r.created_at AS updated_at,
         COALESCE(u.name, 'Sistema (automático)') AS updated_by,
         ${RATE_DATE_SQL}::text AS rate_date,
         ${RATE_DATE_SQL} = ${TODAY_SQL} AS is_today
  FROM exchange_rates r LEFT JOIN users u ON u.id = r.updated_by`;

const toRate = (row) => (row ? { ...row, rate_bs_per_usd: Number(row.rate_bs_per_usd) } : null);

/** Última tasa registrada (puede ser de un día anterior: ver is_today). */
export async function getCurrentRate(db = { query }) {
  const { rows } = await db.query(`${RATE_SELECT} ORDER BY r.created_at DESC, r.id DESC LIMIT 1`);
  return toRate(rows[0]);
}

/** Tasa registrada HOY (zona America/Caracas) o null. */
export async function getTodayRate(db = { query }) {
  const { rows } = await db.query(
    `${RATE_SELECT} WHERE ${RATE_DATE_SQL} = ${TODAY_SQL}
     ORDER BY r.created_at DESC, r.id DESC LIMIT 1`,
  );
  return toRate(rows[0]);
}

export async function getTodayDate() {
  const { rows: [r] } = await query(`SELECT ${TODAY_SQL}::text AS today`);
  return r.today;
}

async function attempt() {
  provider.last_attempt_at = new Date().toISOString();
  try {
    const rates = await getSuggestedRates();
    const bcv = rates.find((r) => r.source === AUTO_SOURCE);
    if (!bcv) throw new Error('DolarApi no devolvió la tasa BCV');
    provider.last_success_at = provider.last_attempt_at;
    provider.last_error = null;
    provider.last_bcv_rate = bcv.rate_bs_per_usd;
    return bcv.rate_bs_per_usd;
  } catch (err) {
    provider.last_error = err.message;
    return null;
  }
}

/**
 * Garantiza que exista la tasa del día. Si ya existe, no hace nada (nunca pisa
 * una tasa que el organizador ingresó a mano). Si no existe, intenta DolarApi.
 * @param {{ force?: boolean }} opts force ignora el límite de 1 intento/minuto.
 * @returns {Promise<{ created: boolean, rate: object|null }>}
 */
export function ensureTodayRate({ force = false } = {}) {
  inFlight ??= (async () => {
    try {
      const existing = await getTodayRate();
      if (existing) return { created: false, rate: existing };

      const recent = provider.last_attempt_at
        && Date.now() - Date.parse(provider.last_attempt_at) < RETRY_THROTTLE_MS;
      if (recent && !force) return { created: false, rate: null };

      const value = await attempt();
      if (value === null) return { created: false, rate: null };

      return await withTransaction(async (db) => {
        // Evita que dos procesos inserten la tasa automática a la vez.
        await db.query("SELECT pg_advisory_xact_lock(hashtext('daily_rate'))");
        const again = await getTodayRate(db);
        if (again) return { created: false, rate: again };
        await db.query(
          'INSERT INTO exchange_rates (rate_bs_per_usd, source) VALUES ($1, $2)',
          [value.toFixed(4), AUTO_SOURCE],
        );
        return { created: true, rate: await getTodayRate(db) };
      });
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}

/** Estado para la pantalla del organizador al iniciar el día. */
export async function getRateStatus({ force = false } = {}) {
  await ensureTodayRate({ force });
  const [today, current, date] = await Promise.all([getTodayRate(), getCurrentRate(), getTodayDate()]);
  const requiresManual = !today;

  let message = null;
  if (requiresManual) {
    message = provider.last_error
      ? 'No se pudo obtener la tasa del BCV automáticamente (sin conexión con el '
        + 'proveedor de tasas). Ingresa manualmente la tasa del día para poder cobrar.'
      : 'Aún no hay tasa del día. Ingrésala manualmente para poder cobrar.';
  }

  return {
    date,
    has_rate_today: !requiresManual,
    requires_manual_rate: requiresManual,
    rate: today,
    last_known_rate: requiresManual ? current : null,
    provider: {
      name: 'DolarApi (BCV)',
      available: provider.last_error === null && provider.last_success_at !== null,
      last_attempt_at: provider.last_attempt_at,
      last_success_at: provider.last_success_at,
      error: provider.last_error,
      bcv_rate: provider.last_bcv_rate,
    },
    message,
  };
}

/** Reintenta cada `intervalMs` hasta conseguir la tasa del día (también al cambiar de día). */
export function startDailyRateJob(intervalMs, log = console.log) {
  const tick = async () => {
    try {
      const { created, rate } = await ensureTodayRate();
      if (created) log(`Tasa del día obtenida automáticamente: ${rate.rate_bs_per_usd} Bs/$ (BCV)`);
      else if (!rate && provider.last_error) {
        log(`Sin tasa del día: ${provider.last_error}. Esperando que el organizador la ingrese.`);
      }
    } catch (err) {
      log(`Error en el job de tasa diaria: ${err.message}`);
    }
  };
  tick();
  const timer = setInterval(tick, intervalMs);
  timer.unref();
  return timer;
}
