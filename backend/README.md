# Backend — Feria de la IW

Node.js (Express 5) + PostgreSQL. Ver el plan completo en `../documento.md`.

## Arranque

```bash
cd backend
npm install
cp .env.example .env          # ajusta DATABASE_URL / JWT_SECRET
createdb -h localhost -U postgres feria_iw
npm run db:setup              # migraciones + datos de demo (¡el seed borra todo!)
npm run dev                   # http://localhost:4000/api
```

Usuarios de demo (contraseña `feria123`):

| Email | Rol |
| --- | --- |
| organizador@feria.com | organizador |
| arepas@feria.com | emprendedor · Arepas La Gocha |
| artesania@feria.com | emprendedor · Artesanía Andina |

## Pruebas

```bash
npm test               # todas las pruebas (node:test + supertest)
npm run test:coverage  # con reporte de cobertura
```

- Usan la BD `feria_iw_test` (configurada en `.env.test`), que se crea sola si no existe.
  Cada archivo la re-siembra, así que **nunca tocan tu BD de desarrollo**.
- DolarApi se simula (mock de `fetch`): las pruebas no necesitan internet.
- `test/unit/`: utilidades y middlewares. `test/api/`: cada endpoint (casos felices,
  validaciones, permisos por rol, 401/403/404/409/502).

## Convenciones

- Dinero siempre en **centavos enteros** (`price_usd_cents`, `total_bs_cents`).
- Tasa: `rate_bs_per_usd` como número con hasta 4 decimales (`939.3233`).
- Errores: `{ error, code, details }` con status HTTP adecuado.
- Auth: header `Authorization: Bearer <token>`.

## Endpoints disponibles

| Método | Ruta | Acceso | Notas |
| --- | --- | --- | --- |
| GET | `/api/health` | público | |
| POST | `/api/auth/login` | público | body `{ email, password }` → `{ token, user }` |
| GET | `/api/auth/me` | autenticado | → `{ user }` |
| GET | `/api/settings/rate` | público | → `{ rate_bs_per_usd, source, updated_at, updated_by, rate_date, is_today }` |
| GET | `/api/settings/rate/status` | organizador | ¿hay tasa de hoy? Si no y no hay internet → `requires_manual_rate: true` + `message`. `?retry=true` reintenta DolarApi |
| GET | `/api/settings/rate/suggested` | organizador | tasas BCV / paralelo de DolarApi → `{ rates: [{ source, label, rate_bs_per_usd, updated_at }] }` |
| PUT | `/api/settings/rate` | organizador | body `{ rate_bs_per_usd }` (manual) **o** `{ source: "BCV" \| "PARALELO" }` |
| GET | `/api/stands` | organizador | → `{ stands: [{ ..., owners: [] }] }` |
| POST | `/api/stands` | organizador | body `{ name, slug?, description? }` |
| PATCH | `/api/stands/:id` | organizador | body `{ name?, description?, active? }` |

`user` = `{ id, name, email, role, stand_id, stand_name, stand_slug }`.

Al arrancar, el servidor intenta traer la tasa BCV de DolarApi y reintenta cada
`RATE_RETRY_MS` hasta tener la tasa de hoy. Nunca pisa una tasa ingresada a mano. Si no
hay internet, el organizador la ingresa manualmente. Ver `../docs/plan-respaldo-tasas.md`.
