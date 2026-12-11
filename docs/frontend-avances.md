# Avances del Frontend — Feria de la IW

> Registro de lo que se ha desarrollado en `frontend/`, lo pendiente y las decisiones tomadas.
> Última actualización: 11/12/2026 — estado final: reto completo + animaciones, todo en `main`.
>
> Documentos relacionados:
> - `docs/contrato-api.md` — contrato frontend/backend (**v2**; manda sobre todo lo demás).
> - `docs/backend-avances.md` — avances del backend.
> - `docs/plan-respaldo-tasas.md` — tasa del día sin internet.
> - `documento.md` — plan maestro (roadmap).

---

## ▶️ Retomar aquí (estado final, 11/12/2026)

**Proyecto cerrado: todo el reto + las animaciones están en `main`** (igual a `feat/fe-pos`). No hay cambios sin subir. Servidores apagados; la base `feria_iw` quedó con los datos iniciales (`npm run seed`).

**Últimas pruebas, todas en verde contra el backend real:** caja 19/19, reporte 13/13, organizador 22/22, sin internet 18/18 (build), catálogo 11/11 (simulador).

⚠️ Para correr el e2e sin internet con el build en `:4173`, el backend debe aceptar ese origen: `CORS_ORIGIN="http://localhost:5173,http://localhost:4173,http://localhost:5174" npm start` en `backend/` (sin tocar `.env`).

**Para empezar algo nuevo:**
1. `git checkout feat/fe-pos && git pull origin main` (y `git fetch` para ver si el backend subió algo en `backend`/`main`; leer `docs/backend-avances.md`).
2. `cd frontend && npm install` (librerías nuevas: `dexie`, `vite-plugin-pwa`).
3. Levantar: `cd backend && npm start` (puerto 4000) y `cd frontend && npm run dev` (5173). `frontend/.env.local` ya apunta al backend real.

**Estado de los requisitos:** roles, inventario, cobro Bs/$ con tasa BCV y vuelto mixto, efectivo/Pago Móvil (con banco)/divisas, reporte por stand y general, catálogo QR, Pago Móvil repetido y el giro "Se fue el internet": ✅ todo, probado contra el backend real. Responsivo medido a 360 y 390 px.

**Últimas pruebas en verde:** backend 167/167; e2e caja 19/19, reporte 13/13, organizador 19/19, catálogo 11/11 (backend real), sin internet 18/18 (backend real, también por el túnel) y 19/19 (simulador).

**Lo último que se hizo (sesión del 11/12):**
- **F8 Vender sin internet** (ver sección F8) con el `/sync/*` del backend `393fcce`.
- **Catálogo QR**: solo dice "Este stand no existe" con `STAND_NOT_FOUND`; otro 404 (backend viejo sin la ruta) muestra el error real y "Reintentar". ⚠️ Si el catálogo o la sincronización dan "Ruta no encontrada", el backend está corriendo con código viejo: reiniciarlo.
- **Barra superior en teléfonos**: ya no corre la página de lado (logo/márgenes/tasa compactos bajo 640 px; un solo contador de conexión en teléfono).
- **Túnel para probar desde internet** (ver "Túnel" abajo).

**Pendiente opcional (nada obligatorio):**
- F7: aviso de Pago Móvil repetido *mientras se escribe* la referencia (hoy se bloquea al confirmar). Necesita `GET /api/payments/check-reference` del backend, o usar las refs locales de `/sync/bootstrap`.
- Backend: `GET /api/reports/stand` y `/reports/general` (el front ya calcula sin ellos); guardar los pagos de las ventas `CONFLICT_*` en `/sync/sales`.

**Antes de una demo:** `npm run seed` en `backend/`; para el giro usar el build (el service worker no existe en `npm run dev`).

### Túnel (probar desde un teléfono por internet)

```bash
cd backend && npm start                         # puerto 4000
cd frontend && npm run tunel:build && npm run tunel:preview   # build con /api relativo, puerto 4173
"C:/Program Files (x86)/cloudflared/cloudflared.exe" tunnel --url http://localhost:4173
```
El túnel (Cloudflare, sin cuenta) da un enlace `https://….trycloudflare.com` que **cambia cada vez**. Solo se expone el front; Vite reenvía `/api` al backend local (`vite.config.js`, `.env.tunel`) → un solo dominio, sin CORS y sin abrir el puerto 4000. El HTTPS hace que funcione el modo sin internet en el teléfono. Tras un build nuevo, en el teléfono puede hacer falta recargar dos veces (service worker).

**QR desde teléfonos:** con `localhost` el QR no abre en un teléfono. Levantar el front con `npm run dev:red` (expone la IP de la red) y abrir la app con esa IP, o poner `VITE_PUBLIC_URL=http://<ip>:5173` en `frontend/.env.local`. El backend también debe aceptar esa IP en CORS.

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

### Pruebas del organizador y del catálogo

```bash
cd frontend
# Simulador en otro puerto (para el aviso de tasa y el catálogo)
VITE_USE_MOCKS=true npx vite --port 5174 --bypass-lock
# Organizador contra el backend real (+ simulador); seed antes y después
MOCK_BASE=http://localhost:5174 node scripts/e2e-organizador.mjs e2e-capturas
# Catálogo QR: con el simulador, o con el backend real (MODE=api; seed antes y después)
BASE=http://localhost:5174 node scripts/e2e-catalogo.mjs e2e-capturas
MODE=api BASE=http://localhost:5173 API=http://localhost:4000/api node scripts/e2e-catalogo.mjs e2e-capturas
```

### Prueba del modo sin internet (F8)

Necesita el **build** (el service worker no existe en `npm run dev`):

```bash
cd frontend
npm run build && npx vite preview --port 4173        # VITE_USE_MOCKS=false + VITE_API_URL para el backend real
MODE=api BASE=http://localhost:4173 API=http://localhost:4000/api node scripts/e2e-offline.mjs e2e-capturas
# o con el simulador: VITE_USE_MOCKS=true npm run build … y MODE=mock
```
Corta la red de Chrome, vende 2 (incluido el último pastelito), recarga sin internet, otro equipo vende ese mismo pastelito, vuelve la red y comprueba: 0 pendientes, conflicto visible, reenvío sin duplicar, y en el servidor cada venta una sola vez. Con `MODE=api` correr `npm run seed` en `backend/` antes y después.
Los scripts nuevos comparten `scripts/lib/browser.mjs` (Chrome headless sin dependencias).

---

## Resumen

| Roadmap (`documento.md` §3) | Estado |
| :--- | :--- |
| **1.** Setup Vite + Tailwind, login, navbar, mocks | ✅ Hecho |
| Extra: marca oficial de Industrial Week | ✅ Hecho |
| **2.** Inventario + POS + `PaymentModal` (cobro + vuelto mixto) | ✅ Hecho y probado con el backend real + PostgreSQL |
| **3.** Reporte del stand + dashboard del organizador | ✅ Hecho (con plan B hasta P4) |
| **4.** Página QR `/stand/:slug` + alerta de pago móvil repetido | ✅ Catálogo QR probado con el backend real; 🟡 alerta al escribir la referencia pendiente (el duplicado ya se bloquea al confirmar) |
| **5.** PWA + Dexie + `syncEngine` + UI de conflictos | ✅ Hecho y probado con el backend real |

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

### F2. Organizador
- [x] **Resumen de la feria** (`/organizer`): fecha, totales, dinero por método de toda la feria y tabla por stand (ventas, total, neto por método, conflictos). `getGeneralDayReport` usa `/reports/general` o, con 404, `GET /api/sales` + `GET /api/stands`.
- [x] **Tasa del día**: formulario compartido (`RateForm`) con vista previa; botón "Usar BCV (oficial)" desde `/rate/suggested` (oculto si el servidor no tiene internet). **Solo BCV**: la tasa paralela no se ofrece.
- [x] **Aviso "Falta la tasa de hoy"** (`RateStatusGate`): al entrar el organizador se consulta `/rate/status`; si `requires_manual_rate`, modal con el mensaje, la última tasa conocida, carga manual y "Reintentar BCV".
- [x] **Stands** (`/organizer/stands`): crear con cuenta del emprendedor (nombre, correo, clave), editar, activar/desactivar, QR. Si el backend devuelve `owners: []`, avisa que el stand quedó sin cuenta.

### F6. Catálogo por QR (`/stand/:slug`, sin sesión)
- [x] Página pública móvil: nombre y descripción del stand, tasa BCV del día, productos con precio en $ y en Bs, "Agotado" y "Quedan N" (≤ 5), búsqueda si hay más de 6.
- [x] Dinámico: se refresca cada 60 s y al volver a la pestaña, así los Bs siguen la tasa vigente y el stock.
- [x] Sin conexión muestra la última copia guardada (`localStorage`) con aviso.
- [x] `StandQrModal`: QR generado en el navegador (librería `qrcode`, funciona sin internet), copiar enlace, abrir e imprimir cartel. Avisa si el enlace usa `localhost`.
- [x] Enlace configurable con `VITE_PUBLIC_URL`; `npm run dev:red` para exponer el front en la red local.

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
  - Pagos combinados en Divisas ($), Efectivo (Bs) y Pago Móvil (referencia y **banco obligatorios** al cobrar; banco de la lista oficial, opcional en un vuelto).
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

### F8. Vender sin internet (giro de las 12:30)
- [x] **Cola local** (`src/offline/`, IndexedDB con Dexie, una base por usuario `iw-offline-<id>`): si no hay conexión (o la red falla a mitad del cobro) la venta se guarda en el equipo como `PENDING_SYNC`. Todo pasa por `services/sales.js → saveSale()`.
- [x] **No vender dos veces el último:** stock local = copia del servidor − ventas pendientes − ventas ya enviadas que la copia aún no refleja. Sin conexión no se puede vender más de lo que queda en el equipo.
- [x] **Pago Móvil repetido sin conexión:** se compara con las referencias del día (`recent_pago_movil_refs` de `/sync/bootstrap`) y con las de la cola.
- [x] **Sincronización** (`offline/syncEngine.js`): automática al volver la red (evento `online` + ping al servidor cada 15 s), al entrar, y con el botón "Sincronizar ahora". Lotes de 100 a `POST /api/sync/sales` ordenados por `sold_at`; con un candado para no sincronizar dos veces a la vez. Resultados §7.2: `COMPLETED`/`ALREADY_SYNCED` → enviada; `CONFLICT_STOCK`/`CONFLICT_PAYMENT`/`REJECTED` → conflicto; red caída → sigue pendiente. Plan B si el backend no tuviera `/sync/sales` (404): reenvía cada venta por `POST /api/sales` (también idempotente).
- [x] **Sin duplicar:** el `client_sale_id` se crea una vez por cobro; reintentos y reenvíos devuelven `ALREADY_SYNCED`.
- [x] **Interfaz:** indicador En línea / Sin conexión en la barra con contadores, franja "Modo sin conexión", pantalla "Venta guardada sin conexión", panel de ventas por enviar / con conflicto / enviadas ("Ya lo resolví"), aviso de conflictos en la caja y de ventas sin enviar en el reporte (se recarga solo al sincronizar).
- [x] **PWA** (`vite-plugin-pwa`, solo en el build): la app abre aunque se recargue sin internet; la API nunca se guarda en caché.
- [x] Simulador con `/sync/bootstrap` y `/sync/sales`; DevTools → Network → Offline apaga también el simulador.

### Servidor simulado (`src/api/mock/`)
- [x] Imita al backend según el contrato v2 para trabajar sin él: login, tasa, stands, productos, **ventas completas** (idempotencia, `PRICE_CHANGED`, cuadre con `checkPayments`, pago móvil repetido, stock), historial, reportes, catálogo público.
- [x] Mismos datos que `backend/src/db/seed.js`. Se guarda en `localStorage` (`iw.mockdb.v2`).
- [x] Con `VITE_USE_MOCKS=false` en `frontend/.env.local` se usa el backend real (`VITE_API_URL`, por defecto `http://localhost:4000/api`).

### Animaciones (estética)
- [x] Solo CSS (`src/index.css`, sección "Animaciones"): sin librerías, funcionan sin internet; con "reducir movimiento" del sistema se apagan.
- [x] **Login:** engranajes del icono girando al fondo con paralaje del mouse, mascota flotando (≥ 1280 px), titular que sube línea por línea, subrayado naranja en "caja", etiquetas que aparecen y flotan, cinta de precaución que corre, tarjeta que entra con su sombra, sacudida al equivocarse y **telón** marino con la mascota ("¡A vender!" / "¡Bienvenido!") antes de navegar (~0,75 s).
- [x] **Resto:** páginas con fundido, títulos que suben, tarjetas y listas en cascada (`.stagger`), modales que suben como hoja en el teléfono, contador del carrito y total que rebotan, destello en "Cobrar", y en "Venta registrada" sello + anillo + confeti de la marca.
- [x] Los e2e esperan a salir de `/login` (por el telón) en vez de un tiempo fijo.

### Marca
- [x] Logo horizontal, mascota y favicons oficiales en `frontend/public/` (copiados de `/logo`, que no se sube a GitHub).
- [x] Paleta marino + naranja casco, Archivo Black + Inter (fuentes locales, funcionan offline), cuadrícula de plano, botones con contorno y sombra sólida.
- [x] Decisión: barra y paneles en marino, área de trabajo en claro para leer bien la caja con luz de día.

---

## Por acordar con el backend

- **Tolerancia del cuadre con tasas altas.** `TOLERANCE_BS_CENTS = 100` (Bs 1,00) se pensó con tasa ~52. Con la tasa real (~939 Bs/$) un centavo de dólar vale Bs 9,39, así que un pago en $ redondeado al centavo puede quedar hasta ~Bs 4,70 por encima o por debajo y no cuadra: la caja obliga a completar esos bolívares con otra línea. El frontend ya redondea lo mejor posible (ej. vuelto de $2,00 y no $1,99), pero para pagos mixtos conviene que la tolerancia sea **medio centavo de dólar en Bs**: `max(100, ceil(usdToBs(1, rateE4) / 2))`. Es un cambio a `money.js` y debe hacerse en los dos lados a la vez.
- Detalle menor: el mensaje de `DUPLICATE_PAGO_MOVIL` del backend no incluye la hora de la venta original (`details.used_at` sí viene); el front lo muestra igual.

- **Ventas en conflicto sin pagos:** `/sync/sales` guarda las ventas `CONFLICT_*` sin sus `sale_payments`. Está bien para el reporte (solo suma `COMPLETED`), pero el organizador no podría ver cuánto dinero hay que devolver. Si se quiere mostrar, guardar también los pagos.

### Lo que el frontend necesita del backend, en orden
1. ~~P6 Sync offline~~ ✅ y ~~P5 Catálogo público~~ ✅ (`393fcce`, probados con el front).
2. `GET /api/payments/check-reference` (F7, aviso al escribir la referencia).
3. **P4 Reportes:** `GET /api/reports/stand` y `GET /api/reports/general`. El front ya funciona sin ellos (plan B), así que es lo menos urgente.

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

1. **F7** (opcional) Alerta de pago móvil repetido al escribir la referencia (`/payments/check-reference`).
2. Lo nuevo que pida el usuario en la próxima sesión.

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
| 11/12/2026 | — | F2 panel del organizador (solo tasa BCV) y F6 catálogo por QR |
| 11/12/2026 | `546505d` | F8 vender sin internet (Dexie + sync + PWA); probado con el sync del backend `393fcce` |
| 11/12/2026 | `088be8c` | Todo a `main`: F8, arreglo del catálogo QR, túnel, barra responsiva |
| 11/12/2026 | — | Animaciones: login con telón, cascadas, modales y confeti de venta (rama `feat/fe-pos`) |
