import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './configure-app.js';
import { jwtSecret } from './config.js';

async function bootstrap() {
  jwtSecret(); // Falla al arrancar si falta la clave, en lugar de fallar al iniciar sesión.
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  console.log(`[api] Servidor listo en http://localhost:${port}/api`);
}

await bootstrap();
