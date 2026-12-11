import { app } from './app.js';
import { env } from './config/env.js';
import { startDailyRateJob } from './modules/settings/dailyRate.js';

app.listen(env.port, () => {
  console.log(`API Feria IW escuchando en http://localhost:${env.port}/api`);
  // Intenta traer la tasa BCV al arrancar y reintenta hasta tenerla (escenario 1).
  startDailyRateJob(env.rateRetryMs);
});
