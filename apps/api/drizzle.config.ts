import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

// Solo se usa al cambiar las tablas: `npm run db:generate -w api` crea el SQL nuevo en ./drizzle
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5433/farmagestor',
  },
});
