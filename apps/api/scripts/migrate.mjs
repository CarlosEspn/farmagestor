// Aplica a la base las migraciones pendientes de la carpeta ./drizzle
import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

if (!process.env.DATABASE_URL) {
  console.error(
    '[db] Falta DATABASE_URL. En Vercel: abre el proyecto del API > Storage, conecta una base Neon y vuelve a desplegar.',
  );
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await migrate(drizzle(pool), {
    migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)),
  });
  console.log('[db] Migraciones aplicadas');
} finally {
  await pool.end();
}
