import { z } from 'zod';
import { textoOpcional } from '../common/schemas.js';

const dinero = (mensaje: string) =>
  z.number(mensaje).min(0, 'No puede ser negativo').max(10_000_000, 'La cantidad es demasiado alta');

export const abrirTurnoSchema = z.object({
  fondoInicial: dinero('Escribe con cuánto efectivo empiezas'),
});
export type AbrirTurnoDto = z.infer<typeof abrirTurnoSchema>;

export const cerrarTurnoSchema = z.object({
  efectivoContado: dinero('Escribe cuánto efectivo contaste'),
  /** El total que dice el reporte de la terminal bancaria (para cuadrar lo cobrado con tarjeta). */
  tarjetaTerminal: dinero('Escribe el total de la terminal')
    .optional()
    .nullable()
    .transform((v) => v ?? null),
  nota: textoOpcional(300),
});
export type CerrarTurnoDto = z.infer<typeof cerrarTurnoSchema>;

export const FORMAS_PAGO = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA'] as const;

export const ventaSchema = z.object({
  items: z
    .array(
      z.object({
        productoId: z.uuid('Producto no válido'),
        cantidad: z.number().int('La cantidad debe ser entera').min(1, 'La cantidad mínima es 1').max(10_000),
      }),
    )
    .min(1, 'Agrega al menos un producto')
    .max(200, 'Son demasiados productos en una venta'),
  formaPago: z.enum(FORMAS_PAGO, 'Elige la forma de pago'),
  efectivoRecibido: dinero('Escribe con cuánto pagan').optional().nullable(),
  /** Número de autorización del voucher (tarjeta) o referencia / clave de rastreo (transferencia). */
  referencia: textoOpcional(40),
  /** Si se está surtiendo una receta del consultorio. */
  recetaId: z
    .uuid('Receta no válida')
    .optional()
    .nullable()
    .transform((v) => v ?? null),
  /** Obligatoria si la venta lleva antibióticos (si viene recetaId se toma de ahí). */
  receta: z
    .object({
      medicoNombre: z.string().trim().min(3, 'Escribe el nombre del médico').max(150),
      medicoCedula: z.string().trim().min(4, 'Escribe la cédula del médico').max(30),
      fechaReceta: z.iso.date('Escribe la fecha de la receta'),
      /** true: la farmacia se queda con la receta. false: se sella y se regresa (entonces hace falta el domicilio). */
      retenida: z.boolean().default(true),
      medicoDomicilio: textoOpcional(200),
      /** Si es un doctor de la farmacia: su nombre, cédula y domicilio se toman de su cuenta. */
      medicoId: z
        .uuid('Médico no válido')
        .optional()
        .nullable()
        .transform((v) => v ?? null),
    })
    .optional()
    .nullable(),
});
export type VentaDto = z.infer<typeof ventaSchema>;

export const cancelarVentaSchema = z.object({
  motivo: z.string().trim().min(3, 'Escribe el motivo de la cancelación').max(300),
});
export type CancelarVentaDto = z.infer<typeof cancelarVentaSchema>;

/** Lo que el cajero quitó de una venta antes de cobrarla, para el historial del gerente. */
export const quitadosSchema = z.object({
  motivo: z.enum(['QUITADO', 'VACIADA']),
  items: z
    .array(
      z.object({
        productoId: z.uuid('Producto no válido'),
        cantidad: z.number().int().min(1).max(10_000),
      }),
    )
    .min(1)
    .max(200),
});
export type QuitadosDto = z.infer<typeof quitadosSchema>;
