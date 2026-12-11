// Datos iniciales del servidor simulado.
// Son los mismos del seed real del backend (backend/src/db/seed.js) y del contrato (sección 8).

const ORG = '00000000-0000-4000-8000-000000000001';
const MARIA = '00000000-0000-4000-8000-000000000002';
const JOSE = '00000000-0000-4000-8000-000000000003';
const ST_AREPAS = '10000000-0000-4000-8000-000000000001';
const ST_ARTESANIA = '10000000-0000-4000-8000-000000000002';

const p = (n, stand_id, name, description, price_usd_cents, stock) => ({
  id: `20000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
  stand_id,
  name,
  description,
  price_usd_cents,
  stock,
  active: true,
  updated_at: new Date().toISOString(),
});

export function createSeed() {
  const now = new Date().toISOString();
  return {
    users: [
      { id: ORG, name: 'Organización IW', email: 'organizador@feria.com', password: 'feria123', role: 'organizador', stand_id: null },
      { id: MARIA, name: 'María Pérez', email: 'arepas@feria.com', password: 'feria123', role: 'emprendedor', stand_id: ST_AREPAS },
      { id: JOSE, name: 'José Ramírez', email: 'artesania@feria.com', password: 'feria123', role: 'emprendedor', stand_id: ST_ARTESANIA },
    ],
    stands: [
      { id: ST_AREPAS, name: 'Arepas La Gocha', slug: 'arepas-la-gocha', description: 'Arepas andinas y jugos naturales', active: true, created_at: now },
      { id: ST_ARTESANIA, name: 'Artesanía Andina', slug: 'artesania-andina', description: 'Artesanía tachirense hecha a mano', active: true, created_at: now },
    ],
    rates: [
      { rate_bs_per_usd: '939.3233', created_at: now, updated_by: ORG },
    ],
    products: [
      p(1, ST_AREPAS, 'Arepa de queso', 'Arepa andina de trigo con queso ahumado', 350, 20),
      p(2, ST_AREPAS, 'Arepa reina pepiada', null, 500, 12),
      p(3, ST_AREPAS, 'Jugo de mora', 'Vaso de 500 ml', 200, 4),
      p(4, ST_AREPAS, 'Pastelito de carne', null, 150, 1),
      p(5, ST_ARTESANIA, 'Llavero de madera', null, 300, 25),
      p(6, ST_ARTESANIA, 'Ruana de lana', 'Talla única', 4500, 3),
      p(7, ST_ARTESANIA, 'Taza pintada a mano', null, 800, 1),
      p(8, ST_ARTESANIA, 'Pulsera tejida', null, 250, 0),
    ],
    sales: [],
  };
}
