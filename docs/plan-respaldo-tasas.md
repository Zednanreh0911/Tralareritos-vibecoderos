# Plan de respaldo — Tasa del día sin internet

> Complementa `contrato-api.md` (sección 5.3). Backend: **implementado** en la rama
> `feat/be-rate-backup`. Frontend: pendiente (sección 4).

## 1. Idea central

- La tasa del día **vive en PostgreSQL** (`exchange_rates`). Internet solo se necesita
  **una vez al día** para traerla de DolarApi (BCV).
- Si no se puede traer, **nunca se inventa**: se le pide al organizador que la ingrese
  a mano, explicándole qué pasó.
- Una vez guardada, ningún cobro, reporte ni catálogo vuelve a depender de internet.
- Las tasas **nunca se borran ni se sobreescriben** (cada cambio es una fila nueva), así
  las ventas hechas offline con una tasa anterior se pueden validar al sincronizar.

Cada tasa guarda su origen en `source`: `MANUAL` (la escribió el organizador) o `BCV` /
`PARALELO` (vino de DolarApi). Un día es la fecha en zona `America/Caracas`.

## 2. Escenario 1 — Sin internet desde el inicio del día

| Momento | Qué pasa |
| --- | --- |
| Arranca el servidor | Un job intenta traer la tasa BCV. Si falla, deja el error registrado y **reintenta cada 10 min** (`RATE_RETRY_MS`). |
| El organizador entra al panel | El frontend llama `GET /api/settings/rate/status`. Sin tasa de hoy y sin DolarApi → `requires_manual_rate: true` + `message`. |
| Frontend del organizador | Muestra un **modal que no se puede cerrar** con el mensaje, la última tasa conocida (de ayer) como referencia, un campo para la tasa y un botón "Reintentar BCV" (`?retry=true`). |
| El organizador guarda | `PUT /api/settings/rate { rate_bs_per_usd }` → queda como tasa de hoy (`source: MANUAL`). Se cierra el modal. |
| Vuelve internet más tarde | El job **no** pisa la tasa manual. El organizador puede ver `provider.bcv_rate` y decidir si la actualiza con `{ source: "BCV" }`. |
| Emprendedores mientras tanto | `GET /api/settings/rate` devuelve la tasa de ayer con `is_today: false` → el POS muestra un aviso amarillo: *"El organizador aún no ha fijado la tasa de hoy; se usa la del DD/MM"*. |

Mensaje que ve el organizador (lo arma el backend):

> No se pudo obtener la tasa del BCV automáticamente (sin conexión con el proveedor de
> tasas). Ingresa manualmente la tasa del día para poder cobrar.

## 3. Escenario 2 — Se pierde internet después de tener la tasa

Hay dos casos distintos de "se fue el internet":

**A. El servidor pierde salida a internet (la red local sigue funcionando).**
No pasa nada: la tasa ya está en PostgreSQL. `GET /rate`, ventas y reportes no llaman a
DolarApi. Solo `GET /rate/suggested` responde `502` (el frontend oculta el botón "Usar BCV").
El organizador puede seguir corrigiendo la tasa a mano.

**B. El dispositivo pierde conexión con el backend (giro 12:30).**
1. Al iniciar sesión / abrir el POS con conexión, el frontend guarda la tasa en IndexedDB
   (`meta.rate`, viene de `GET /api/settings/rate` o de `/api/sync/bootstrap`).
2. Sin conexión, el POS sigue cobrando con esa tasa guardada y la manda como
   `rate_applied` en cada venta (tasa congelada).
3. Al volver la conexión, `POST /api/sync/sales` acepta cualquier `rate_applied` que exista
   en `exchange_rates` (por eso nunca se borran tasas), aunque el organizador la haya
   cambiado mientras tanto.
4. Tras sincronizar, el frontend refresca la tasa y la vuelve a guardar en IndexedDB.

Caso borde: un dispositivo que **nunca** tuvo conexión hoy y no tiene tasa guardada no
puede cobrar (no hay `rate_applied` válida). El POS muestra: *"Conéctate una vez para
descargar la tasa del día"*. Si tiene la de ayer guardada, puede cobrar con aviso.

## 4. Contrato de los endpoints

### `GET /api/settings/rate` (público) — campos nuevos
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

### `GET /api/settings/rate/status` (organizador) — nuevo
`?retry=true` fuerza un reintento inmediato (si no, máximo 1 intento por minuto).
```json
{
  "date": "2026-12-11",
  "has_rate_today": false,
  "requires_manual_rate": true,
  "rate": null,
  "last_known_rate": { "rate_bs_per_usd": 939.3233, "rate_date": "2026-12-10", "is_today": false, "...": "..." },
  "provider": {
    "name": "DolarApi (BCV)",
    "available": false,
    "last_attempt_at": "2026-12-11T12:00:00.000Z",
    "last_success_at": null,
    "error": "fetch failed",
    "bcv_rate": null
  },
  "message": "No se pudo obtener la tasa del BCV automáticamente (...). Ingresa manualmente la tasa del día para poder cobrar."
}
```
Con tasa de hoy: `requires_manual_rate: false`, `rate` con la tasa, `last_known_rate: null`,
`message: null`.

### Tareas de frontend
- [ ] Al entrar como organizador, llamar `/rate/status`; si `requires_manual_rate`, abrir el modal.
- [ ] Botón "Reintentar BCV" → `/rate/status?retry=true`.
- [ ] POS: aviso si `is_today === false`.
- [ ] Guardar la tasa en IndexedDB y usarla como `rate_applied` sin conexión.
- [ ] Bloquear el cobro offline si no hay ninguna tasa guardada.

## 5. Cómo demostrarlo al jurado

1. **Escenario 1:** desconectar el Wi-Fi del servidor y arrancarlo → el log dice
   "Sin tasa del día…" → entrar como organizador → aparece el modal → ingresar la tasa →
   el POS del emprendedor ya la muestra.
2. **Reconexión:** reconectar y "Reintentar BCV" → el sistema no pisa la tasa manual y
   muestra la del BCV como sugerencia.
3. **Escenario 2:** con la tasa ya cargada, desconectar internet → seguir cobrando
   (en el servidor y en modo offline del POS) con la misma tasa.

Todo lo anterior está cubierto por `backend/test/api/daily-rate.test.js`.
