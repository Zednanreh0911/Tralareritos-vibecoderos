-- Base de datos de prueba — Feria de la IW
-- Incluye esquema completo (migraciones 001 + 002) y datos de demostración con ventas.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  filename   TEXT PRIMARY KEY,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE stands (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL UNIQUE,
  description TEXT,
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('organizador', 'emprendedor')),
  stand_id      UUID REFERENCES stands(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT emprendedor_tiene_stand
    CHECK (role <> 'emprendedor' OR stand_id IS NOT NULL)
);

CREATE TABLE exchange_rates (
  id              SERIAL PRIMARY KEY,
  rate_bs_per_usd NUMERIC(12,4) NOT NULL CHECK (rate_bs_per_usd > 0),
  updated_by      UUID REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source          TEXT NOT NULL DEFAULT 'MANUAL'
    CHECK (source IN ('MANUAL', 'BCV', 'PARALELO'))
);
CREATE INDEX idx_exchange_rates_created_at ON exchange_rates (created_at DESC);

CREATE TABLE products (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  stand_id        UUID NOT NULL REFERENCES stands(id),
  name            TEXT NOT NULL,
  description     TEXT,
  price_usd_cents INTEGER NOT NULL CHECK (price_usd_cents >= 0),
  stock           INTEGER NOT NULL CHECK (stock >= 0),
  active          BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_products_stand ON products (stand_id);

CREATE TABLE sales (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_sale_id  UUID NOT NULL UNIQUE,
  stand_id        UUID NOT NULL REFERENCES stands(id),
  seller_id       UUID NOT NULL REFERENCES users(id),
  rate_applied    NUMERIC(12,4) NOT NULL,
  total_usd_cents INTEGER NOT NULL,
  total_bs_cents  INTEGER NOT NULL,
  status          TEXT NOT NULL DEFAULT 'COMPLETED',
  conflict_reason TEXT,
  sold_at         TIMESTAMPTZ NOT NULL,
  synced_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_sales_stand_sold_at ON sales (stand_id, sold_at);

CREATE TABLE sale_items (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id               UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  product_id            UUID NOT NULL REFERENCES products(id),
  product_name_snapshot TEXT NOT NULL,
  quantity              INTEGER NOT NULL CHECK (quantity > 0),
  unit_price_usd_cents  INTEGER NOT NULL
);
CREATE INDEX idx_sale_items_sale ON sale_items (sale_id);

CREATE TABLE sale_payments (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id        UUID NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
  direction      TEXT NOT NULL CHECK (direction IN ('IN', 'CHANGE')),
  method         TEXT NOT NULL CHECK (method IN ('EFECTIVO_BS', 'PAGO_MOVIL', 'DIVISA_USD')),
  currency       TEXT NOT NULL CHECK (currency IN ('USD', 'BS')),
  amount_cents   INTEGER NOT NULL CHECK (amount_cents > 0),
  reference_code TEXT,
  bank_code      TEXT,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT metodo_moneda_coherente CHECK (
    (method = 'DIVISA_USD' AND currency = 'USD') OR
    (method IN ('EFECTIVO_BS', 'PAGO_MOVIL') AND currency = 'BS')
  ),
  CONSTRAINT pago_movil_con_referencia CHECK (
    NOT (method = 'PAGO_MOVIL' AND direction = 'IN' AND reference_code IS NULL)
  )
);
CREATE INDEX idx_sale_payments_sale ON sale_payments (sale_id);

INSERT INTO schema_migrations (filename) VALUES
  ('001_init.sql'),
  ('002_rate_source.sql');

-- Stands
INSERT INTO stands (id, name, slug, description) VALUES
  ('11111111-1111-4111-8111-111111111111', 'Arepas La Gocha', 'arepas-la-gocha', 'Arepas andinas y jugos naturales'),
  ('22222222-2222-4222-8222-222222222222', 'Artesanía Andina', 'artesania-andina', 'Artesanía tachirense hecha a mano');

-- Usuarios (contraseña bcrypt para "feria123")
INSERT INTO users (id, name, email, password_hash, role, stand_id) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Organización IW', 'organizador@feria.com', '$2b$10$aZrNAIqKqRRyhKW4L8RxbuDwRXcrjW57VmWu6KBiOnKgyN2JNzMNm', 'organizador', NULL),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'María Pérez', 'arepas@feria.com', '$2b$10$aZrNAIqKqRRyhKW4L8RxbuDwRXcrjW57VmWu6KBiOnKgyN2JNzMNm', 'emprendedor', '11111111-1111-4111-8111-111111111111'),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'José Ramírez', 'artesania@feria.com', '$2b$10$aZrNAIqKqRRyhKW4L8RxbuDwRXcrjW57VmWu6KBiOnKgyN2JNzMNm', 'emprendedor', '22222222-2222-4222-8222-222222222222');

-- Tasa del día
INSERT INTO exchange_rates (rate_bs_per_usd, updated_by, source) VALUES
  (939.3233, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'MANUAL');

-- Productos
INSERT INTO products (id, stand_id, name, description, price_usd_cents, stock) VALUES
  ('10000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'Arepa de queso', 'Arepa andina de trigo con queso ahumado', 350, 18),
  ('10000000-0000-4000-8000-000000000002', '11111111-1111-4111-8111-111111111111', 'Arepa reina pepiada', NULL, 500, 12),
  ('10000000-0000-4000-8000-000000000003', '11111111-1111-4111-8111-111111111111', 'Jugo de mora', 'Vaso de 500 ml', 200, 4),
  ('10000000-0000-4000-8000-000000000004', '11111111-1111-4111-8111-111111111111', 'Pastelito de carne', NULL, 150, 1),
  ('20000000-0000-4000-8000-000000000001', '22222222-2222-4222-8222-222222222222', 'Llavero de madera', NULL, 300, 25),
  ('20000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'Ruana de lana', 'Talla única', 4500, 2),
  ('20000000-0000-4000-8000-000000000003', '22222222-2222-4222-8222-222222222222', 'Taza pintada a mano', NULL, 800, 1),
  ('20000000-0000-4000-8000-000000000004', '22222222-2222-4222-8222-222222222222', 'Pulsera tejida', NULL, 250, 0);

-- Ventas de prueba
INSERT INTO sales (id, client_sale_id, stand_id, seller_id, rate_applied, total_usd_cents, total_bs_cents, status, sold_at) VALUES
  ('90000000-0000-4000-8000-000000000001', '91000000-0000-4000-8000-000000000001', '11111111-1111-4111-8111-111111111111', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 939.3233, 700, 657526, 'COMPLETED', '2026-12-11T15:30:00.000Z'),
  ('90000000-0000-4000-8000-000000000002', '91000000-0000-4000-8000-000000000002', '22222222-2222-4222-8222-222222222222', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 939.3233, 4500, 4226955, 'COMPLETED', '2026-12-11T16:15:00.000Z');

INSERT INTO sale_items (sale_id, product_id, product_name_snapshot, quantity, unit_price_usd_cents) VALUES
  ('90000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Arepa de queso', 2, 350),
  ('90000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'Ruana de lana', 1, 4500);

INSERT INTO sale_payments (sale_id, direction, method, currency, amount_cents, reference_code, bank_code) VALUES
  ('90000000-0000-4000-8000-000000000001', 'IN',     'DIVISA_USD',  'USD', 1000,   NULL,     NULL),
  ('90000000-0000-4000-8000-000000000001', 'CHANGE', 'DIVISA_USD',  'USD', 200,    NULL,     NULL),
  ('90000000-0000-4000-8000-000000000001', 'CHANGE', 'EFECTIVO_BS', 'BS',  93932,  NULL,     NULL),
  ('90000000-0000-4000-8000-000000000002', 'IN',     'PAGO_MOVIL',  'BS',  4226955, '482910', '0102');

COMMIT;
