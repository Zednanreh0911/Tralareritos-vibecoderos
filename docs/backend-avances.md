# Avances del Backend — Feria de la IW

> Registro de lo que se ha desarrollado en `backend/`, lo pendiente y las decisiones tomadas.
> Rama de trabajo: `backend`. Última actualización: 11/12/2026.
>
> Documentos relacionados:
> - `documento.md` — plan maestro (roadmap).
> - `docs/contrato-api.md` — contrato frontend/backend (manda sobre todo lo demás).
> - `docs/plan-respaldo-tasas.md` — plan de la tasa del día sin internet.
> - `backend/README.md` — cómo levantar, probar y lista de endpoints.

---

## Resumen

| Roadmap (`documento.md` §3) | Estado |
| :--- | :--- |
| **1.** Esquema, seed, auth + roles, tasa del día | ✅ Hecho (falta alinear formato al contrato) |
| Extra: tasa automática desde DolarApi + respaldo sin internet | ✅ Hecho |
| **2.** CRUD de productos + `POST /api/sales` (moneda dual, vuelto mixto) | ⏳ Pendiente |
| **3.** Reporte por stand y reporte general | ⏳ Pendiente |
| **4.** Catálogo público QR + pago móvil repetido | ⏳ Pendiente |
| **5.** Sync offline idempotente + `/bootstrap` | ⏳ Pendiente |

Pruebas: **123 pasando, 0 fallando** (`cd backend && npm test`). Cobertura del código de
endpoints, middlewares y utilidades: 100 % de líneas.

---

## Tareas desarrolladas

### T1. Setup del proyecto (Paso B1)
- [x] Proyecto Node.js (ES modules) con Express 5, `pg`, `zod`, `jsonwebtoken`, `bcryptjs`, `cors`.
- [x] Variables de entorno con `--env-file` de Node (sin `dotenv`): `.env.example`, `src/config/env.js`.
- [x] Pool de PostgreSQL y helper `withTransaction` (BEGIN/COMMIT/ROLLBACK): `src/config/db.js`.
- [x] Runner de migraciones propio con tabla `schema_migrations`: `src/db/migrate.js`.
- [x] Scripts npm: `dev`, `start`, `migrate`, `seed`, `db:setup`, `test`, `test:coverage`.

### T2. Esquema de base de datos (Paso B1)
- [x] `001_init.sql`: `stands`, `users`, `exchange_rates`, `products`, `sales`, `sale_items`, `sale_payments`.
- [x] Todo dinero en centavos (`INTEGER`), tasa en `NUMERIC(12,4)`.
- [x] Reglas extra en la BD (protección aunque falle el código):
  - stock nunca negativo (`CHECK stock >= 0`);
  - un emprendedor siempre tiene stand;
  - `DIVISA_USD` ↔ `USD`, `EFECTIVO_BS`/`PAGO_MOVIL` ↔ `BS`;
  - pago móvil `IN` siempre con referencia.
- [x] `002_rate_source.sql`: columna `exchange_rates.source` (`MANUAL` | `BCV` | `PARALELO`).

### T3. Datos de demo (Paso B1)
- [x] `src/db/seed.js`: 1 organizador, 2 stands con su emprendedor, 8 productos (incluye stock 1 y 0), tasa inicial.
- [x] Contraseña de todos: `feria123`. ⚠️ El seed borra todo antes de sembrar.

### T4. Autenticación y roles (Paso B2)
- [x] `POST /api/auth/login` → `{ token, user }` (email sin distinguir mayúsculas; mismo mensaje si el email no existe o la clave es incorrecta).
- [x] `GET /api/auth/me` → `{ user }`.
- [x] Middleware `requireAuth` (JWT Bearer, 12 h) y `requireRole(...)`.
- [x] Errores uniformes `{ error, code, details }` (`src/middlewares/errorHandler.js`).

### T5. Tasa del día (Paso B3)
- [x] `GET /api/settings/rate` — público. Incluye `source`, `rate_date`, `is_today`.
- [x] `PUT /api/settings/rate` — organizador. Manual `{ rate_bs_per_usd }` o desde DolarApi `{ source: "BCV" | "PARALELO" }`.
- [x] Nunca se modifica una tasa anterior: cada cambio es una fila nueva (sirve para validar ventas offline).

### T6. Tasa automática y respaldo sin internet (extra)
Detalle completo en `docs/plan-respaldo-tasas.md`.
- [x] Consulta a DolarApi (`https://ve.dolarapi.com/v1/dolares`) con timeout de 8 s y caché de 5 min: `src/modules/settings/rateProviders.js`.
- [x] `GET /api/settings/rate/suggested` — organizador: tasas BCV y paralelo.
- [x] Job al arrancar el servidor: intenta traer la tasa BCV y reintenta cada `RATE_RETRY_MS` (10 min) hasta tener la de hoy (zona `America/Caracas`): `src/modules/settings/dailyRate.js`.
- [x] `GET /api/settings/rate/status` — organizador: si no hay tasa de hoy y DolarApi falla → `requires_manual_rate: true` + mensaje explicando el problema + última tasa conocida. `?retry=true` fuerza reintento.
- [x] Nunca pisa una tasa ingresada a mano; nunca inventa una tasa.
- [x] Bloqueo (`pg_advisory_xact_lock`) para no insertar dos tasas automáticas a la vez.
- [x] Escenario 2: con la tasa ya guardada, nada depende de internet.

### T7. Stands (Paso B3)
- [x] `GET /api/stands` — organizador, con sus dueños.
- [x] `POST /api/stands` — organizador; genera el slug desde el nombre (sin acentos).
- [x] `PATCH /api/stands/:id` — organizador; nombre, descripción, activo.

### T8. Pruebas automáticas
- [x] `node:test` + `supertest` contra una BD aislada `feria_iw_test` (`.env.test`), que se crea sola.
- [x] DolarApi simulado (mock de `fetch`): no requieren internet.
- [x] `test/unit/`: utilidades y middlewares. `test/api/`: cada endpoint (casos felices, validaciones, 401/403/404/409/502), restricciones de la BD, transacciones y los dos escenarios sin internet.
- [x] Verificado que detectan fallos (al romper permisos o el login a propósito, las pruebas fallan).

---

## Endpoints disponibles hoy

| Método | Ruta | Acceso |
| :--- | :--- | :--- |
| GET | `/api/health` | público |
| POST | `/api/auth/login` | público |
| GET | `/api/auth/me` | autenticado |
| GET | `/api/settings/rate` | público |
| GET | `/api/settings/rate/status` | organizador |
| GET | `/api/settings/rate/suggested` | organizador |
| PUT | `/api/settings/rate` | organizador |
| GET | `/api/stands` | organizador |
| POST | `/api/stands` | organizador |
| PATCH | `/api/stands/:id` | organizador |

Formato exacto de cada respuesta: `backend/README.md`.

---

## Diferencias pendientes con `docs/contrato-api.md`

Lo implementado se hizo antes de que existiera el contrato. Falta alinear:

- [ ] `GET /api/health`: `time` → `server_time`.
- [ ] Tasa como string con 4 decimales (`"52.5000"`), campo `updated_by` → `updated_by_name`, `PUT` responde `200` (hoy `201`).
- [ ] Errores de validación en `details.issues` (hoy `details` es la lista).
- [ ] Token vencido → `TOKEN_EXPIRED` (hoy `UNAUTHORIZED`).
- [ ] Error 500 → `INTERNAL_ERROR` (hoy `INTERNAL`).
- [ ] Stands: `entrepreneur` (objeto o `null`) en lugar de `owners` (lista); `POST` debe poder crear el usuario emprendedor.
- [ ] Slug o email repetido → `409` con el código del contrato (hoy `DUPLICATE_SLUG`).
- [ ] Seed: `emprendedor1@feria.com` (`dulces-maria`), `emprendedor2@feria.com` (`artesania-luis`), tasa `"52.5000"`.
- [ ] Copiar `utils/money.js` del contrato (sección 2).

Lo que el backend tiene **de más** y habría que agregar al contrato (por PR):
`/rate/status`, `/rate/suggested`, `PUT /rate` con `source`, campos `source`/`rate_date`/`is_today`,
`PATCH /api/stands/:id`, códigos `BAD_JSON`, `DUPLICATE` y `RATE_PROVIDER_UNAVAILABLE`.

---

## Tareas pendientes (siguientes pasos)

### P1. Alinear con el contrato
- [ ] Todo lo de la sección anterior, con sus pruebas actualizadas.

### P2. Productos (Paso B4)
- [ ] `GET /api/products?stand_id=` (emprendedor: los suyos; organizador: `stand_id` obligatorio).
- [ ] `POST`, `PATCH /api/products/:id`, `DELETE` (soft delete) con control de dueño del stand.

### P3. Ventas (Paso B5)
- [ ] `POST /api/sales` en una transacción: idempotencia por `client_sale_id`, validar `rate_applied` y precios, cuadre con `checkPayments`, descuento atómico de stock (`stock >= qty`, ordenado por `product_id`).
- [ ] `GET /api/sales?date=&stand_id=&status=`.

### P4. Reportes (Paso B6)
- [ ] `GET /api/reports/stand` y `GET /api/reports/general` (solo ventas `COMPLETED`, fechas en zona Caracas, neto por método).

### P5. Suma puntos (Pasos B7–B8)
- [ ] `GET /api/public/stands/:slug/catalog`.
- [ ] Índice único de pago móvil + `GET /api/payments/check-reference`.

### P6. Giro offline (Paso B9)
- [ ] `GET /api/sync/bootstrap` y `POST /api/sync/sales` (una transacción por venta, `CONFLICT_STOCK` / `CONFLICT_PAYMENT` / `REJECTED`).

---

## Historial

| Fecha | Commit | Cambio |
| :--- | :--- | :--- |
| 11/12/2026 | `0085b1f` | Setup, esquema MVP, seed, auth/roles, tasa del día y stands |
| 11/12/2026 | `b60e1ee` | Pruebas de todos los endpoints, middlewares y utilidades |
| 11/12/2026 | `af5f1bd` | Tasa del día con respaldo sin internet |
| 11/12/2026 | `3472d95` | Plan de respaldo de tasas y sus pruebas |
| 11/12/2026 | — | Rama consolidada como `backend` y mezclada en `main` |
