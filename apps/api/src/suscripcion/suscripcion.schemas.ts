import { z } from 'zod';
import { textoOpcional } from '../common/schemas.js';
import { PERIODOS_MESES } from './fechas.js';

export const mesesSchema = z
  .number()
  .refine((n) => (PERIODOS_MESES as readonly number[]).includes(n), 'Elige 1, 3, 6 o 12 meses');

export const montoSchema = z
  .number('El monto debe ser un número')
  .nonnegative('El monto no puede ser negativo')
  .max(1_000_000, 'El monto es demasiado grande')
  .optional()
  .nullable();

export const pagoSchema = z.object({
  /** null = ilimitada: nunca se vence (venta de por vida, amigos, tu propia farmacia). */
  meses: mesesSchema.nullable(),
  monto: montoSchema,
  nota: textoOpcional(300),
});
export type PagoDto = z.infer<typeof pagoSchema>;

export const ajusteSchema = z.object({
  /** null = sin vencimiento (la farmacia nunca se suspende sola). */
  venceEl: z.iso.date('Escribe una fecha válida').nullable(),
  nota: textoOpcional(300),
});
export type AjusteDto = z.infer<typeof ajusteSchema>;

export const cancelarPagoSchema = z.object({
  motivo: z.string().trim().min(3, 'Escribe el motivo, por ejemplo: devolución al cliente').max(300),
});
export type CancelarPagoDto = z.infer<typeof cancelarPagoSchema>;
