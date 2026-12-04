// Levanta una base de datos PostgreSQL local para desarrollo, sin instalar nada.
// Los datos se guardan fuera del proyecto (en tu carpeta de usuario) para que
// OneDrive no intente sincronizarlos.
import EmbeddedPostgres from 'embedded-postgres';
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import net from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';

const dataDir = process.env.FG_DB_DIR ?? join(homedir(), '.farmagestor', 'pgdata');
const port = Number(process.env.FG_DB_PORT ?? 5433);

const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port,
  persistent: true,
  autoRehydrateSymlinks: true,
  onLog: () => {},
});

function portIsOpen() {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' });
    socket.once('connect', () => {
      socket.end();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
}

let startedHere = false;

if (await portIsOpen()) {
  console.log(`[db] Ya hay una base corriendo en el puerto ${port}; se usa esa.`);
} else {
  if (!existsSync(join(dataDir, 'PG_VERSION'))) {
    console.log(`[db] Creando la base local en ${dataDir}`);
    await pg.initialise();
  }
  await pg.start();
  startedHere = true;
  try {
    await pg.createDatabase('farmagestor');
  } catch (error) {
    if (!String(error?.message ?? error).includes('already exists')) throw error;
  }
}

execSync('npm run db:migrate -w api', { stdio: 'inherit' });
execSync('npm run db:seed -w api', { stdio: 'inherit' });
console.log(`[db] Base de datos lista en el puerto ${port}`);

async function stop() {
  if (startedHere) await pg.stop();
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

// Mantener el proceso vivo mientras corre el modo desarrollo.
setInterval(() => {}, 1 << 30);
