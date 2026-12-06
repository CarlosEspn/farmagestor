import { z } from 'zod';
import { conCambios, textoEditable, textoOpcional } from '../common/schemas.js';

const entero = (mensaje: string) => z.number(mensaje).int('Debe ser un número entero');

const precioSchema = z
  .number('Escribe el precio')
  .positive('El precio debe ser mayor a 0')
  .max(1_000_000, 'El precio es demasiado alto');

/** Lo que le cuesta a la farmacia cada pieza (puede ser 0 si fue regalo o muestra). */
export const costoSchema = z
  .number('Escribe el costo')
  .min(0, 'El costo no puede ser negativo')
  .max(1_000_000, 'El costo es demasiado alto');

const stockMinimoSchema = entero('Escribe el stock mínimo')
  .min(0, 'El mínimo no puede ser negativo')
  .max(100_000, 'El mínimo es demasiado alto');

/** Mes de caducidad como viene impreso en la caja: "2027-03". */
export const mesSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Elige el mes y el año de caducidad');

export const loteSchema = textoOpcional(40);

// Ubicación en la farmacia (todo opcional). El nivel 1 es la repisa de arriba.
const estanteSchema = z.string().trim().max(20, 'El estante es muy largo (máximo 20 letras)');
const nivelSchema = entero('El nivel debe ser un número').min(1, 'El nivel empieza en 1').max(50, 'El nivel es demasiado alto');
const espacioSchema = entero('El espacio debe ser un número').min(1, 'El espacio empieza en 1').max(500, 'El espacio es demasiado alto');
const ubicacionAlCrear = {
  estante: estanteSchema.optional().nullable().transform((v) => v || null),
  nivel: nivelSchema.optional().nullable().transform((v) => v ?? null),
  espacio: espacioSchema.optional().nullable().transform((v) => v ?? null),
};
/** Al editar: si no llega no se toca; null la borra. */
const ubicacionAlEditar = {
  estante: estanteSchema.optional().nullable().transform((v) => (v === undefined ? undefined : v || null)),
  nivel: nivelSchema.optional().nullable(),
  espacio: espacioSchema.optional().nullable(),
};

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
    costo: costoSchema.optional().nullable().transform((v) => v ?? null),
    existencia: entero('Escribe la existencia').min(0, 'La existencia no puede ser negativa').max(1_000_000).default(0),
    stockMinimo: stockMinimoSchema.default(5),
    requiereReceta: z.boolean().default(false),
    esAntibiotico: z.boolean().default(false),
    ...ubicacionAlCrear,
    // Caducidad de la existencia inicial (opcional).
    caducidad: mesSchema.optional().nullable(),
    lote: loteSchema,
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
    // Para corregirlo a mano; normalmente se calcula solo con las entradas de mercancía.
    costo: costoSchema.optional(),
    stockMinimo: stockMinimoSchema.optional(),
    requiereReceta: z.boolean().optional(),
    esAntibiotico: z.boolean().optional(),
    activo: z.boolean().optional(),
    ...ubicacionAlEditar,
  })
  .refine(conCambios, 'No hay nada que cambiar')
  .transform((p) => (p.esAntibiotico ? { ...p, requiereReceta: true } : p));
export type ActualizarProductoDto = z.infer<typeof actualizarProductoSchema>;

export const entradaSchema = z
  .object({
    cantidad: entero('Escribe cuántas piezas llegaron').min(1, 'Debe ser al menos 1').max(100_000),
    /** Lo que se pagó por cada pieza de esta compra; con eso se saca el costo promedio. */
    costo: costoSchema.optional().nullable().transform((v) => v ?? null),
    /** A quién se le compró (uno de los proveedores guardados). */
    proveedorId: z.uuid('Proveedor no válido').optional().nullable().transform((v) => v ?? null),
    motivo: textoOpcional(200),
    caducidad: mesSchema.optional().nullable(),
    /** Para lo que no caduca (algodón, gasas…). */
    sinCaducidad: z.boolean().default(false),
    lote: loteSchema,
    // Dónde se acomodó; si cambió se actualiza el producto.
    ...ubicacionAlEditar,
  })
  .refine((e) => e.sinCaducidad || !!e.caducidad, {
    message: 'Elige el mes y el año de caducidad, o marca que no caduca',
    path: ['caducidad'],
  });
export type EntradaDto = z.infer<typeof entradaSchema>;

export const ajusteInventarioSchema = z.object({
  existencia: entero('Escribe cuántas piezas hay').min(0, 'No puede ser negativa').max(1_000_000),
  motivo: z.string().trim().min(3, 'Escribe el motivo del ajuste').max(200),
});
export type AjusteInventarioDto = z.infer<typeof ajusteInventarioSchema>;

export const FILTROS = ['activos', 'reabastecer', 'inactivos', 'sincosto'] as const;
export type Filtro = (typeof FILTROS)[number];

/** Anotar la caducidad de piezas que ya estaban en el inventario (no cambia la existencia). */
export const anotarLoteSchema = z.object({
  cantidad: entero('Escribe cuántas piezas').min(1, 'Debe ser al menos 1').max(1_000_000),
  caducidad: mesSchema,
  lote: loteSchema,
});
export type AnotarLoteDto = z.infer<typeof anotarLoteSchema>;

/** Corregir un lote mal capturado. */
export const corregirLoteSchema = z
  .object({
    caducidad: mesSchema.optional(),
    lote: textoEditable(40),
    existencia: entero('Escribe cuántas piezas quedan').min(0, 'No puede ser negativa').max(1_000_000).optional(),
  })
  .refine(conCambios, 'No hay nada que cambiar');
export type CorregirLoteDto = z.infer<typeof corregirLoteSchema>;

/** Sacar piezas de un lote del inventario (caducaron o se dañaron). */
export const bajaLoteSchema = z.object({
  cantidad: entero('Escribe cuántas piezas').min(1, 'Debe ser al menos 1').max(1_000_000),
  motivo: z.string().trim().min(3, 'Escribe el motivo').max(200),
});
export type BajaLoteDto = z.infer<typeof bajaLoteSchema>;
