import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../db/db.module.js';
import { farmacias } from '../db/schema.js';
import type { Tx } from '../inventario/lotes.js';

/** Al cobrar con tarjeta o transferencia: no se pregunta, se puede escribir o es obligatorio. */
export const PEDIR = ['NO', 'OPCIONAL', 'OBLIGATORIO'] as const;
export const MESES_CADUCIDAD = [1, 2, 3, 6] as const;

const formasPago = z
  .object({ efectivo: z.boolean(), tarjeta: z.boolean(), transferencia: z.boolean() })
  .refine((f) => f.efectivo || f.tarjeta || f.transferencia, 'Deja al menos una forma de pago');

/** Cada ajuste con lo que vale si la farmacia nunca lo ha cambiado. */
export const ajustesSchema = z.object({
  formasPago: formasPago.default({ efectivo: true, tarjeta: true, transferencia: true }),
  autorizacionTarjeta: z.enum(PEDIR).default('OPCIONAL'),
  referenciaTransferencia: z.enum(PEDIR).default('OPCIONAL'),
  /** En el corte, escribir el total del reporte de la terminal para compararlo con lo cobrado con tarjeta. */
  cuadrarTerminal: z.boolean().default(false),
  /** Con cuánto efectivo se sugiere abrir cada turno. */
  fondoSugerido: z.number().min(0).max(1_000_000).nullable().default(null),
  /** Texto al pie del ticket. */
  pieTicket: z.string().trim().max(200).nullable().default(null),
  /** Con cuántos meses de anticipación avisar lo que va a caducar. */
  mesesCaducidad: z
    .number()
    .refine((m) => (MESES_CADUCIDAD as readonly number[]).includes(m), 'Elige 1, 2, 3 o 6 meses')
    .default(3),
});
export type Ajustes = z.infer<typeof ajustesSchema>;

/** Lo que manda el gerente: solo lo que cambia. */
export const cambioAjustesSchema = z
  .object({
    formasPago: formasPago.optional(),
    autorizacionTarjeta: z.enum(PEDIR).optional(),
    referenciaTransferencia: z.enum(PEDIR).optional(),
    cuadrarTerminal: z.boolean().optional(),
    fondoSugerido: z.number('Escribe el fondo').min(0, 'No puede ser negativo').max(1_000_000).nullable().optional(),
    pieTicket: z
      .string()
      .trim()
      .max(200, 'El mensaje del ticket es muy largo (máximo 200 letras)')
      .nullable()
      .optional()
      .transform((v) => (v === '' ? null : v)),
    mesesCaducidad: z
      .number()
      .refine((m) => (MESES_CADUCIDAD as readonly number[]).includes(m), 'Elige 1, 2, 3 o 6 meses')
      .optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), 'No hay nada que cambiar');
export type CambioAjustesDto = z.infer<typeof cambioAjustesSchema>;

/**
 * Solo lo que la farmacia sí cambió y sigue siendo válido. Se guarda así para que lo que nunca
 * tocó siga el valor de siempre, aunque ese valor cambie después.
 */
export function soloGuardados(guardado: unknown): Partial<Ajustes> {
  const limpio: Record<string, unknown> = {};
  if (guardado && typeof guardado === 'object') {
    for (const [k, v] of Object.entries(guardado)) {
      if (!Object.hasOwn(ajustesSchema.shape, k) || v === undefined) continue;
      if (ajustesSchema.shape[k as keyof Ajustes].safeParse(v).success) limpio[k] = v;
    }
  }
  return limpio as Partial<Ajustes>;
}

/** Lo guardado completado con los valores de siempre (si algo guardado ya no es válido, toma el de siempre). */
export function completar(guardado: unknown): Ajustes {
  return ajustesSchema.parse(soloGuardados(guardado));
}

export async function ajustesDe(db: Database | Tx, farmaciaId: string): Promise<Ajustes> {
  const [f] = await db.select({ ajustes: farmacias.ajustes }).from(farmacias).where(eq(farmacias.id, farmaciaId));
  return completar(f?.ajustes);
}
