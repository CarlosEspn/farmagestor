import { z } from 'zod';

/** Nombre de usuario para iniciar sesión: minúsculas, números, punto, guion o guion bajo. */
export const usuarioSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9._-]{3,30}$/, 'Usa de 3 a 30 letras sin acentos, números, punto o guion');

export const passwordSchema = z
  .string()
  .min(8, 'La contraseña debe tener al menos 8 caracteres')
  .max(72, 'La contraseña es demasiado larga');

export const nombreSchema = z.string().trim().min(2, 'Escribe el nombre completo').max(120);

/** Texto opcional al crear: si llega vacío o no llega, se guarda como null. */
export const textoOpcional = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));

/** Texto opcional al editar: si no llega no se toca; si llega vacío se borra. */
export const textoEditable = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : v || null));

/** Revisa que una edición traiga al menos un cambio. */
export const conCambios = (dto: Record<string, unknown>) =>
  Object.values(dto).some((v) => v !== undefined);
