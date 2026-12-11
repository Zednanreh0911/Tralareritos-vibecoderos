-- Origen de cada tasa: la escribió el organizador (MANUAL) o la trajo el
-- sistema/organizador desde DolarApi (BCV | PARALELO).
ALTER TABLE exchange_rates
  ADD COLUMN source TEXT NOT NULL DEFAULT 'MANUAL'
  CHECK (source IN ('MANUAL', 'BCV', 'PARALELO'));
