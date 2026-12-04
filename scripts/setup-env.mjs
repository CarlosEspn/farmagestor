// La primera vez crea apps/api/.env a partir de .env.example, con una clave de sesión al azar.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const ejemplo = fileURLToPath(new URL('../apps/api/.env.example', import.meta.url));
const destino = fileURLToPath(new URL('../apps/api/.env', import.meta.url));

if (!existsSync(destino)) {
  const contenido = readFileSync(ejemplo, 'utf8').replace(
    /^JWT_SECRET=.*$/m,
    `JWT_SECRET=${randomBytes(32).toString('hex')}`,
  );
  writeFileSync(destino, contenido);
  console.log('[setup] Se creó apps/api/.env con la configuración de desarrollo');
}
