-- Tablas MVP — Feria de la IW
-- Todo dinero en centavos (INTEGER). Tasa en NUMERIC(12,4).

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
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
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
  -- DIVISA_USD siempre en USD; EFECTIVO_BS y PAGO_MOVIL siempre en Bs.
  CONSTRAINT metodo_moneda_coherente CHECK (
    (method = 'DIVISA_USD' AND currency = 'USD') OR
    (method IN ('EFECTIVO_BS', 'PAGO_MOVIL') AND currency = 'BS')
  ),
  CONSTRAINT pago_movil_con_referencia CHECK (
    NOT (method = 'PAGO_MOVIL' AND direction = 'IN' AND reference_code IS NULL)
  )
);
CREATE INDEX idx_sale_payments_sale ON sale_payments (sale_id);
