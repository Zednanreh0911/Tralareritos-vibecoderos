import { Router } from 'express';
import { z } from 'zod';
import { query } from '../../config/db.js';
import { requireAuth } from '../../middlewares/auth.js';
import { requireRole } from '../../middlewares/role.js';
import { AppError } from '../../utils/AppError.js';
import { parse } from '../../utils/validate.js';
import { getSuggestedRates } from './rateProviders.js';
import { getCurrentRate, getRateStatus } from './dailyRate.js';

// Se re-exporta para otros módulos (ventas, catálogo QR).
export { getCurrentRate };

const router = Router();

// GET /api/settings/rate (público: lo usa también el catálogo QR)
router.get('/rate', async (_req, res) => {
  const rate = await getCurrentRate();
  if (!rate) throw AppError.notFound('Aún no se ha configurado la tasa del día');
  res.json(rate);
});

// GET /api/settings/rate/status (organizador) — se consulta al entrar al panel.
// Si no hay tasa de hoy y DolarApi no responde → requires_manual_rate: true + message.
// ?retry=true fuerza un nuevo intento a DolarApi.
router.get('/rate/status', requireAuth, requireRole('organizador'), async (req, res) => {
  res.json(await getRateStatus({ force: req.query.retry === 'true' }));
});

// GET /api/settings/rate/suggested (organizador) → tasas BCV/paralelo de DolarApi
router.get('/rate/suggested', requireAuth, requireRole('organizador'), async (_req, res) => {
  try {
    res.json({ rates: await getSuggestedRates() });
  } catch (err) {
    throw new AppError(502, 'RATE_PROVIDER_UNAVAILABLE',
      'No se pudo consultar la tasa externa; ingrésala manualmente', err.message);
  }
});

const rateSchema = z.object({
  rate_bs_per_usd: z.coerce.number().positive().max(99_999_999).optional(),
  source: z.enum(['BCV', 'PARALELO']).optional(),
}).refine((b) => (b.rate_bs_per_usd === undefined) !== (b.source === undefined), {
  message: 'Envía rate_bs_per_usd (manual) o source (BCV | PARALELO), no ambos',
});

// PUT /api/settings/rate (organizador) body: { rate_bs_per_usd: 939.32 } | { source: 'BCV' }
router.put('/rate', requireAuth, requireRole('organizador'), async (req, res) => {
  const body = parse(rateSchema, req.body);
  let value = body.rate_bs_per_usd;
  if (body.source) {
    let rates;
    try {
      rates = await getSuggestedRates();
    } catch (err) {
      throw new AppError(502, 'RATE_PROVIDER_UNAVAILABLE',
        'No se pudo consultar la tasa externa; ingrésala manualmente', err.message);
    }
    const found = rates.find((r) => r.source === body.source);
    if (!found) throw AppError.notFound(`La fuente ${body.source} no está disponible`);
    value = found.rate_bs_per_usd;
  }
  await query(
    'INSERT INTO exchange_rates (rate_bs_per_usd, updated_by, source) VALUES ($1, $2, $3)',
    [value.toFixed(4), req.user.id, body.source ?? 'MANUAL'],
  );
  res.status(201).json(await getCurrentRate());
});

export default router;
