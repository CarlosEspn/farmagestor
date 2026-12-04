import { z } from 'zod';
import { conCambios, textoEditable, textoOpcional } from '../common/schemas.js';

const entero = (mensaje: string) => z.number(mensaje).int('Debe ser un número entero');

const precioSchema = z
  .number('Escribe el precio')
  .positive('El precio debe ser mayor a 0')
  .max(1_000_000, 'El precio es demasiado alto');

const stockMinimoSchema = entero('Escribe el stock mínimo')
  .min(0, 'El mínimo no puede ser negativo')
  .max(100_000, 'El mínimo es demasiado alto');

/** El código de barras se guarda sin espacios. */
const codigoSchema = z
  .string()
  .max(60)
  .optional()
  .nullable()
  .transform((v) => (v === undefined ? undefined : v ? v.replace(/\s+/g, '') || null : null));

export const crearProductoSchema = z
  .object({
    nombre: z.string().trim().min(2, 'Escribe el nombre del producto').max(150),
    sustanciaActiva: textoOpcional(150),
    concentracion: textoOpcional(60),
    presentacion: textoOpcional(80),
    categoria: textoOpcional(80),
    codigoBarras: codigoSchema.transform((v) => v ?? null),
    precio: precioSchema,
    existencia: entero('Escribe la existencia').min(0, 'La existencia no puede ser negativa').max(1_000_000).default(0),
    stockMinimo: stockMinimoSchema.default(5),
    requiereReceta: z.boolean().default(false),
    esAntibiotico: z.boolean().default(false),
  })
  // Todo antibiótico requiere receta.
  .transform((p) => (p.esAntibiotico ? { ...p, requiereReceta: true } : p));
export type CrearProductoDto = z.infer<typeof crearProductoSchema>;

export const actualizarProductoSchema = z
  .object({
    nombre: z.string().trim().min(2, 'Escribe el nombre del producto').max(150).optional(),
    sustanciaActiva: textoEditable(150),
    concentracion: textoEditable(60),
    presentacion: textoEditable(80),
    categoria: textoEditable(80),
    codigoBarras: codigoSchema,
    precio: precioSchema.optional(),
    stockMinimo: stockMinimoSchema.optional(),
    requiereReceta: z.boolean().optional(),
    esAntibiotico: z.boolean().optional(),
    activo: z.boolean().optional(),
  })
  .refine(conCambios, 'No hay nada que cambiar')
  .transform((p) => (p.esAntibiotico ? { ...p, requiereReceta: true } : p));
export type ActualizarProductoDto = z.infer<typeof actualizarProductoSchema>;

export const entradaSchema = z.object({
  cantidad: entero('Escribe cuántas piezas llegaron').min(1, 'Debe ser al menos 1').max(100_000),
  motivo: textoOpcional(200),
});
export type EntradaDto = z.infer<typeof entradaSchema>;

export const ajusteInventarioSchema = z.object({
  existencia: entero('Escribe cuántas piezas hay').min(0, 'No puede ser negativa').max(1_000_000),
  motivo: z.string().trim().min(3, 'Escribe el motivo del ajuste').max(200),
});
export type AjusteInventarioDto = z.infer<typeof ajusteInventarioSchema>;

export const FILTROS = ['activos', 'reabastecer', 'inactivos'] as const;
export type Filtro = (typeof FILTROS)[number];
