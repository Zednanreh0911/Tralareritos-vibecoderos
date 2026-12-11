# Plan Maestro de Desarrollo — Sistema para la Feria de la IW (Reto B)

> **Evento:** Hello World; Cup 2026 — Categoría Senior  
> **Stack:** PostgreSQL + Node.js (Backend) | React + Vite (Frontend)  
> **Equipo:** 2 desarrolladores trabajando en paralelo sobre GitHub (`main`)

---

## 0. Visión General, Flujo en GitHub y Contratos Compartidos

### Alcance por Etapas
1. **Etapa 1 — MVP (Requisitos Obligatorios):**
   - Autenticación y roles: `organizador` y `emprendedor` (asociado a un stand).
   - Catálogo e inventario por stand (el stock baja automáticamente al confirmar venta).
   - Tasa del día configurable por el `organizador` (con congelamiento de tasa por venta).
   - Cobro en **Bs** y **$** (efectivo Bs, pago móvil, divisas/$ efectivo), pagos combinados y **vuelto mixto**.
   - Reporte del día por stand (emprendedor) y reporte consolidado general (organizador).
2. **Etapa 2 — Post-MVP Parte A (Suma Puntos):**
   - Catálogo público por **QR** para el comprador (por stand o feria completa).
   - Detección automática de **pagos móviles repetidos** (por número de referencia).
3. **Etapa 3 — Post-MVP Parte B (Giro Offline `"Se fue el internet"`):**
   - Venta completa sin conexión (PWA + IndexedDB).
   - Sincronización al volver internet **sin duplicar ni perder ventas** (idempotencia por `client_sale_id`).
   - **Sin vender dos veces el último producto** (descuento optimista local + verificación atómica en PostgreSQL con manejo explícito de conflictos de stock).

---

### Estructura del Repositorio y Flujo en GitHub
Ambos trabajan en el mismo repositorio con carpetas separadas para evitar conflictos de merge:

```text
HELLO WORLD CUP/
├── backend/          # Dueño: Compañero Backend (Node.js + PostgreSQL)
├── frontend/         # Dueño: Compañero Frontend (React + Vite)
├── docs/             # Contratos o colecciones de prueba compartidas
├── documento.md      # Este plan
└── README.md
```

**Reglas de GitHub para avanzar rápido sin pisarse:**
1. **Ramas por feature:** nunca desarrollar directo en `main`.
   - Backend trabaja en ramas `feat/be-<modulo>` (ej. `feat/be-schema`, `feat/be-sales`, `feat/be-sync`).
   - Frontend trabaja en ramas `feat/fe-<modulo>` (ej. `feat/fe-auth`, `feat/fe-pos`, `feat/fe-offline`).
2. **Integración continua:** cada vez que el backend termina un endpoint del MVP, hace Pull Request / merge a `main` y avisa al compañero con el payload exacto.
3. **Mocks mientras tanto:** el frontend no se bloquea esperando al backend; usa un archivo `src/services/mockData.js` con la forma exacta del contrato JSON definido abajo y luego solo cambia la capa `api/`.

---

### Contrato de Datos Compartido (Reglas de Oro)
Para evitar errores de redondeo entre JS y PostgreSQL:
- **Todo dinero se guarda y viaja en centavos (enteros):**
  - `$12.50` = `1250` (`total_usd_cents`)
  - `Bs 650.00` = `65000` (`total_bs_cents`)
  - Tasa del día `52.50 Bs/$` = `5250` (`rate_cents` o decimal `52.50` consistente en toda la app; recomendamos entero en centésimas `5250` o `NUMERIC(12,4)` fijo).
- **Métodos de pago permitidos (enum único):**
  - `EFECTIVO_BS`
  - `PAGO_MOVIL`
  - `DIVISA_USD`
- **Dirección de movimientos de dinero en una venta (`payments`):**
  - `IN`: dinero que entrega el cliente.
  - `CHANGE`: vuelto entregado al cliente (permite vuelto mixto en `DIVISA_USD` + `EFECTIVO_BS` o `PAGO_MOVIL`).

---
---

# PARTE 1: PLAN DE DESARROLLO BACKEND (Node.js + PostgreSQL)

## 1.1. Estructura de Carpetas (`/backend`)

```text
backend/
├── src/
│   ├── config/
│   │   ├── env.js              # Variables de entorno (PORT, DATABASE_URL, JWT_SECRET)
│   │   └── db.js               # Pool de conexión PostgreSQL (pg) + helper de transacciones
│   ├── db/
│   │   ├── migrations/
│   │   │   ├── 001_init.sql    # Tablas MVP
│   │   │   └── 002_sync.sql    # Columnas/índices Post-MVP (pago móvil único + sync)
│   │   └── seed.js             # Datos iniciales (1 organizador, 2 stands, productos, tasa)
│   ├── middlewares/
│   │   ├── auth.js             # Verificación JWT
│   │   ├── role.js             # Guard: requireRole('organizador' | 'emprendedor')
│   │   └── errorHandler.js     # Respuestas JSON uniformes { error, code, details }
│   ├── modules/
│   │   ├── auth/               # Login y perfil actual (/me)
│   │   ├── stands/             # CRUD básico de stands (organizador)
│   │   ├── settings/           # Tasa del día (GET público / PUT organizador)
│   │   ├── products/           # Catálogo e inventario por stand + vista pública QR
│   │   ├── sales/              # Registro de ventas, validación pagos/vuelto, historial
│   │   ├── reports/            # Reporte diario por stand y general
│   │   └── sync/               # (Post-MVP) Batch sync offline idempotente
│   ├── utils/
│   │   └── money.js            # Cálculos enteros Bs <-> USD y validación de vuelto mixto
│   ├── app.js                  # Express + CORS + rutas
│   └── server.js               # Arranque HTTP
├── .env.example
└── package.json
```

**Dependencias recomendadas:** `express`, `pg`, `cors`, `dotenv`, `jsonwebtoken`, `bcryptjs`, `zod` (para validar payloads rápido y sin errores).

---

## 1.2. Diseño de Base de Datos (PostgreSQL)

### Tablas MVP (`001_init.sql`)
1. **`users`**:
   - `id` (UUID PK)
   - `name` (TEXT)
   - `email` (TEXT UNIQUE)
   - `password_hash` (TEXT)
   - `role` (TEXT CHECK `'organizador' | 'emprendedor'`)
   - `stand_id` (UUID NULLABLE FK → `stands.id`)
   - `created_at` (TIMESTAMPTZ)
2. **`stands`**:
   - `id` (UUID PK)
   - `name` (TEXT)
   - `slug` (TEXT UNIQUE — útil luego para la URL del QR)
   - `description` (TEXT)
   - `active` (BOOLEAN DEFAULT TRUE)
3. **`exchange_rates`**:
   - `id` (SERIAL PK)
   - `rate_bs_per_usd` (NUMERIC(12,4) NOT NULL — ej. `52.5000`)
   - `updated_by` (UUID FK → `users.id`)
   - `created_at` (TIMESTAMPTZ DEFAULT NOW())
   *(La tasa vigente siempre es el último registro por `created_at DESC`)*
4. **`products`**:
   - `id` (UUID PK)
   - `stand_id` (UUID FK → `stands.id`)
   - `name` (TEXT NOT NULL)
   - `description` (TEXT)
   - `price_usd_cents` (INTEGER NOT NULL CHECK >= 0)
   - `stock` (INTEGER NOT NULL CHECK >= 0)
   - `active` (BOOLEAN DEFAULT TRUE)
   - `updated_at` (TIMESTAMPTZ DEFAULT NOW())
5. **`sales`**:
   - `id` (UUID PK)
   - `client_sale_id` (UUID UNIQUE NOT NULL — clave para idempotencia desde el MVP)
   - `stand_id` (UUID FK → `stands.id`)
   - `seller_id` (UUID FK → `users.id`)
   - `rate_applied` (NUMERIC(12,4) NOT NULL)
   - `total_usd_cents` (INTEGER NOT NULL)
   - `total_bs_cents` (INTEGER NOT NULL)
   - `status` (TEXT DEFAULT `'COMPLETED'` — luego soporta `'CONFLICT_STOCK'`)
   - `conflict_reason` (TEXT NULLABLE)
   - `sold_at` (TIMESTAMPTZ NOT NULL — hora real de la venta en caja)
   - `synced_at` (TIMESTAMPTZ DEFAULT NOW())
6. **`sale_items`**:
   - `id` (UUID PK)
   - `sale_id` (UUID FK → `sales.id` ON DELETE CASCADE)
   - `product_id` (UUID FK → `products.id`)
   - `product_name_snapshot` (TEXT NOT NULL)
   - `quantity` (INTEGER NOT NULL CHECK > 0)
   - `unit_price_usd_cents` (INTEGER NOT NULL)
7. **`sale_payments`**:
   - `id` (UUID PK)
   - `sale_id` (UUID FK → `sales.id` ON DELETE CASCADE)
   - `direction` (TEXT CHECK `'IN' | 'CHANGE'`)
   - `method` (TEXT CHECK `'EFECTIVO_BS' | 'PAGO_MOVIL' | 'DIVISA_USD'`)
   - `currency` (TEXT CHECK `'USD' | 'BS'`)
   - `amount_cents` (INTEGER NOT NULL CHECK > 0)
   - `reference_code` (TEXT NULLABLE — obligatorio si `method = 'PAGO_MOVIL'` y `direction = 'IN'`)
   - `bank_code` (TEXT NULLABLE)
   - `created_at` (TIMESTAMPTZ DEFAULT NOW())

---

## 1.3. Paso a Paso Backend — FASE MVP

### Paso B1: Setup del proyecto y PostgreSQL
- Inicializar `backend/package.json`, configurar Express, CORS abierto al origen del frontend (`VITE_API_URL` / `localhost:5173`), pool de `pg` con helper `withTransaction(async (client) => ...)`.
- Ejecutar `001_init.sql` y crear `seed.js` con:
  - 1 usuario `organizador`
  - 2 emprendedores con sus 2 `stands`
  - 6–8 productos con stock variado (incluyendo al menos 1 producto con `stock = 1` para probar casos borde)
  - 1 tasa del día inicial.

### Paso B2: Autenticación y Roles (`/api/auth`)
- `POST /api/auth/login`: valida email/password y devuelve `{ token, user: { id, name, role, stand_id, stand_name } }`.
- `GET /api/auth/me`: devuelve el usuario autenticado.
- Middleware `requireRole(...)`:
  - `organizador`: gestiona tasa, stands y ve reporte general + detalle de todos los stands.
  - `emprendedor`: gestiona solo los productos y ventas de **su** `stand_id`.

### Paso B3: Tasa del Día y Stands (`/api/settings`, `/api/stands`)
- `GET /api/settings/rate`: devuelve la tasa vigente (pública o autenticada, necesaria también para el catálogo QR).
- `PUT /api/settings/rate` (solo `organizador`): inserta nueva tasa en `exchange_rates`.
- `GET /api/stands` y `POST /api/stands` (organizador): listar y crear stands.

### Paso B4: Catálogo e Inventario (`/api/products`)
- `GET /api/products?standId=...`: lista productos del stand (emprendedor ve los suyos; organizador puede filtrar).
- `POST /api/products` (emprendedor/organizador): crear producto con `price_usd_cents` y `stock`.
- `PATCH /api/products/:id` (emprendedor dueño del stand): editar precio, nombre o reponer stock.
- `DELETE /api/products/:id` (soft delete `active = false`).

### Paso B5: Core de Ventas, Moneda Dual, Vuelto Mixto y Stock (`/api/sales`)
Endpoint: `POST /api/sales`
Dentro de una **transacción SQL (`BEGIN ... COMMIT`)**:
1. Validar payload con `zod`: `client_sale_id`, `items[]`, `payments[]`, `sold_at`.
2. **Calcular totales en servidor:** consultar precios reales de `products`, obtener tasa vigente (o aceptar tasa válida si viene del POS con validación), calcular `total_usd_cents` y `total_bs_cents`.
3. **Validar cuadre financiero (pagos - vueltos):**
   - Convertir cada movimiento de `IN` y `CHANGE` a equivalente USD (o todo a centavos de Bs usando `rate_applied`) con tolerancia de ±1–2 centavos por redondeo.
   - Verificar `sum(IN) - sum(CHANGE) >= total` (y que si hay `CHANGE`, no exceda el sobrante).
   - Validar que todo `PAGO_MOVIL` de entrada traiga `reference_code`.
4. **Descuento atómico de stock:**
   - Para cada ítem (ordenados por `product_id` para evitar deadlocks):
     ```sql
     UPDATE products
     SET stock = stock - $1, updated_at = NOW()
     WHERE id = $2 AND stand_id = $3 AND stock >= $1
     RETURNING id, stock;
     ```
   - Si no devuelve fila en el MVP online → `ROLLBACK` y responder `409 Conflict` (`"Stock insuficiente para <producto>"`).
5. Insertar en `sales`, `sale_items` y `sale_payments`.
6. Responder `201 Created` con la venta completa y el nuevo stock de los productos.

### Paso B6: Reportes del Día (`/api/reports`)
- `GET /api/reports/stand?date=YYYY-MM-DD&standId=...` (emprendedor ve su stand; organizador cualquiera):
  - Total vendido del día en `$` y en `Bs`.
  - Desglose neto por método (`EFECTIVO_BS`, `PAGO_MOVIL`, `DIVISA_USD`), restando los vueltos entregados en cada método (`IN - CHANGE`) para saber cuánto dinero real hay en caja de cada tipo.
  - Cantidad de ventas y top productos vendidos.
- `GET /api/reports/general?date=YYYY-MM-DD` (solo `organizador`):
  - Totales consolidados de toda la feria.
  - Tabla comparativa por stand (ventas, ingresos por método, alertas).

---

## 1.4. Paso a Paso Backend — FASE POST-MVP

### Paso B7 (Suma Puntos): Catálogo Público por QR
- `GET /api/public/stands/:slug/catalog`:
  - Sin token JWT.
  - Devuelve información del stand, la tasa vigente y productos activos (`id, name, description, price_usd_cents, price_bs_cents, stock, in_stock`).
  - No expone datos sensibles de ventas ni usuarios.

### Paso B8 (Suma Puntos): Detección de Pagos Móviles Repetidos
- En `002_sync.sql`, crear índice parcial único en PostgreSQL:
  ```sql
  CREATE UNIQUE INDEX idx_unique_pago_movil_ref
  ON sale_payments (reference_code, COALESCE(bank_code, ''))
  WHERE method = 'PAGO_MOVIL' AND direction = 'IN' AND reference_code IS NOT NULL;
  ```
  *(Nota: si prefieren permitir misma referencia en bancos distintos, mantener `COALESCE(bank_code, '')`; si el usuario solo digita referencia numérica sin banco, hacer índice único sobre `reference_code` o `(reference_code, DATE(created_at))` — documentar la decisión para el jurado).*
- Antes de confirmar la venta (y también como endpoint auxiliar `GET /api/payments/check-reference?ref=...`), verificar si ya existe en `sale_payments` (y en qué venta/hora/stand se usó) para devolver error `409 Conflict` con código `DUPLICATE_PAGO_MOVIL` y detalle claro (`"Referencia #123456 ya registrada a las 11:42 AM"`).

### Paso B9 (Giro 12:30): Sincronización Offline Idempotente y Sin Doble Venta del Último Producto
Endpoint: `POST /api/sync/sales` (recibe un arreglo ordenado cronológicamente por `sold_at`: `sales: [...]`).
Por cada venta del lote, ejecutar una transacción independiente (para que una venta en conflicto no bloquee las demás válidas):
1. **Idempotencia (sin duplicar ni perder ventas):**
   - Buscar si ya existe `SELECT id, status FROM sales WHERE client_sale_id = $1`.
   - Si **ya existe**, NO volver a descontar stock ni insertar pagos: devolver `{ client_sale_id, status: 'ALREADY_SYNCED', sale_id }`.
2. **Validación de Pago Móvil repetido durante offline:**
   - Si la referencia ya fue registrada en otra venta sincronizada previamente, marcar `status = 'CONFLICT_PAYMENT'` (o rechazar con motivo claro para revisión del emprendedor sin perder el registro de intento, recomendado guardarla en tabla `sync_conflicts` o `sales.status = 'CONFLICT_PAYMENT'` para auditoría).
3. **Protección del último producto (sin vender dos veces el último stock):**
   - Intentar el `UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1` para cada ítem.
   - Si **todos** los ítems tienen stock suficiente → `status = 'COMPLETED'`, insertar `sales`, `sale_items`, `sale_payments`, hacer `COMMIT`.
   - Si **algún ítem falla** porque otro dispositivo vendió primero el último producto (`rowCount === 0`):
     - Hacer `ROLLBACK` del descuento parcial de stock.
     - Guardar la venta en `sales` con `status = 'CONFLICT_STOCK'`, `conflict_reason = 'Producto X agotado antes de sincronizar'` (o sin descontar inventario ni sumar al ingreso válido del reporte hasta resolverse), y devolver al frontend `{ client_sale_id, status: 'CONFLICT_STOCK', failed_items: [...] }`.
   - De esta forma:
     - El stock en PostgreSQL **nunca** queda negativo.
     - Nunca se vende dos veces el último producto.
     - No se pierde silenciosamente la venta hecha offline; queda trazada como conflicto para que el emprendedor devuelva el dinero o cambie el producto.
4. **Endpoint de snapshot para offline (`GET /api/sync/bootstrap`):**
   - Devuelve en una sola llamada: catálogo actual del stand, tasa vigente y lista de `recent_pago_movil_refs` (últimas referencias del día) para que el frontend pueda validar pagos móviles repetidos incluso estando sin internet.

---
---

# PARTE 2: PLAN DE DESARROLLO FRONTEND (React + Vite)

## 2.1. Estructura de Carpetas (`/frontend`)

```text
frontend/
├── public/
│   └── manifest.json           # (Post-MVP) Configuración PWA
├── src/
│   ├── api/
│   │   ├── client.js           # Fetch/Axios wrapper con JWT y detección de red
│   │   ├── auth.api.js
│   │   ├── products.api.js
│   │   ├── sales.api.js
│   │   ├── reports.api.js
│   │   └── sync.api.js         # (Post-MVP)
│   ├── db/                     # (Post-MVP) Capa offline con Dexie (IndexedDB)
│   │   ├── offlineDb.js        # Tablas locales: products, outboxSales, usedRefs, meta
│   │   └── syncEngine.js       # Motor de sincronización automática al evento 'online'
│   ├── context/
│   │   ├── AuthContext.jsx     # Sesión, rol, stand_id
│   │   └── NetworkContext.jsx  # Estado online/offline + contador de pendientes en cola
│   ├── utils/
│   │   ├── money.js            # Formateo "$12.50" / "Bs 656.25" y conversión con enteros
│   │   └── uuid.js             # Generador client_sale_id (crypto.randomUUID)
│   ├── components/
│   │   ├── Navbar.jsx          # Indicador de rol, tasa del día y badge Online/Offline
│   │   ├── ProtectedRoute.jsx
│   │   ├── pos/
│   │   │   ├── ProductGrid.jsx
│   │   │   ├── CartSummary.jsx
│   │   │   └── PaymentModal.jsx    # Cobro multimoneda + Pago Móvil + Vuelto Mixto
│   │   └── qr/
│   │       └── StandQrModal.jsx    # Genera e imprime QR del stand
│   ├── pages/
│   │   ├── LoginPage.jsx
│   │   ├── entrepreneur/
│   │   │   ├── PosPage.jsx         # Pantalla principal de cobro rápido
│   │   │   ├── InventoryPage.jsx   # CRUD productos y stock + botón QR
│   │   │   └── StandReportPage.jsx # Cierre/reporte del día + conflictos offline
│   │   ├── organizer/
│   │   │   ├── DashboardPage.jsx   # Reporte general + tabla por stand
│   │   │   ├── RateConfigPage.jsx  # Actualizar tasa del día
│   │   │   └── StandsPage.jsx      # Crear/administrar stands
│   │   └── public/
│   │       └── QrCatalogPage.jsx   # Vista comprador sin login (/stand/:slug)
│   ├── App.jsx
│   └── main.jsx
├── .env.example                # VITE_API_URL=http://localhost:4000/api
└── package.json
```

**Dependencias recomendadas:** `react-router-dom`, `tailwindcss`, `lucide-react` (iconos limpios), `qrcode.react` (QR en React en 5 líneas), `dexie` (IndexedDB muy simple para el giro offline).

---

## 2.2. Paso a Paso Frontend — FASE MVP

### Paso F1: Setup, Layout y Autenticación
- Crear proyecto React con Vite + TailwindCSS.
- Implementar `AuthContext` y `LoginPage`:
  - Redirigir automáticamente según rol:
    - `emprendedor` → `/pos`
    - `organizador` → `/organizer`
- Barra superior fija (`Navbar`) siempre visible mostrando:
  - Nombre del usuario / Stand
  - **Tasa del día actual** (`1 USD = XX.XX Bs`)
  - Botón de navegación rápida según rol.

### Paso F2: Módulo del Organizador (Tasa, Stands y Reporte General)
- **Configuración de tasa del día:** input numérico claro, botón "Actualizar Tasa", feedback visual inmediato.
- **Gestión de stands:** listado de stands activos y creación rápida.
- **Reporte General (`/organizer`):**
  - Tarjetas KPI: Venta total en `$`, equivalente en `Bs`, número de transacciones, neto por método (`Efectivo Bs`, `Pago Móvil`, `Divisas $`).
  - Tabla desglosada por stand con filtro de fecha (por defecto hoy) y botón de imprimir/exportar CSV si da tiempo.

### Paso F3: Módulo de Inventario del Emprendedor (`/inventory`)
- Listado de productos del stand con badge visual de stock (`verde` > 5, `amarillo` 1–5, `rojo` agotado `0`).
- Modal rápido para crear/editar producto (precio en `$` mostrando vista previa automática en `Bs`, y stock inicial).

### Paso F4: POS de Venta y Cobro Multimoneda + Vuelto Mixto (`/pos`)
*Esta es la pantalla más importante del MVP; debe ser rápida y táctil/amigable:*
1. **Izquierda:** Grid de productos con búsqueda, precio en `$` y `Bs`, y stock disponible. Si `stock === 0`, la tarjeta queda deshabilitada (`Agotado`). No permitir agregar al carrito más unidades que el stock disponible.
2. **Derecha:** Carrito con `+ / -`, subtotal en `$` y `Bs` a la tasa vigente, y botón **"Cobrar"**.
3. **Modal de Cobro (`PaymentModal`) — Lógica clave:**
   - Muestra el **Total a pagar** en `$` y `Bs`.
   - Sección **"Pagos recibidos (`IN`)"**: el emprendedor puede añadir una o varias líneas:
     - Método: `Divisas ($)` | `Efectivo (Bs)` | `Pago Móvil (Bs)`
     - Monto ingresado
     - Si elige `Pago Móvil`, aparece campo obligatorio **N° de referencia** (y opcional banco).
   - Barra de cálculo en tiempo real:
     - Si falta dinero → muestra **"Falta por cobrar: $X.XX / Bs Y.YY"**.
     - Si el cliente pagó de más → aparece automáticamente la sección **"Vuelto a entregar (`CHANGE`)"** mostrando el excedente en `$` y `Bs`.
   - **Vuelto Mixto:** permitir agregar una o más líneas de vuelto en cualquier moneda/método (ej. devolver `$5` en divisa y el resto calculado automáticamente en `Bs` en efectivo o pago móvil, con un botón rápido *"Completar restante en Bs"* o *"Completar restante en $"*).
   - El botón **"Confirmar Venta"** se habilita solo cuando `pendiente === 0` (cuadre exacto).
   - Al confirmar: envía `POST /api/sales` con `client_sale_id = crypto.randomUUID()`, limpia carrito y actualiza el stock en pantalla al instante.

### Paso F5: Reporte Diario del Stand (`/reports`)
- Muestra resumen del día para el emprendedor: total vendido, desglose neto en caja (`Divisas $`, `Efectivo Bs`, `Pago Móvil` ya descontando los vueltos entregados) y listado de ventas recientes del día.

---

## 2.3. Paso a Paso Frontend — FASE POST-MVP

### Paso F6 (Suma Puntos): Catálogo para Comprador por QR
- En `/inventory`, agregar botón **"Ver QR del Stand"** que abre `StandQrModal` con `<QRCodeSVG value={`${window.location.origin}/stand/${standSlug}`} />` y botón de imprimir/descargar imagen.
- Crear ruta pública `/stand/:slug` (`QrCatalogPage.jsx`) que **no requiere login**:
  - Muestra logo/nombre del stand, tasa del día y lista de productos con precio en `$` y `Bs` y etiqueta `"Disponible (X)"` o `"Agotado"`.
  - Mobile-first (pensada para que el jurado la escanee con su teléfono en vivo).

### Paso F7 (Suma Puntos): Alerta de Pago Móvil Repetido
- Al ingresar una referencia de `Pago Móvil` en `PaymentModal`:
  - Validar al instante contra la lista local de referencias usadas (y si hay internet, consultar `GET /api/payments/check-reference`).
  - Si el backend responde `409 DUPLICATE_PAGO_MOVIL` (o se detecta en caché local), mostrar alerta roja bloqueante: *"¡Atención! Esta referencia de Pago Móvil ya fue utilizada en otra venta"*.

### Paso F8 (Giro 12:30): Modo Offline, PWA y Sincronización sin Conflictos
1. **PWA / Carga sin internet:**
   - Instalar `vite-plugin-pwa` (Workbox) para cachear los assets estáticos (`HTML/JS/CSS`), de modo que si recargan la página sin internet la app siga abriendo.
2. **Base de datos local con Dexie (`offlineDb.js`):**
   - Stores:
     - `products`: copia local del catálogo y stock del stand.
     - `outboxSales`: cola de ventas creadas offline (`status: 'PENDING_SYNC' | 'SYNCED' | 'CONFLICT'`).
     - `usedRefs`: referencias de pago móvil registradas online/offline.
     - `meta`: tasa del día vigente, `stand_id` y último sync.
   - Al iniciar sesión o al abrir el POS con internet, llamar `GET /api/sync/bootstrap` y poblar IndexedDB.
3. **Flujo cuando se va el internet (`!navigator.onLine` o fallo de red):**
   - `NetworkContext` detecta offline y muestra un **banner naranja/rojo** claro en el `Navbar`: *"Modo Sin Conexión — Las ventas se guardarán localmente"*.
   - Al confirmar una venta en `PosPage`:
     - Si no hay red (o falla por timeout/network error), **NO se muestra error fatal**:
       1. Se guarda la venta completa en `outboxSales` con `client_sale_id` (UUID único) y `sold_at = new Date().toISOString()`.
       2. **Se descuenta el stock inmediatamente en IndexedDB (`products`)** para que ese mismo dispositivo no pueda vender dos veces el último producto mientras está desconectado.
       3. Si pagó con Pago Móvil, se guarda la referencia en `usedRefs` local para evitar duplicarla offline.
       4. Se muestra badge en Navbar: *"Pendientes por sincronizar: N"*.
4. **Flujo cuando vuelve el internet (`window.addEventListener('online', ...)` + botón manual "Sincronizar ahora"):**
   - `syncEngine.js` toma todas las ventas `PENDING_SYNC` ordenadas por `sold_at` y las envía en lote a `POST /api/sync/sales` (con un lock en memoria para evitar ejecuciones paralelas si el evento `online` dispara dos veces).
   - Procesar respuesta por cada venta:
     - `SYNCED` o `ALREADY_SYNCED` → marcar como sincronizada (o borrar de pendientes) y actualizar contador.
     - `CONFLICT_STOCK` (otro dispositivo vendió primero el último producto) → mover a estado `CONFLICT`, mostrar **alerta visible** en pantalla y en el historial (`"Venta #... en conflicto: producto agotado en otra caja durante la desconexión"`).
   - Al terminar, refrescar `GET /api/sync/bootstrap` para alinear el stock real del servidor en IndexedDB.

---
---

# 3. Orden de Ejecución Sugerido (Roadmap de Equipo)

| Orden | Backend (Compañero 1) | Frontend (Compañero 2) | Hito Integrado |
| :--- | :--- | :--- | :--- |
| **1** | `001_init.sql`, `seed.js`, Auth + Roles + Tasa | Setup Vite+Tailwind, Login, Navbar, Mocks | Login funcionando por rol |
| **2** | CRUD Productos + `POST /api/sales` (moneda dual + vuelto mixto) | Inventario + POS + `PaymentModal` (cobro + vuelto) | **MVP Core:** vender y bajar stock |
| **3** | Endpoints Reporte Stand y Reporte General | Pantallas de Reporte Stand y Dashboard Organizador | **MVP Completo** listo para probar |
| **4** | Endpoint público QR + Índice/check Pago Móvil repetido | Página `/stand/:slug` + modal QR + alerta ref repetida | **Suma Puntos listos** |
| **5** | `POST /api/sync/sales` idempotente + `stock >= qty` + `/bootstrap` | `vite-plugin-pwa` + Dexie (`outboxSales`) + `syncEngine` + UI conflictos | **Giro 12:30 resuelto** |

---

## 4. Checklist de Pruebas para Demostrar al Jurado
1. **Roles:** Entrar como `organizador`, cambiar tasa del día; entrar como `emprendedor`, ver tasa actualizada en su POS.
2. **Cobro complejo:** Vender un producto de `$8` pagando parte en `Divisas ($)`, parte en `Pago Móvil (Bs)`, con un billete de `$10` dando **vuelto mixto** (`$1 + Bs equivalentes`). Verificar que el stock bajó.
3. **Suma puntos (QR + Pago Móvil):**
   - Escanear el QR del stand con un celular y comprobar que se ve el catálogo y stock actualizado.
   - Intentar registrar otra venta con el **mismo número de referencia de Pago Móvil** y mostrar cómo el sistema lo bloquea.
4. **Giro 12:30 (Offline + Último producto):**
   - Dejar un producto con `stock = 1`.
   - Activar modo Offline en DevTools (o desconectar Wi-Fi).
   - Vender ese último producto offline → comprobar que el stock local pasa a `0` y no deja venderlo de nuevo en ese dispositivo.
   - Reconectar internet → mostrar que se sincroniza **una sola vez** sin duplicarse (aunque se pulse sincronizar de nuevo).
   - *(Prueba bonus Senior)*: Con 2 pestañas/dispositivos teniendo `stock = 1`, desconectar ambos, vender el último en los dos, reconectar primero uno (éxito) y luego el segundo → mostrar al jurado cómo el segundo **no deja stock en `-1`** y levanta la alerta de `CONFLICT_STOCK`.
