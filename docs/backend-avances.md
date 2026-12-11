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
| **1.** Esquema, seed, auth + roles, tasa del día | ✅ Hecho |
| Extra: tasa automática desde DolarApi + respaldo sin internet | ✅ Hecho |
| **2.** CRUD de productos + `POST /api/sales` (moneda dual, vuelto mixto) | ✅ Hecho |
| **3.** Reporte por stand y reporte general | ⏳ Pendiente (el frontend los calcula) |
| **4.** Catálogo público QR + pago móvil repetido | ✅ Hecho (QR público; pago móvil validado en ventas/sync) |
| **5.** Sync offline idempotente + `/bootstrap` | ✅ Hecho |

Pruebas: **167 pasando, 0 fallando** (`cd backend && npm test`). Cobertura del código de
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

### T7. Stands y emprendedores (Paso B3)
- [x] `GET /api/stands` — organizador, con sus dueños.
- [x] `POST /api/stands` — organizador; genera el slug desde el nombre (sin acentos) y acepta opcionalmente `entrepreneur: { name, email, password }` para crear la cuenta del emprendedor en la misma transacción.
- [x] `POST /api/stands/:id/entrepreneurs` — organizador; añade un usuario `emprendedor` a un stand existente.
- [x] `PATCH /api/stands/:id` — organizador; nombre, descripción, activo.

### T8. Pruebas automáticas
- [x] `node:test` + `supertest` contra una BD aislada `feria_iw_test` (`.env.test`), que se crea sola.
- [x] DolarApi simulado (mock de `fetch`): no requieren internet.
- [x] `test/unit/`: utilidades y middlewares. `test/api/`: cada endpoint (casos felices, validaciones, 401/403/404/409/422/502), restricciones de la BD, transacciones y los dos escenarios sin internet.
- [x] Verificado que detectan fallos (al romper permisos o el login a propósito, las pruebas fallan).

### T9. Utilidad de dinero y Productos (Paso B4)
- [x] `src/utils/money.js` copiado exactamente del contrato (§2), con pruebas unitarias (`test/unit/money.test.js`).
- [x] `GET /api/products?stand_id=&include_inactive=` (emprendedor: su stand; organizador: `stand_id` obligatorio).
- [x] `POST /api/products`, `PATCH /api/products/:id`, `DELETE /api/products/:id` (soft delete `active = false`, `204`) con control de dueño del stand.

### T10. Ventas (Paso B5)
- [x] `POST /api/sales` (`emprendedor`) en una transacción: idempotencia por `client_sale_id` (`200` + `already_existed: true`), validación de `rate_applied` (`422 INVALID_RATE`, acepta string o número), precios (`409 PRICE_CHANGED`), cuadre con `checkPayments` (`422 PAYMENT_MISMATCH`), pago móvil duplicado (`409 DUPLICATE_PAGO_MOVIL`) y descuento atómico de stock (`WHERE stock >= qty`, ordenado por `product_id`, `409 STOCK_INSUFICIENTE`).
- [x] Validación de bancos nacionales (`src/utils/banks.js`, códigos BCV/SUDEBAN): `bank_code` obligatorio y validado en `PAGO_MOVIL` (`IN`), más `GET /api/payments/banks` para el desplegable del frontend.
- [x] `GET /api/sales?date=&stand_id=&status=` con filtro de fecha en `America/Caracas` y orden `sold_at DESC`.

### T11. Catálogo público QR (Paso B7)
- [x] `GET /api/public/stands/:slug/catalog` — público; devuelve `stand`, `rate_bs_per_usd` y productos activos con `price_bs_cents` e `in_stock` (`404 STAND_NOT_FOUND` si no existe o está inactivo).
- [x] `GET /api/public/catalog` — público; catálogo completo de stands activos.

### T12. Sync offline (Paso B9)
- [x] `GET /api/sync/bootstrap` — `emprendedor`; snapshot con `server_time`, `rate_bs_per_usd`, `stand`, productos activos y `recent_pago_movil_refs` del día (zona Caracas).
- [x] `POST /api/sync/sales` — `emprendedor`; hasta 100 ventas, cada una en su propia transacción, devolviendo `COMPLETED`, `ALREADY_SYNCED`, `CONFLICT_STOCK` (prioridad sobre pago), `CONFLICT_PAYMENT` o `REJECTED`.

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
| POST | `/api/stands/:id/entrepreneurs` | organizador |
| PATCH | `/api/stands/:id` | organizador |
| GET | `/api/products` | autenticado |
| POST | `/api/products` | autenticado |
| PATCH | `/api/products/:id` | autenticado (dueño u organizador) |
| DELETE | `/api/products/:id` | autenticado (dueño u organizador) |
| POST | `/api/sales` | emprendedor |
| GET | `/api/sales` | autenticado |
| GET | `/api/payments/banks` | público |
| GET | `/api/public/stands/:slug/catalog` | público |
| GET | `/api/public/catalog` | público |
| GET | `/api/sync/bootstrap` | emprendedor |
| POST | `/api/sync/sales` | emprendedor |

Formato exacto de cada respuesta: `backend/README.md` y `docs/contrato-api.md` (v2).

---

## Para el frontend (lógica de roles y cambios recientes)

1. **Roles de la aplicación:**
   - **`organizador`:** gestiona toda la feria desde su panel: configura la tasa (`/api/settings/rate*`), crea/edita stands (`GET/POST/PATCH /api/stands`), añade emprendedores (al crear el stand con `entrepreneur` en `POST /api/stands`, o sobre un stand existente con `POST /api/stands/:id/entrepreneurs`), administra productos de cualquier stand (`?stand_id=`) y consulta ventas (`GET /api/sales`). **No** cobra en caja (`POST /api/sales` responde `403 FORBIDDEN`).
   - **`emprendedor`:** accede al apartado de cobro/caja (`POST /api/sales`) y a la gestión de productos y ventas de **su propio stand** (`GET/POST/PATCH/DELETE /api/products`, `GET /api/sales`).
2. **Pago Móvil con banco nacional obligatorio:**
   - Consumir `GET /api/payments/banks` (público) para poblar el desplegable con los 27 bancos oficiales (BCV/SUDEBAN).
   - En `POST /api/sales` y `POST /api/sync/sales`, cuando `method === "PAGO_MOVIL"` y `direction === "IN"`, ahora **`bank_code` es obligatorio** (y se valida contra la lista oficial; si falta o no es válido → `400 VALIDATION_ERROR` en `/sales` o `REJECTED` en `/sync/sales`).
3. **Sync offline y Catálogo público QR ya disponibles:**
   - `GET /api/sync/bootstrap` y `POST /api/sync/sales` listos según el contrato §7.
   - `GET /api/public/stands/:slug/catalog` (y `GET /api/public/catalog`) listos según el contrato §6.1.

---

## Diferencias pendientes con `docs/contrato-api.md` (v2)

El contrato v2 se alineó con lo implementado en el backend (`docs/frontend-avances.md` §"Para el backend").
- [x] Copiar `utils/money.js` del contrato (sección 2).
- [x] `POST /api/stands` acepta opcionalmente `entrepreneur: { name, email, password }` y crea el usuario emprendedor en la misma transacción.

---

## Tareas pendientes (siguientes pasos)

*(P1, P2 y P3 completadas; siguiente paso: P4 Reportes).*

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
