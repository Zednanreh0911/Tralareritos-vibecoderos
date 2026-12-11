# Avances del Frontend — Feria de la IW

> Registro de lo que se ha desarrollado en `frontend/`, lo pendiente y las decisiones tomadas.
> Última actualización: 11/12/2026 (F5 Reporte del día del stand, probado con backend real).
>
> Documentos relacionados:
> - `docs/contrato-api.md` — contrato frontend/backend (**v2**; manda sobre todo lo demás).
> - `docs/backend-avances.md` — avances del backend.
> - `docs/plan-respaldo-tasas.md` — tasa del día sin internet.
> - `documento.md` — plan maestro (roadmap).

---

## ▶️ Retomar aquí (estado al cerrar la sesión del 11/12/2026)

**Rama de trabajo del frontend:** `feat/fe-pos` (ya incluye todo `main` hasta `260ca79`). El backend trabaja en `backend`.
`main` todavía **no** tiene F3/F4/F5: hay que fusionar `feat/fe-pos` → `main` cuando el equipo lo apruebe.

**Lo último que se hizo:**
- **F5 Reporte del día del stand** (`/reports`) terminado y probado contra el backend real (13/13). Como el backend aún no tiene `GET /api/reports/stand`, el front calcula el resumen con las ventas del día (plan B automático ante el 404); cuando el endpoint exista se usa solo, sin cambios.
- F3 Inventario y F4 Caja terminados y **probados contra el backend real con PostgreSQL** (18/18 verificaciones OK, sin errores de consola).
- El backend ya tiene `money.js` idéntico al del front, CRUD de productos y `POST/GET /api/sales`: **coinciden con el front sin cambios**.
- Se separaron las bases: `feria_iw` (app/demo, en `backend/.env`) y `feria_iw_test` (pruebas, en `backend/.env.test`, se borra en cada `npm test`).

**Siguiente tarea:** F2 resto del organizador (resumen general con `GET /api/reports/general`, stands, tasa manual). El resumen general depende de P4 del backend; se puede avanzar con el simulador o con el mismo plan B (`GET /api/sales` sin `stand_id`).

**Para el backend (pendiente de su lado / por acordar):** ver la sección "Por acordar con el backend" más abajo.

### Cómo levantar todo con PostgreSQL (máquina de desarrollo)

```bash
# 1. Backend (http://localhost:4000/api) — backend/.env apunta a feria_iw (tiene la clave, no se sube)
cd backend
npm install
npm run db:setup     # solo la primera vez, o para dejar la base con los datos iniciales
npm start            # o npm run dev

# 2. Frontend (http://localhost:5173)
cd frontend
npm install
npm run dev
```

- `frontend/.env.local` (ignorado por Git) contiene `VITE_USE_MOCKS=false` y `VITE_API_URL=http://localhost:4000/api`. **Bórralo** para volver al servidor simulado.
- Pruebas del backend con clave de PostgreSQL: `PGPASSWORD=<clave> npm test` (nunca escribir la clave en `.env.test`).
- `npm run seed` en `backend/` **borra todo** y deja solo los datos iniciales (útil antes de una demo).

### Prueba de punta a punta de la caja

`frontend/scripts/e2e-caja.mjs` maneja Chrome headless sin dependencias (Node 22+):

```bash
cd frontend
BASE=http://localhost:5173 node scripts/e2e-caja.mjs e2e-capturas
```

⚠️ Crea 2 ventas y el producto "Dona glaseada" **de verdad** en el backend al que apunte el front, y espera los datos del seed (pastelito con stock 1). Correr `npm run seed` antes y después si se usa con `feria_iw`.

### Prueba de punta a punta del reporte

```bash
cd frontend
BASE=http://localhost:5173 API=http://localhost:4000/api node scripts/e2e-reporte.mjs e2e-capturas
```

Registra 2 ventas conocidas por la API y compara la pantalla con los totales esperados. Exige 0 ventas hoy: correr `npm run seed` en `backend/` antes y después.

---

## Resumen

| Roadmap (`documento.md` §3) | Estado |
| :--- | :--- |
| **1.** Setup Vite + Tailwind, login, navbar, mocks | ✅ Hecho |
| Extra: marca oficial de Industrial Week | ✅ Hecho |
| **2.** Inventario + POS + `PaymentModal` (cobro + vuelto mixto) | ✅ Hecho y probado con el backend real + PostgreSQL |
| **3.** Reporte del stand + dashboard del organizador | 🟡 Reporte del stand hecho (con plan B hasta P4); dashboard pendiente |
| **4.** Página QR `/stand/:slug` + alerta de pago móvil repetido | ⏳ Pendiente |
| **5.** PWA + Dexie + `syncEngine` + UI de conflictos | ⏳ Pendiente |

---

## Tareas desarrolladas

### F1. Setup y autenticación
- [x] Vite + React 19 + Tailwind v4 + React Router 7 + lucide-react.
- [x] `utils/money.js` copiado del contrato; verificado contra los ejemplos del §2.
- [x] Cliente HTTP único (`src/api/client.js`): JWT, timeout de 8 s, `ApiError` (respuesta con `{ error, code, details }`) vs `NetworkError` (sin conexión, o 5xx sin `code`).
- [x] Un método por endpoint del contrato (`src/api/endpoints.js`).
- [x] `AuthContext`: la sesión se restaura de `localStorage` **sin llamar al servidor** (abre sin internet); si el backend responde 401, cierra sesión.
- [x] `RateContext`: tasa vigente guardada en `localStorage`, refresco cada 60 s y al volver a la pestaña; normaliza la tasa numérica del backend a string.
- [x] Login con redirección por rol (`emprendedor` → `/pos`, `organizador` → `/organizer`) y rutas protegidas por rol.
- [x] Navbar con tasa del día siempre visible y menú según rol (en móvil, segunda fila).

### F2 (parcial). Organizador
- [x] Pantalla **Tasa del día**: acepta coma o punto, vista previa de $1/$5/$10/$20 en Bs.
- [ ] Resumen general, gestión de stands, modal de tasa manual (`/rate/status`).

### F3. Inventario (`/inventory`)
- [x] Resumen: productos activos, unidades, por agotarse (1–5), agotados.
- [x] Búsqueda, filtro por stock y lista de retirados (soft delete) con "Reactivar".
- [x] Badge de stock: verde > 5, amarillo 1–5, rojo agotado.
- [x] Modal crear/editar: precio en $ con vista previa en Bs, stock con +/− y "Reponer +5/+10/+20".
- [x] Usa `GET/POST/PATCH/DELETE /api/products` del contrato §5.5.

### F4. Caja (`/pos`)
- [x] Grid de productos con precio en $ y Bs y stock restante; no deja agregar más que el stock.
- [x] Carrito con +/−, total en $ y Bs; barra inferior fija en móvil.
- [x] Aviso si no hay tasa descargada (bloquea el cobro) o si la tasa no es de hoy (`is_today: false`).
- [x] `PaymentModal`: congela la tasa y genera el `client_sale_id` una sola vez al abrir.
  - Pagos combinados en Divisas ($), Efectivo (Bs) y Pago Móvil (referencia obligatoria, banco opcional).
  - Cada botón de método agrega una línea con el monto exacto que falta (editable).
  - Vuelto mixto: "Vuelto en $", "Completar restante en Bs", "Restante por Pago Móvil".
  - "Confirmar venta" solo con el cuadre de `checkPayments` (misma tolerancia que el backend).
  - Errores: `DUPLICATE_PAGO_MOVIL` marca la referencia; `STOCK_INSUFICIENTE` / `PRICE_CHANGED` recargan productos; sin conexión permite reintentar sin duplicar.
- [x] Toda venta pasa por `src/services/sales.js` (`saveSale`), donde se conectará el modo offline (F8).
- [x] Probado de punta a punta en Chrome (18 verificaciones) con el simulador **y con el backend real + PostgreSQL**: carrito, $10 con vuelto $1,50, pago mixto Bs + Pago Móvil, referencia repetida bloqueada, último producto agotado, inventario. Script: `frontend/scripts/e2e-caja.mjs`.

### F5. Reporte del día del stand (`/reports`)
- [x] Selector de fecha (hasta hoy, zona Caracas) y botón "Actualizar".
- [x] Resumen: ventas, total en $, total en Bs (suma de cada venta con su tasa congelada) y ventas con conflicto.
- [x] **Cierre de caja** por método: neto = recibido − vuelto, en la moneda del método.
- [x] Ventas del día: hora, tasa, productos, pagos y vueltos (con referencia de Pago Móvil); las ventas en conflicto se marcan y no suman.
- [x] Más vendidos (top 5 por cantidad).
- [x] `src/services/reports.js`: pide `GET /api/reports/stand` y `GET /api/sales?date=` en paralelo; si el reporte da 404 calcula el resumen en el front con `utils/reports.js` (las mismas reglas del contrato §5.7, también las usa el simulador).
- [x] Etiquetas de métodos de pago compartidas entre caja y reporte (`utils/paymentMethods.js`).
- [x] Probado con backend real + PostgreSQL (13 verificaciones, escritorio y móvil). Script: `frontend/scripts/e2e-reporte.mjs`.

### Servidor simulado (`src/api/mock/`)
- [x] Imita al backend según el contrato v2 para trabajar sin él: login, tasa, stands, productos, **ventas completas** (idempotencia, `PRICE_CHANGED`, cuadre con `checkPayments`, pago móvil repetido, stock), historial, reportes, catálogo público.
- [x] Mismos datos que `backend/src/db/seed.js`. Se guarda en `localStorage` (`iw.mockdb.v2`).
- [x] Con `VITE_USE_MOCKS=false` en `frontend/.env.local` se usa el backend real (`VITE_API_URL`, por defecto `http://localhost:4000/api`).

### Marca
- [x] Logo horizontal, mascota y favicons oficiales en `frontend/public/` (copiados de `/logo`, que no se sube a GitHub).
- [x] Paleta marino + naranja casco, Archivo Black + Inter (fuentes locales, funcionan offline), cuadrícula de plano, botones con contorno y sombra sólida.
- [x] Decisión: barra y paneles en marino, área de trabajo en claro para leer bien la caja con luz de día.

---

## Por acordar con el backend

- **Tolerancia del cuadre con tasas altas.** `TOLERANCE_BS_CENTS = 100` (Bs 1,00) se pensó con tasa ~52. Con la tasa real (~939 Bs/$) un centavo de dólar vale Bs 9,39, así que un pago en $ redondeado al centavo puede quedar hasta ~Bs 4,70 por encima o por debajo y no cuadra: la caja obliga a completar esos bolívares con otra línea. El frontend ya redondea lo mejor posible (ej. vuelto de $2,00 y no $1,99), pero para pagos mixtos conviene que la tolerancia sea **medio centavo de dólar en Bs**: `max(100, ceil(usdToBs(1, rateE4) / 2))`. Es un cambio a `money.js` y debe hacerse en los dos lados a la vez.
- Crear la cuenta del emprendedor desde `POST /api/stands` (ver contrato §5.4).
- Detalle menor: el mensaje de `DUPLICATE_PAGO_MOVIL` del backend no incluye la hora de la venta original (`details.used_at` sí viene); el front lo muestra igual.

### Lo que el frontend necesita del backend, en orden
1. **P4 Reportes:** `GET /api/reports/stand` y `GET /api/reports/general` (F5 y dashboard del organizador).
2. **P5 Catálogo público + `GET /api/payments/check-reference`** (F6–F7).
3. **P6 Sync offline** `POST /api/sales/sync` (F8).

---

## Cómo levantarlo

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173
```

Sin `frontend/.env.local` usa el servidor simulado; con él, el backend real (ver "Retomar aquí").

Usuarios (clave `feria123`): `organizador@feria.com`, `arepas@feria.com`, `artesania@feria.com`
(en modo demo hay botones de acceso rápido en el login).

---

## Siguientes pasos

1. **F2** Resto del organizador: resumen general, stands y modal de tasa manual (`/rate/status`).
2. **F6–F7** Catálogo QR público y alerta de pago móvil repetido al escribir la referencia.
3. **F8** Modo offline (PWA + IndexedDB + sincronización).

---

## Historial

| Fecha | Commit | Cambio |
| :--- | :--- | :--- |
| 11/12/2026 | `727dc4d` | Contrato API v1 |
| 11/12/2026 | `2bb06fd` | Base del frontend, login por rol, navbar, tasa del día, servidor simulado |
| 11/12/2026 | `2c23273` | Contrato v2 alineado con el backend |
| 11/12/2026 | `aea5608` | Marca oficial de Industrial Week |
| 11/12/2026 | `df9820c` | F3 Inventario + F4 Caja (rama `feat/fe-pos`); logo sin lema en la barra |
| 11/12/2026 | — | F3/F4 probados con backend real y PostgreSQL; script e2e en `frontend/scripts/` |
| 11/12/2026 | — | F5 Reporte del día del stand, con plan B hasta que exista `/reports/stand` |
