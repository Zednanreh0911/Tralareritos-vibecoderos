# Avances del Frontend — Feria de la IW

> Registro de lo que se ha desarrollado en `frontend/`, lo pendiente y las decisiones tomadas.
> Última actualización: 11/12/2026.
>
> Documentos relacionados:
> - `docs/contrato-api.md` — contrato frontend/backend (**v2**; manda sobre todo lo demás).
> - `docs/backend-avances.md` — avances del backend.
> - `docs/plan-respaldo-tasas.md` — tasa del día sin internet.
> - `documento.md` — plan maestro (roadmap).

---

## ⚠️ Para el backend: lee esto primero

El **contrato pasó a v2** y ahora **describe lo que el backend ya hace** (`main` @ `3472d95`).
El frontend ya está adaptado a ese formato. Por eso, de la lista
*"Diferencias pendientes con docs/contrato-api.md"* de `docs/backend-avances.md`:

**Ya NO hay que hacer** (el contrato v2 acepta lo que existe; cambiarlo rompería el frontend):

| Item de `backend-avances.md` | Queda así (v2) |
| :--- | :--- |
| `GET /api/health`: `time` → `server_time` | Se queda `time` |
| Tasa como string, `updated_by_name`, `PUT` responde `200` | Tasa **número**, `updated_by`, `PUT` responde `201`, con `source` / `rate_date` / `is_today` |
| Errores de validación en `details.issues` | `details` sigue siendo la lista `[{ path, message }]` |
| Token vencido → `TOKEN_EXPIRED` | Se queda `UNAUTHORIZED` |
| Error 500 → `INTERNAL_ERROR` | Se queda `INTERNAL` |
| Stands: `entrepreneur` en lugar de `owners` | Se queda `owners: []` |
| Slug repetido con código del contrato | Se queda `DUPLICATE_SLUG` |
| Seed `emprendedor1@` / `dulces-maria` / `"52.5000"` | Se queda el seed actual (`arepas@`, `artesania@`, `939.3233`); el simulador del frontend usa el mismo |
| Agregar al contrato `/rate/status`, `/rate/suggested`, `PUT` con `source`, `PATCH /stands/:id`, `BAD_JSON`, `DUPLICATE`, `RATE_PROVIDER_UNAVAILABLE` | Ya están en la v2 |

**Sí queda pendiente:**
1. **Copiar `utils/money.js`** tal cual desde `docs/contrato-api.md` §2 (el frontend ya lo usa; ambos lados deben calcular igual). Es necesario para `POST /api/sales`.
2. **Por acordar:** que `POST /api/stands` pueda crear la cuenta del emprendedor (`entrepreneur: { name, email, password }`). Hoy no hay forma de crear desde la app el usuario dueño de un stand nuevo. Marcado como pendiente en el contrato §5.4.
3. Seguir con **P2 Productos** y **P3 Ventas** según el contrato (§5.5 y §5.6): es lo que el frontend necesita para la caja.

Nota: el frontend manda `rate_applied` como **string** (`"939.3233"`). El backend debe aceptarlo como string o número al validar que exista en `exchange_rates`.

---

## Resumen

| Roadmap (`documento.md` §3) | Estado |
| :--- | :--- |
| **1.** Setup Vite + Tailwind, login, navbar, mocks | ✅ Hecho |
| Extra: marca oficial de Industrial Week | ✅ Hecho |
| **2.** Inventario + POS + `PaymentModal` (cobro + vuelto mixto) | ✅ Hecho (con el simulador; falta probar con el backend real) |
| **3.** Reporte del stand + dashboard del organizador | ⏳ Pendiente |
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
- [x] Probado de punta a punta en Chrome (18 verificaciones): carrito, $10 con vuelto $1,50, pago mixto Bs + Pago Móvil, referencia repetida bloqueada, último producto agotado, inventario.

### Servidor simulado (`src/api/mock/`)
- [x] Imita al backend según el contrato v2 para trabajar sin él: login, tasa, stands, productos, **ventas completas** (idempotencia, `PRICE_CHANGED`, cuadre con `checkPayments`, pago móvil repetido, stock), historial, reportes, catálogo público.
- [x] Mismos datos que `backend/src/db/seed.js`. Se guarda en `localStorage` (`iw.mockdb.v2`).
- [x] Con `VITE_USE_MOCKS=false` en `frontend/.env` se usa el backend real (`VITE_API_URL`, por defecto `http://localhost:4000/api`).

### Marca
- [x] Logo horizontal, mascota y favicons oficiales en `frontend/public/` (copiados de `/logo`, que no se sube a GitHub).
- [x] Paleta marino + naranja casco, Archivo Black + Inter (fuentes locales, funcionan offline), cuadrícula de plano, botones con contorno y sombra sólida.
- [x] Decisión: barra y paneles en marino, área de trabajo en claro para leer bien la caja con luz de día.

---

## Por acordar con el backend

- **Tolerancia del cuadre con tasas altas.** `TOLERANCE_BS_CENTS = 100` (Bs 1,00) se pensó con tasa ~52. Con la tasa real (~939 Bs/$) un centavo de dólar vale Bs 9,39, así que un pago en $ redondeado al centavo puede quedar hasta ~Bs 4,70 por encima o por debajo y no cuadra: la caja obliga a completar esos bolívares con otra línea. El frontend ya redondea lo mejor posible (ej. vuelto de $2,00 y no $1,99), pero para pagos mixtos conviene que la tolerancia sea **medio centavo de dólar en Bs**: `max(100, ceil(usdToBs(1, rateE4) / 2))`. Es un cambio a `money.js` y debe hacerse en los dos lados a la vez.
- Crear la cuenta del emprendedor desde `POST /api/stands` (ver contrato §5.4).

---

## Cómo levantarlo

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (modo demo con datos simulados)
```

Usuarios (clave `feria123`): `organizador@feria.com`, `arepas@feria.com`, `artesania@feria.com`
(en modo demo hay botones de acceso rápido en el login).

---

## Siguientes pasos

1. **F5** Reporte del día del stand (`/reports`).
2. **F2** Resto del organizador: resumen general, stands y modal de tasa manual (`/rate/status`).
3. **F6–F7** Catálogo QR público y alerta de pago móvil repetido al escribir la referencia.
4. **F8** Modo offline (PWA + IndexedDB + sincronización).

---

## Historial

| Fecha | Commit | Cambio |
| :--- | :--- | :--- |
| 11/12/2026 | `727dc4d` | Contrato API v1 |
| 11/12/2026 | `2bb06fd` | Base del frontend, login por rol, navbar, tasa del día, servidor simulado |
| 11/12/2026 | `2c23273` | Contrato v2 alineado con el backend |
| 11/12/2026 | `aea5608` | Marca oficial de Industrial Week |
