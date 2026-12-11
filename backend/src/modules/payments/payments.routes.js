import { Router } from 'express';
import { NATIONAL_BANKS } from '../../utils/banks.js';

const router = Router();

// GET /api/payments/banks — público (lista desplegable para Pago Móvil)
router.get('/banks', (_req, res) => {
  res.json({ banks: NATIONAL_BANKS });
});

export default router;
