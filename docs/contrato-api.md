# Contrato API — Feria de la IW (Reto B)

> **Qué es este archivo:** el acuerdo exacto entre frontend y backend. Nombres de campos, tipos, ejemplos JSON, códigos de error y reglas de dinero.
> **Regla:** si el backend responde distinto a lo que dice aquí, es un bug del backend; si el frontend manda distinto, es un bug del frontend. **Cualquier cambio a este contrato se hace por PR que modifique este archivo**, y se avisa al compañero antes de hacer merge.
>
> Complementa a `documento.md`. Donde haya diferencias, **manda este archivo** (ver sección 9, "Cambios respecto a documento.md").

---

## 1. Convenciones generales

| Tema | Regla |
| :--- | :--- |
| Base URL | `http://localhost:4000/api` (frontend la lee de `VITE_API_URL`) |
| Formato | JSON, `Content-Type: application/json` |
| Nombres de campos | **`snake_case` en todo**: body, respuestas y query params (`?stand_id=`, no `?standId=`) |
| IDs | UUID v4 como string |
| Fechas y horas | ISO 8601 en UTC: `"2026-12-11T15:30:00.000Z"` |
| Parámetro `date` | `YYYY-MM-DD` interpretado en zona **`America/Caracas`** (UTC-4). El backend filtra con `(sold_at AT TIME ZONE 'America/Caracas')::date = $date` |
| Autenticación | Header `Authorization: Bearer <token>`. JWT con expiración de **12 h** (dura todo el día de feria, necesario para el modo offline) |
| Dinero | **Siempre enteros en centavos** (ver sección 2) |
| Tasa | En respuestas: **número** con hasta 4 decimales (`939.3233`), así lo manda el backend. El frontend la normaliza a string con `formatRate(parseRate(x))` y manda `rate_applied` como string (`"939.3233"`); el backend acepta string o número |

### Formato único de error

Todas las respuestas de error (4xx/5xx) tienen esta forma:

```json
{
  "error": "Mensaje legible para mostrar al usuario",
  "code": "CODIGO_EN_MAYUSCULAS",
  "details": null
}
```
`details` puede ser `null`, un objeto o una lista (en `VALIDATION_ERROR`). El frontend no debe asumir su forma salvo en los códigos que la documentan abajo.

### Códigos de error

| HTTP | `code` | Cuándo |
| :--- | :--- | :--- |
| 400 | `VALIDATION_ERROR` | Payload inválido (zod). `details` = `[{ "path": "campo", "message": "..." }]` |
| 400 | `BAD_JSON` | El body no es JSON válido |
| 400 | `BAD_REQUEST` | Petición inválida (ej. UUID mal formado, slug imposible de generar) |
| 401 | `INVALID_CREDENTIALS` | Login con email/clave incorrectos |
| 401 | `UNAUTHORIZED` | Falta token, es inválido **o está vencido** (el backend no distingue el vencido) |
| 403 | `FORBIDDEN` | Rol incorrecto, o emprendedor tocando un stand que no es suyo |
| 404 | `NOT_FOUND` | Recurso no existe |
| 404 | `STAND_NOT_FOUND` | Slug de stand no existe (catálogo QR) |
| 409 | `DUPLICATE_SLUG` | Ya existe un stand con ese slug |
| 409 | `DUPLICATE` | Registro repetido en la BD (violación de `UNIQUE` sin código más específico) |
| 409 | `STOCK_INSUFICIENTE` | No hay stock para algún ítem |
| 409 | `DUPLICATE_PAGO_MOVIL` | Referencia de pago móvil ya usada |
| 409 | `PRICE_CHANGED` | El precio de un producto cambió mientras se armaba el carrito |
| 422 | `PAYMENT_MISMATCH` | Pagos menos vueltos no cuadran con el total |
| 422 | `INVALID_RATE` | `rate_applied` no existe en `exchange_rates` |
| 502 | `RATE_PROVIDER_UNAVAILABLE` | No responde DolarApi (tasa BCV/paralelo). El frontend lo muestra como mensaje, **no** como "sin conexión" |
| 500 | `INTERNAL` | Error inesperado |

Regla del frontend: un 5xx **sin** `code` (proxy caído, servidor reiniciando) se trata como "sin conexión"; un 5xx **con** `code` se muestra como error con su mensaje.

---

## 2. Reglas de dinero (idénticas en frontend y backend)

Ambos lados son JavaScript, así que **los dos copian exactamente este archivo** como `utils/money.js`. No se reescribe, se copia. Si hay que cambiarlo, se cambia aquí y en ambos lados.

### Representación
- `$12.50` → `1250` (centavos de dólar)
- `Bs 656.25` → `65625` (céntimos de bolívar)
- Tasa `939.3233` (o `"939.3233"`) → internamente `9393233` (entero = tasa × 10 000, lo llamamos `rate_e4`). **Nunca se hace aritmética con la tasa como float.**

### Fórmulas
- **USD → Bs:** `bs_cents = redondear(usd_cents × rate_e4 / 10000)`
- **Bs → USD:** `usd_cents = redondear(bs_cents × 10000 / rate_e4)`
- **Redondeo:** half-up con enteros (0.5 sube).
- **Total de una venta:** `total_usd_cents = Σ (quantity × unit_price_usd_cents)` y luego `total_bs_cents = usdToBs(total_usd_cents, rate_e4)`. **Se convierte el total una sola vez, no ítem por ítem.**
- **Cuadre de pagos:** todo se lleva a **céntimos de Bs** (es la unidad más fina):
  - `in_bs = Σ` pagos `IN` convertidos a Bs
  - `change_bs = Σ` movimientos `CHANGE` convertidos a Bs
  - `net_bs = in_bs − change_bs`
  - La venta es válida si `|net_bs − total_bs_cents| <= TOLERANCE_BS_CENTS`
- **`TOLERANCE_BS_CENTS = 100`** (Bs 1,00 ≈ $0,02 a tasa 52,5). Cubre redondeos en pagos combinados; el frontend habilita "Confirmar Venta" con la **misma** regla.

### Código de referencia (`utils/money.js`)

```js
// ===== utils/money.js — COPIA IDÉNTICA EN FRONTEND Y BACKEND =====

export const TOLERANCE_BS_CENTS = 100;

export const METHOD_CURRENCY = {
  EFECTIVO_BS: 'BS',
  PAGO_MOVIL: 'BS',
  DIVISA_USD: 'USD',
};

// Redondeo half-up para enteros no negativos: round(num / den)
function divRound(num, den) {
  return Math.floor((num * 2 + den) / (den * 2));
}

// "52.5" | "52.5000" -> 525000
export function parseRate(rate) {
  const s = String(rate).trim();
  if (!/^\d+(\.\d{1,4})?$/.test(s)) throw new Error(`Tasa inválida: ${rate}`);
  const [int, dec = ''] = s.split('.');
  return Number(int) * 10000 + Number(dec.padEnd(4, '0'));
}

// 525000 -> "52.5000"
export function formatRate(rateE4) {
  return `${Math.floor(rateE4 / 10000)}.${String(rateE4 % 10000).padStart(4, '0')}`;
}

export function usdToBs(usdCents, rateE4) {
  return divRound(usdCents * rateE4, 10000);
}

export function bsToUsd(bsCents, rateE4) {
  return divRound(bsCents * 10000, rateE4);
}

export function paymentToBs(payment, rateE4) {
  return payment.currency === 'USD'
    ? usdToBs(payment.amount_cents, rateE4)
    : payment.amount_cents;
}

export function computeTotals(items, rateE4) {
  const total_usd_cents = items.reduce(
    (acc, it) => acc + it.quantity * it.unit_price_usd_cents, 0);
  return { total_usd_cents, total_bs_cents: usdToBs(total_usd_cents, rateE4) };
}

// Devuelve el estado del cuadre. ok === true => se puede confirmar la venta.
export function checkPayments(totalBsCents, payments, rateE4) {
  let in_bs = 0;
  let change_bs = 0;
  for (const p of payments) {
    const bs = paymentToBs(p, rateE4);
    if (p.direction === 'IN') in_bs += bs;
    else change_bs += bs;
  }
  const net_bs = in_bs - change_bs;
  const diff_bs = net_bs - totalBsCents; // < 0 falta, > 0 sobra (vuelto pendiente)
  return {
    in_bs,
    change_bs,
    net_bs,
    diff_bs,
    ok: Math.abs(diff_bs) <= TOLERANCE_BS_CENTS,
  };
}

// Solo para mostrar en pantalla
export const fmtUsd = (c) => `$${(c / 100).toFixed(2)}`;
export const fmtBs = (c) =>
  `Bs ${(c / 100).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
```

### Ejemplo verificable (para probar que ambos lados calculan igual)
- Tasa `"52.5000"` → `rate_e4 = 525000`
- Producto `$8.00` × 1 → `total_usd_cents = 800`, `total_bs_cents = 42000`
- Cliente paga billete de `$10` → `IN DIVISA_USD 1000` = `52500` Bs cents
- Vuelto mixto: `$1` en divisa (`CHANGE DIVISA_USD 100` = `5250`) + resto en Bs: `52500 − 42000 − 5250 = 5250` → `CHANGE EFECTIVO_BS 5250` (Bs 52,50)
- `net_bs = 52500 − 10500 = 42000` → `diff_bs = 0` → `ok: true`

---

## 3. Enums

| Campo | Valores |
| :--- | :--- |
| `role` | `organizador`, `emprendedor` |
| `method` | `EFECTIVO_BS`, `PAGO_MOVIL`, `DIVISA_USD` |
| `direction` | `IN` (dinero que entrega el cliente), `CHANGE` (vuelto que se le da) |
| `currency` | `USD`, `BS`. **Debe coincidir con el método:** `DIVISA_USD → USD`; `EFECTIVO_BS` y `PAGO_MOVIL → BS`. Si no coincide → `400 VALIDATION_ERROR` |
| `sales.status` | `COMPLETED`, `CONFLICT_STOCK`, `CONFLICT_PAYMENT` |
| Resultado de sync | `COMPLETED`, `ALREADY_SYNCED`, `CONFLICT_STOCK`, `CONFLICT_PAYMENT`, `REJECTED` |

---

## 4. Objetos compartidos

### `User`
```json
{
  "id": "uuid",
  "name": "María Pérez",
  "email": "arepas@feria.com",
  "role": "emprendedor",
  "stand_id": "uuid",
  "stand_name": "Arepas La Gocha",
  "stand_slug": "arepas-la-gocha"
}
```
Para `organizador`: `stand_id`, `stand_name` y `stand_slug` son `null`.

### `Product`
```json
{
  "id": "uuid",
  "stand_id": "uuid",
  "name": "Torta de chocolate",
  "description": "Porción individual",
  "price_usd_cents": 350,
  "stock": 12,
  "active": true,
  "updated_at": "2026-12-11T13:00:00.000Z"
}
```

### `Sale` (como lo devuelve el backend)
```json
{
  "id": "uuid",
  "client_sale_id": "uuid",
  "stand_id": "uuid",
  "stand_name": "Arepas La Gocha",
  "seller_id": "uuid",
  "seller_name": "María Pérez",
  "rate_applied": "52.5000",
  "total_usd_cents": 800,
  "total_bs_cents": 42000,
  "status": "COMPLETED",
  "conflict_reason": null,
  "sold_at": "2026-12-11T15:30:00.000Z",
  "synced_at": "2026-12-11T15:30:01.000Z",
  "items": [
    {
      "product_id": "uuid",
      "product_name_snapshot": "Torta de chocolate",
      "quantity": 1,
      "unit_price_usd_cents": 800
    }
  ],
  "payments": [
    { "direction": "IN", "method": "DIVISA_USD", "currency": "USD", "amount_cents": 1000, "reference_code": null, "bank_code": null },
    { "direction": "CHANGE", "method": "DIVISA_USD", "currency": "USD", "amount_cents": 100, "reference_code": null, "bank_code": null },
    { "direction": "CHANGE", "method": "EFECTIVO_BS", "currency": "BS", "amount_cents": 5250, "reference_code": null, "bank_code": null }
  ]
}
```

### `SaleInput` (lo que manda el frontend; mismo formato online y en sync)
```json
{
  "client_sale_id": "uuid generado UNA vez al abrir el cobro",
  "rate_applied": "52.5000",
  "sold_at": "2026-12-11T15:30:00.000Z",
  "items": [
    { "product_id": "uuid", "quantity": 1, "unit_price_usd_cents": 800 }
  ],
  "payments": [
    { "direction": "IN", "method": "PAGO_MOVIL", "currency": "BS", "amount_cents": 42000, "reference_code": "123456", "bank_code": "0102" }
  ]
}
```

Reglas de validación de `SaleInput`:
- `items`: mínimo 1; `quantity` entero > 0; no repetir `product_id` (el frontend agrupa).
- `payments`: mínimo 1 con `direction = IN`; `amount_cents` entero > 0.
- `PAGO_MOVIL` con `direction = IN` → `reference_code` **obligatorio** (solo dígitos, 4 a 20) y `bank_code` **obligatorio** (código de 4 dígitos de un banco nacional aceptado, ver `GET /api/payments/banks`, ej. `"0102"`).
- `PAGO_MOVIL` con `direction = CHANGE` → `reference_code` y `bank_code` opcionales (si viene `bank_code`, debe ser de la lista oficial).
- Totales: el frontend **no los manda**; el backend los calcula con `computeTotals` usando `unit_price_usd_cents` y `rate_applied`.

---

## 5. Endpoints MVP

### 5.1 Salud (detección de conexión)

**`GET /api/health`** — sin token
```json
{ "ok": true, "time": "2026-12-11T15:30:00.000Z" }
```
El frontend lo usa para saber si de verdad hay conexión (`navigator.onLine` no es confiable).

### 5.2 Autenticación

**`POST /api/auth/login`** — sin token
```json
// Request
{ "email": "arepas@feria.com", "password": "feria123" }

// 200
{ "token": "jwt...", "user": { /* User */ } }

// 401 INVALID_CREDENTIALS
```

**`GET /api/auth/me`** → `200 { "user": { /* User */ } }`

### 5.3 Tasa del día

> Detalle del respaldo sin internet (tasa automática BCV, ingreso manual, avisos): ver `docs/plan-respaldo-tasas.md`.

**`GET /api/settings/rate`** — **sin token** (la usa también el catálogo QR)
```json
{
  "rate_bs_per_usd": 939.3233,
  "source": "BCV",
  "updated_at": "2026-12-11T12:00:00.000Z",
  "updated_by": "Sistema (automático)",
  "rate_date": "2026-12-11",
  "is_today": true
}
```
- `source`: `MANUAL` | `BCV` | `PARALELO`.
- `updated_by`: nombre de quien la fijó, o `"Sistema (automático)"`.
- `is_today: false` → es la tasa de un día anterior; el POS muestra un aviso amarillo.
- Sin ninguna tasa registrada → `404 NOT_FOUND`.

**`PUT /api/settings/rate`** — solo `organizador`
```json
// Request: tasa manual...
{ "rate_bs_per_usd": 953.1 }
// ...o tomarla de DolarApi
{ "source": "BCV" }

// 201: mismo formato que el GET, con la nueva tasa
```
Se manda **uno de los dos** campos, no ambos. `rate_bs_per_usd` acepta número o string numérico (> 0, hasta 4 decimales). Inserta una fila nueva en `exchange_rates` (nunca actualiza la anterior; las tasas viejas deben seguir existiendo para validar `rate_applied`). Si DolarApi no responde → `502 RATE_PROVIDER_UNAVAILABLE`.

**`GET /api/settings/rate/status`** — solo `organizador`. ¿Hay tasa de hoy? Si no, `requires_manual_rate: true` + `message`. `?retry=true` reintenta DolarApi. Formato completo en `docs/plan-respaldo-tasas.md`, sección 4.

**`GET /api/settings/rate/suggested`** — solo `organizador`
```json
{ "rates": [ { "source": "BCV", "label": "BCV (oficial)", "rate_bs_per_usd": 939.3233, "updated_at": "..." } ] }
```
Sin DolarApi → `502 RATE_PROVIDER_UNAVAILABLE` (el frontend oculta el botón "Usar BCV").

### 5.4 Stands

**`GET /api/stands`** — solo `organizador`
```json
{
  "stands": [
    {
      "id": "uuid",
      "name": "Arepas La Gocha",
      "slug": "arepas-la-gocha",
      "description": "Arepas andinas y jugos naturales",
      "active": true,
      "created_at": "2026-12-11T12:00:00.000Z",
      "owners": [ { "id": "uuid", "name": "María Pérez", "email": "arepas@feria.com" } ]
    }
  ]
}
```
`owners` es la lista de usuarios emprendedores del stand (`[]` si no tiene). Orden: por `name`.

**`POST /api/stands`** — solo `organizador`
```json
// Request
{
  "name": "Artesanía Andina",
  "slug": "artesania-andina",
  "description": "Artesanía tachirense hecha a mano",
  "entrepreneur": { "name": "José Ramírez", "email": "artesania@feria.com", "password": "feria123" }
}
// 201
{ "stand": { /* igual que en GET /api/stands */ } }
```
Si `slug` no viene, el backend lo genera desde `name`. `entrepreneur` es opcional: si viene (`password` mínimo 6 caracteres), crea la cuenta del emprendedor asociada en la misma transacción. Slug repetido → `409 DUPLICATE_SLUG`; email repetido → `409 DUPLICATE`.

**`POST /api/stands/:id/entrepreneurs`** — solo `organizador` (añade un emprendedor a un stand existente)
```json
// Request
{ "name": "Carlos Pérez", "email": "carlos@feria.com", "password": "feria123" }
// 201
{ "stand": { /* igual que en GET /api/stands, con el nuevo dueño en owners */ } }
```
Email repetido → `409 DUPLICATE`; stand inexistente → `404 NOT_FOUND`.

**`PATCH /api/stands/:id`** — solo `organizador`
```json
// Request: cualquier subconjunto
{ "name": "Arepas La Gocha", "description": "...", "active": false }
// 200
{ "stand": { /* igual que en GET /api/stands */ } }
```
Stand inexistente → `404 NOT_FOUND`.

### 5.5 Productos

**`GET /api/products?stand_id=uuid&include_inactive=false`**
- `emprendedor`: ignora `stand_id` y siempre devuelve los de **su** stand.
- `organizador`: `stand_id` obligatorio.
```json
{ "products": [ /* Product */ ] }
```

**`POST /api/products`**
```json
// Request (stand_id solo lo manda el organizador; al emprendedor se le asigna el suyo)
{ "name": "Torta de chocolate", "description": "Porción", "price_usd_cents": 350, "stock": 12 }
// 201
{ "product": { /* Product */ } }
```

**`PATCH /api/products/:id`** — cualquier subconjunto de `name`, `description`, `price_usd_cents`, `stock`, `active`
```json
// 200
{ "product": { /* Product */ } }
```

**`DELETE /api/products/:id`** → `204` sin body (soft delete: `active = false`).

### 5.6 Ventas

**`POST /api/sales`** — `emprendedor` (vende en su stand)

Request: un `SaleInput` (sección 4).

Proceso del backend (en una transacción):
1. **Idempotencia:** si ya existe una venta con ese `client_sale_id` → responder `200` con esa venta y `"already_existed": true`, **sin tocar stock**. (Cubre el caso de timeout: el frontend reintenta con el mismo id y no se duplica.)
2. Validar `rate_applied`: debe existir en `exchange_rates` → si no, `422 INVALID_RATE`.
3. Validar precios: cada `unit_price_usd_cents` debe ser igual al precio actual del producto → si no, `409 PRICE_CHANGED`.
4. Calcular totales con `computeTotals` y validar con `checkPayments` → si `ok === false`, `422 PAYMENT_MISMATCH`.
5. Validar pago móvil duplicado → `409 DUPLICATE_PAGO_MOVIL`.
6. Descontar stock con `UPDATE ... WHERE stock >= qty` (ítems ordenados por `product_id`) → si falla, `ROLLBACK` y `409 STOCK_INSUFICIENTE`.
7. Insertar `sales`, `sale_items`, `sale_payments`.

```json
// 201 (o 200 si already_existed)
{
  "sale": { /* Sale */ },
  "already_existed": false,
  "updated_stock": [ { "product_id": "uuid", "stock": 11 } ]
}
```

Errores con `details`:
```json
// 409 STOCK_INSUFICIENTE
{ "error": "Stock insuficiente para Torta de chocolate", "code": "STOCK_INSUFICIENTE",
  "details": { "product_id": "uuid", "product_name": "Torta de chocolate", "requested": 2, "available": 1 } }

// 409 DUPLICATE_PAGO_MOVIL
{ "error": "Referencia #123456 ya registrada a las 11:42 AM", "code": "DUPLICATE_PAGO_MOVIL",
  "details": { "reference_code": "123456", "sale_id": "uuid", "stand_name": "Arepas La Gocha", "used_at": "2026-12-11T15:42:00.000Z" } }

// 409 PRICE_CHANGED
{ "error": "El precio de Torta de chocolate cambió", "code": "PRICE_CHANGED",
  "details": { "product_id": "uuid", "sent_price_usd_cents": 350, "current_price_usd_cents": 400 } }

// 422 PAYMENT_MISMATCH
{ "error": "Los pagos no cuadran con el total", "code": "PAYMENT_MISMATCH",
  "details": { "total_bs_cents": 42000, "net_bs": 40000, "diff_bs": -2000 } }
```

**`GET /api/sales?date=YYYY-MM-DD&stand_id=uuid&status=`**
- `emprendedor`: siempre su stand. `organizador`: `stand_id` opcional (sin él, todos).
- `status` opcional (ej. `CONFLICT_STOCK`); sin él, todos.
- Orden: `sold_at DESC`.
```json
{ "sales": [ /* Sale */ ] }
```

**`GET /api/payments/banks`** — **sin token** (lista oficial BCV/SUDEBAN de 27 bancos nacionales para el desplegable de Pago Móvil)
```json
{
  "banks": [
    { "code": "0102", "name": "Banco de Venezuela" },
    { "code": "0105", "name": "Banco Mercantil" },
    { "code": "0134", "name": "Banesco" }
  ]
}
```

### 5.7 Reportes

Solo cuentan ventas con `status = 'COMPLETED'`. Los totales en Bs son la **suma de `total_bs_cents` de cada venta** (cada una con su tasa congelada), **no** se reconvierte el total en dólares.

**`GET /api/reports/stand?date=YYYY-MM-DD&stand_id=uuid`** (emprendedor: su stand; organizador: `stand_id` obligatorio)
```json
{
  "date": "2026-12-11",
  "stand": { "id": "uuid", "name": "Arepas La Gocha" },
  "sales_count": 14,
  "total_usd_cents": 12500,
  "total_bs_cents": 656250,
  "by_method": {
    "DIVISA_USD":  { "currency": "USD", "in_cents": 8000,   "change_cents": 500,  "net_cents": 7500 },
    "EFECTIVO_BS": { "currency": "BS",  "in_cents": 150000, "change_cents": 26250, "net_cents": 123750 },
    "PAGO_MOVIL":  { "currency": "BS",  "in_cents": 140000, "change_cents": 0,    "net_cents": 140000 }
  },
  "top_products": [
    { "product_id": "uuid", "name": "Torta de chocolate", "quantity": 9, "total_usd_cents": 3150 }
  ],
  "conflicts_count": 1
}
```
`net_cents` = dinero real que debería haber en caja de ese tipo (`in − change`), en la moneda del método. `top_products`: máximo 5, ordenados por `quantity DESC`.

**`GET /api/reports/general?date=YYYY-MM-DD`** — solo `organizador`
```json
{
  "date": "2026-12-11",
  "sales_count": 40,
  "total_usd_cents": 50000,
  "total_bs_cents": 2625000,
  "by_method": { /* mismo formato que en el reporte de stand */ },
  "conflicts_count": 2,
  "stands": [
    {
      "stand_id": "uuid",
      "stand_name": "Arepas La Gocha",
      "sales_count": 14,
      "total_usd_cents": 12500,
      "total_bs_cents": 656250,
      "by_method": { /* ... */ },
      "conflicts_count": 1
    }
  ]
}
```
Los stands sin ventas aparecen igual con todo en `0`.

---

## 6. Endpoints Post-MVP A (suma puntos)

### 6.1 Catálogo público por QR

**`GET /api/public/stands/:slug/catalog`** — **sin token**
```json
{
  "stand": { "name": "Arepas La Gocha", "slug": "arepas-la-gocha", "description": "Arepas andinas y jugos naturales" },
  "rate_bs_per_usd": 939.3233,
  "products": [
    {
      "id": "uuid",
      "name": "Torta de chocolate",
      "description": "Porción",
      "price_usd_cents": 350,
      "price_bs_cents": 18375,
      "stock": 12,
      "in_stock": true
    }
  ]
}
```
Solo productos `active = true`. `price_bs_cents` = `usdToBs(price_usd_cents, tasa vigente)`. Slug inexistente → `404 STAND_NOT_FOUND`. No expone ventas ni usuarios.

**(Opcional) `GET /api/public/catalog`** — catálogo de toda la feria:
```json
{ "rate_bs_per_usd": 939.3233, "stands": [ { "stand": { /* ... */ }, "products": [ /* ... */ ] } ] }
```

### 6.2 Pago móvil repetido

**Decisión:** una referencia de pago móvil (`IN`) es **única en toda la feria**, sin importar el banco (el emprendedor muchas veces no anota el banco, y así no se escapan duplicados).

```sql
CREATE UNIQUE INDEX idx_unique_pago_movil_ref
ON sale_payments (reference_code)
WHERE method = 'PAGO_MOVIL' AND direction = 'IN';
```
El índice **no cubre** ventas en `CONFLICT_PAYMENT` si estas no insertan sus pagos; el backend debe guardar esos pagos en otra columna/tabla o insertar la venta sin sus `sale_payments` (decisión interna del backend, pero el resultado hacia el frontend es el de la sección 7.2).

**`GET /api/payments/check-reference?ref=123456`**
```json
// No usada
{ "exists": false }

// Ya usada
{ "exists": true, "reference_code": "123456", "sale_id": "uuid", "stand_name": "Arepas La Gocha", "used_at": "2026-12-11T15:42:00.000Z" }
```

---

## 7. Endpoints Post-MVP B (giro offline)

### 7.1 Snapshot para trabajar offline

**`GET /api/sync/bootstrap`** — `emprendedor`
```json
{
  "server_time": "2026-12-11T15:30:00.000Z",
  "rate_bs_per_usd": 939.3233,
  "stand": { "id": "uuid", "name": "Arepas La Gocha", "slug": "arepas-la-gocha" },
  "products": [ /* Product, solo active = true */ ],
  "recent_pago_movil_refs": ["123456", "987654"]
}
```
`recent_pago_movil_refs`: todas las referencias `PAGO_MOVIL IN` **de toda la feria** del día actual (zona Caracas), porque el duplicado se valida a nivel feria.

### 7.2 Sincronizar ventas hechas offline

**`POST /api/sync/sales`** — `emprendedor`
```json
// Request: máximo 100 ventas, ordenadas por sold_at ASC
{ "sales": [ /* SaleInput, mismo formato que POST /api/sales */ ] }
```

Diferencias con `POST /api/sales` (porque el dinero **ya se cobró** en el mundo real):
- `rate_applied`: se acepta cualquier tasa que exista en `exchange_rates` (era la vigente cuando se vendió).
- `unit_price_usd_cents`: se acepta el precio que manda el cliente (**no** da `PRICE_CHANGED`); es el que vio y pagó el comprador.
- Cada venta va en su **propia transacción**: una venta en conflicto no bloquea las demás.
- Una venta en conflicto **se guarda** con su status y **no** descuenta stock ni suma en reportes.

```json
// 200 — siempre 200 si el lote se procesó; el resultado va por venta, en el mismo orden del request
{
  "results": [
    { "client_sale_id": "uuid-1", "status": "COMPLETED", "sale_id": "uuid" },
    { "client_sale_id": "uuid-2", "status": "ALREADY_SYNCED", "sale_id": "uuid" },
    {
      "client_sale_id": "uuid-3",
      "status": "CONFLICT_STOCK",
      "sale_id": "uuid",
      "conflict_reason": "Torta de chocolate agotada antes de sincronizar",
      "failed_items": [ { "product_id": "uuid", "product_name": "Torta de chocolate", "requested": 1, "available": 0 } ]
    },
    {
      "client_sale_id": "uuid-4",
      "status": "CONFLICT_PAYMENT",
      "sale_id": "uuid",
      "conflict_reason": "Referencia #123456 ya registrada en otra venta"
    },
    {
      "client_sale_id": "uuid-5",
      "status": "REJECTED",
      "error": { "error": "Los pagos no cuadran con el total", "code": "PAYMENT_MISMATCH", "details": {} }
    }
  ]
}
```
- `REJECTED`: la venta tiene datos inválidos (validación, cuadre, tasa inexistente). **No se guarda**; `sale_id` no viene.
- Si una venta trae conflicto de stock **y** de pago a la vez, gana `CONFLICT_STOCK`.

Cómo lo interpreta el frontend (estado local en `outboxSales`):

| Resultado del servidor | Estado local |
| :--- | :--- |
| `COMPLETED`, `ALREADY_SYNCED` | `SYNCED` |
| `CONFLICT_STOCK`, `CONFLICT_PAYMENT` | `CONFLICT` (alerta visible) |
| `REJECTED` | `CONFLICT` (con el mensaje de error) |
| Error de red / 5xx | sigue `PENDING_SYNC`, se reintenta |

---

## 8. Datos del seed (los dos usamos los mismos)

| Usuario | Email | Clave | Rol | Stand (slug) |
| :--- | :--- | :--- | :--- | :--- |
| Organizador | `organizador@feria.com` | `feria123` | `organizador` | — |
| María Pérez | `arepas@feria.com` | `feria123` | `emprendedor` | `arepas-la-gocha` (Arepas La Gocha) |
| José Ramírez | `artesania@feria.com` | `feria123` | `emprendedor` | `artesania-andina` (Artesanía Andina) |

- Tasa inicial: `939.3233` (`source: MANUAL`).
- 8 productos (fuente de verdad: `backend/src/db/seed.js`; el servidor simulado del frontend usa los mismos):

| Stand | Producto | Precio | Stock |
| :--- | :--- | ---: | ---: |
| Arepas La Gocha | Arepa de queso | $3.50 | 20 |
| Arepas La Gocha | Arepa reina pepiada | $5.00 | 12 |
| Arepas La Gocha | Jugo de mora | $2.00 | 4 |
| Arepas La Gocha | Pastelito de carne | $1.50 | **1** |
| Artesanía Andina | Llavero de madera | $3.00 | 25 |
| Artesanía Andina | Ruana de lana | $45.00 | 3 |
| Artesanía Andina | Taza pintada a mano | $8.00 | **1** |
| Artesanía Andina | Pulsera tejida | $2.50 | **0** |

---

## 9. Cambios respecto a `documento.md`

1. Query params en `snake_case`: `?stand_id=` (antes `?standId=`).
2. `POST /api/auth/login` devuelve también `email` y `stand_slug` (necesario para el QR).
3. Tasa: `NUMERIC(12,4)` en BD, **número** en las respuestas, string en `rate_applied`, y en cálculos entero `rate_e4`. Se descarta la variante `rate_cents`.
4. Tolerancia de cuadre única: `TOLERANCE_BS_CENTS = 100`, la misma en frontend y backend (antes el frontend exigía `pendiente === 0`).
5. `items` incluyen `unit_price_usd_cents` (precio visto por el comprador) → nuevo error `PRICE_CHANGED` online; en sync se respeta el precio del cliente.
6. `rate_applied` lo manda siempre el frontend (tasa congelada al abrir el cobro) y el backend valida que exista en `exchange_rates`.
7. `POST /api/sales` es **idempotente** por `client_sale_id` (responde `200` + `already_existed: true`).
8. Nuevos endpoints: `GET /api/health` y `GET /api/sales`.
9. Resultados de sync unificados: `COMPLETED`, `ALREADY_SYNCED`, `CONFLICT_STOCK`, `CONFLICT_PAYMENT`, `REJECTED` (el frontend ya no espera `SYNCED` del servidor).
10. Pago móvil: unicidad por `reference_code` en toda la feria, sin banco.
11. Fechas de reporte en zona `America/Caracas`.
12. JWT de 12 h.

### Historial de este contrato
- **v2 (alineado con el backend en `main` @ `3472d95`):** tasa como número + campos `source`, `rate_date`, `is_today`, `updated_by`; `PUT /rate` acepta `{ source }` y responde `201`; nuevos `GET /rate/status` y `GET /rate/suggested`; stands con `owners: []` y `PATCH /stands/:id`; `GET /health` devuelve `time`; códigos de error `BAD_JSON`, `BAD_REQUEST`, `DUPLICATE`, `DUPLICATE_SLUG`, `RATE_PROVIDER_UNAVAILABLE`, `INTERNAL` (y sin `TOKEN_EXPIRED`); seed real del backend. Pendiente: `entrepreneur` en `POST /api/stands`.
