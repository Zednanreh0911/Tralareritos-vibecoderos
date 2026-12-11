# Feria de la IW — Tralareritos Vibecoderos

Sistema de gestión y punto de venta (POS) bimoneda (**USD / Bs**) para los stands de la **Feria de la Industrial Week**. Permite administrar stands, inventario, tasa de cambio del día (con respaldo sin internet) y registrar ventas con pagos combinados y vueltos mixtos.

---

## Stack tecnológico

- **Backend:** Node.js (ES modules), Express 5, PostgreSQL (`pg`), Zod, JWT (`jsonwebtoken`), `bcryptjs`, `node:test` + `supertest`.
- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router 7, `lucide-react`.

---

## Estructura del repositorio

```text
.
├── backend/                  # API REST, migraciones SQL, seed y pruebas
├── frontend/                 # Aplicación web (en rama main)
└── docs/
    ├── contrato-api.md       # Contrato API compartido frontend/backend (v2)
    ├── backend-avances.md    # Estado, endpoints y tareas del backend
    ├── frontend-avances.md   # Estado y guía del frontend
    └── plan-respaldo-tasas.md# Estrategia de tasa del día con y sin internet
```

---

## Cómo levantar el proyecto

### 1. Backend (`http://localhost:4000/api`)

```bash
cd backend
npm install
cp .env.example .env          # ajusta DATABASE_URL y JWT_SECRET
createdb -h localhost -U postgres feria_iw
npm run db:setup              # ejecuta migraciones y carga datos de demo
npm run dev
```

Pruebas automáticas del backend (usan la BD aislada `feria_iw_test` sin tocar desarrollo):

```bash
cd backend
npm test
```

Más detalles en [`backend/README.md`](backend/README.md).

### 2. Frontend (`http://localhost:5173`)

> Disponible en la rama `main`.

```bash
cd frontend
npm install
npm run dev                   # modo demo con servidor simulado en localStorage
```

Para conectarlo al backend real, configura `VITE_USE_MOCKS=false` en `frontend/.env` (usa `VITE_API_URL`, por defecto `http://localhost:4000/api`).

---

## Usuarios de demo

Contraseña para todos los usuarios: **`feria123`**

| Email | Rol | Stand |
| :--- | :--- | :--- |
| `organizador@feria.com` | `organizador` | — |
| `arepas@feria.com` | `emprendedor` | Arepas La Gocha (`arepas-la-gocha`) |
| `artesania@feria.com` | `emprendedor` | Artesanía Andina (`artesania-andina`) |

---

## Decisiones técnicas clave

- **Dinero en enteros:** todos los montos se manejan en centavos (`price_usd_cents`, `total_bs_cents`) usando la misma implementación de `utils/money.js` en frontend y backend.
- **Tasa de cambio:** `NUMERIC(12,4)` en PostgreSQL, con obtención automática desde DolarApi al arrancar y respaldo manual para operar sin conexión.
- **Zona horaria:** los filtros por fecha y la tasa del día usan `America/Caracas` (UTC-4).

---

## Documentación

- [Contrato API (v2)](docs/contrato-api.md)
- [Avances del Backend](docs/backend-avances.md)
- [Avances del Frontend](docs/frontend-avances.md)
- [Plan de respaldo de tasas](docs/plan-respaldo-tasas.md)
- [Guía del Backend](backend/README.md)
