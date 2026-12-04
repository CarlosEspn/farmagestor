// Crea los usuarios iniciales si todavía no existen. Se puede correr varias veces.
// - SEED_ADMIN_PASSWORD: crea al administrador (usuario "admin").
// - SEED_GERENTE_PASSWORD: además crea una farmacia de prueba con su gerente (solo para tu compu).
// En Vercel solo se pone la del admin, y debe ser larga.
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import pg from 'pg';

const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const gerentePassword = process.env.SEED_GERENTE_PASSWORD;
const enInternet = Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

if (!adminPassword && !gerentePassword) {
  console.log('[db] Sin SEED_ADMIN_PASSWORD ni SEED_GERENTE_PASSWORD; no se crean usuarios');
  process.exit(0);
}
if (enInternet && adminPassword && adminPassword.length < 12) {
  console.error('[db] En internet la contraseña del admin (SEED_ADMIN_PASSWORD) debe tener al menos 12 caracteres');
  process.exit(1);
}

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();

try {
  if (adminPassword) {
    const admin = await client.query('SELECT 1 FROM usuarios WHERE usuario = $1', ['admin']);
    if (admin.rowCount === 0) {
      await client.query(
        `INSERT INTO usuarios (nombre, usuario, password_hash, rol) VALUES ($1, $2, $3, 'ADMIN')`,
        ['Administrador', 'admin', await bcrypt.hash(adminPassword, 10)],
      );
      console.log('[db] Usuario admin creado');
    }
  }

  if (gerentePassword) {
    const gerente = await client.query('SELECT 1 FROM usuarios WHERE usuario = $1', ['gerente']);
    if (gerente.rowCount === 0) {
      const { rows } = await client.query(
        `INSERT INTO farmacias (nombre, direccion, telefono) VALUES ($1, $2, $3) RETURNING id`,
        ['Farmacia de prueba', 'Colima, Col.', null],
      );
      await client.query(
        `INSERT INTO usuarios (farmacia_id, nombre, usuario, password_hash, rol) VALUES ($1, $2, $3, $4, 'GERENTE')`,
        [rows[0].id, 'Gerente de prueba', 'gerente', await bcrypt.hash(gerentePassword, 10)],
      );
      console.log('[db] Farmacia de prueba y su gerente creados');
    }
  }
} finally {
  await client.end();
}
