export const SESSION_COOKIE = 'fg_session';
export const SESSION_HOURS = 12;

export function jwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('Falta JWT_SECRET en el archivo .env');
  }
  if (process.env.NODE_ENV === 'production' && (secret.startsWith('cambia-') || secret.length < 32)) {
    throw new Error('En producción JWT_SECRET debe ser una clave propia de al menos 32 caracteres');
  }
  return secret;
}

export const isProduction = () => process.env.NODE_ENV === 'production';
