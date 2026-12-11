// Datos de demo. ¡Borra todo y vuelve a sembrar! Solo para desarrollo.
import bcrypt from 'bcryptjs';
import { pool, withTransaction } from '../config/db.js';

export const PASSWORD = 'feria123';

// En tests usamos un costo bajo de bcrypt para que el seed sea rápido.
const BCRYPT_ROUNDS = process.env.NODE_ENV === 'test' ? 4 : 10;

export async function seedDatabase({ log = console.log } = {}) {
  const hash = await bcrypt.hash(PASSWORD, BCRYPT_ROUNDS);

  await withTransaction(async (db) => {
    await db.query(`TRUNCATE sale_payments, sale_items, sales, products,
                    exchange_rates, users, stands RESTART IDENTITY CASCADE`);

    const { rows: [org] } = await db.query(
      `INSERT INTO users (name, email, password_hash, role)
       VALUES ('Organización IW', 'organizador@feria.com', $1, 'organizador')
       RETURNING id`,
      [hash],
    );

    await db.query(
      'INSERT INTO exchange_rates (rate_bs_per_usd, updated_by) VALUES ($1, $2)',
      ['939.3233', org.id],
    );

    const stands = [
      {
        name: 'Arepas La Gocha',
        slug: 'arepas-la-gocha',
        description: 'Arepas andinas y jugos naturales',
        owner: { name: 'María Pérez', email: 'arepas@feria.com' },
        products: [
          ['Arepa de queso', 'Arepa andina de trigo con queso ahumado', 350, 20],
          ['Arepa reina pepiada', null, 500, 12],
          ['Jugo de mora', 'Vaso de 500 ml', 200, 4],
          ['Pastelito de carne', null, 150, 1], // caso borde: último en stock
        ],
      },
      {
        name: 'Artesanía Andina',
        slug: 'artesania-andina',
        description: 'Artesanía tachirense hecha a mano',
        owner: { name: 'José Ramírez', email: 'artesania@feria.com' },
        products: [
          ['Llavero de madera', null, 300, 25],
          ['Ruana de lana', 'Talla única', 4500, 3],
          ['Taza pintada a mano', null, 800, 1], // caso borde: último en stock
          ['Pulsera tejida', null, 250, 0], // agotado
        ],
      },
    ];

    for (const s of stands) {
      const { rows: [stand] } = await db.query(
        'INSERT INTO stands (name, slug, description) VALUES ($1, $2, $3) RETURNING id',
        [s.name, s.slug, s.description],
      );
      await db.query(
        `INSERT INTO users (name, email, password_hash, role, stand_id)
         VALUES ($1, $2, $3, 'emprendedor', $4)`,
        [s.owner.name, s.owner.email, hash, stand.id],
      );
      for (const [name, description, price, stock] of s.products) {
        await db.query(
          `INSERT INTO products (stand_id, name, description, price_usd_cents, stock)
           VALUES ($1, $2, $3, $4, $5)`,
          [stand.id, name, description, price, stock],
        );
      }
    }
  });

  log(`Seed listo. Usuarios (contraseña: ${PASSWORD}):`);
  log('  organizador@feria.com  (organizador)');
  log('  arepas@feria.com       (emprendedor · Arepas La Gocha)');
  log('  artesania@feria.com    (emprendedor · Artesanía Andina)');
}

if (import.meta.main) {
  seedDatabase()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
