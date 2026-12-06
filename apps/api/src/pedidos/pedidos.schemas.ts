import { z } from 'zod';
import { conCambios, textoEditable, textoOpcional } from '../common/schemas.js';
import { costoSchema, loteSchema, mesSchema } from '../inventario/inventario.schemas.js';

const entero = (mensaje: string) => z.number(mensaje).int('Debe ser un número entero');

// ---------- Proveedores ----------

const nombreProveedor = z.string().trim().min(2, 'Escribe el nombre del proveedor').max(120);

/** Para WhatsApp: al menos 10 dígitos (se aceptan espacios, guiones y +52). */
const telefono = (v: string | null | undefined) => !v || v.replace(/\D/g, '').length >= 10;
const MENSAJE_TELEFONO = 'Escribe el teléfono completo, a 10 dígitos';

/** RFC de persona moral (12) o física (13). */
const rfc = (v: string | null | undefined) => !v || /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/.test(v);
const MENSAJE_RFC = 'El RFC no es válido: son 12 o 13 letras y números, sin espacios';
const mayusculas = (v: string | null | undefined) => (v ? v.toUpperCase().replace(/\s+/g, '') : v);

/** Días en que pasa el agente o entrega: 1 = lunes … 7 = domingo. */
const diasSchema = z
  .array(z.number().int().min(1).max(7))
  .max(7)
  .transform((d) => [...new Set(d)].sort((a, b) => a - b));

export const crearProveedorSchema = z.object({
  nombre: nombreProveedor,
  telefono: textoOpcional(30).refine(telefono, MENSAJE_TELEFONO),
  agente: textoOpcional(120),
  diasVisita: diasSchema.default([]),
  rfc: textoOpcional(20).transform(mayusculas).refine(rfc, MENSAJE_RFC),
  direccion: textoOpcional(250),
});
export type CrearProveedorDto = z.infer<typeof crearProveedorSchema>;

export const actualizarProveedorSchema = z
  .object({
    nombre: nombreProveedor.optional(),
    telefono: textoEditable(30).refine(telefono, MENSAJE_TELEFONO),
    agente: textoEditable(120),
    diasVisita: diasSchema.optional(),
    rfc: textoEditable(20).transform(mayusculas).refine(rfc, MENSAJE_RFC),
    direccion: textoEditable(250),
    activo: z.boolean().optional(),
  })
  .refine(conCambios, 'No hay nada que cambiar');
export type ActualizarProveedorDto = z.infer<typeof actualizarProveedorSchema>;

// ---------- Pedidos ----------

const itemsPedido = z
  .array(
    z.object({
      productoId: z.uuid('Producto no válido'),
      cantidad: entero('Escribe cuántas piezas pedir').min(1, 'Pide al menos 1 pieza').max(100_000),
    }),
  )
  .min(1, 'Agrega al menos un producto')
  .max(500, 'Son demasiados productos para un pedido')
  .refine((items) => new Set(items.map((i) => i.productoId)).size === items.length, 'Un producto viene dos veces en el pedido');

export const crearPedidoSchema = z.object({
  proveedorId: z.uuid('Elige el proveedor'),
  nota: textoOpcional(300),
  items: itemsPedido,
});
export type CrearPedidoDto = z.infer<typeof crearPedidoSchema>;

/** Mientras no llegue, se puede cambiar el proveedor, la nota o lo que lleva. */
export const actualizarPedidoSchema = z
  .object({
    proveedorId: z.uuid('Elige el proveedor').optional(),
    nota: textoEditable(300),
    items: itemsPedido.optional(),
  })
  .refine(conCambios, 'No hay nada que cambiar');
export type ActualizarPedidoDto = z.infer<typeof actualizarPedidoSchema>;

/** Lo que llegó de cada producto del pedido (0 si no llegó), a cuánto y cuándo caduca. */
export const recibirPedidoSchema = z
  .object({
    items: z
      .array(
        z
          .object({
            productoId: z.uuid('Producto no válido'),
            cantidad: entero('Escribe cuántas piezas llegaron').min(0, 'No puede ser negativo').max(100_000),
            costo: costoSchema.optional().nullable().transform((v) => v ?? null),
            caducidad: mesSchema.optional().nullable(),
            sinCaducidad: z.boolean().default(false),
            lote: loteSchema,
          })
          .refine((i) => i.cantidad === 0 || i.sinCaducidad || !!i.caducidad, {
            message: 'Elige la caducidad de cada producto que llegó, o marca que no caduca',
            path: ['caducidad'],
          }),
      )
      .min(1, 'El pedido no trae productos')
      .refine((items) => new Set(items.map((i) => i.productoId)).size === items.length, 'Un producto viene dos veces'),
  })
  .refine((r) => r.items.some((i) => i.cantidad > 0), 'No llegó nada. Si el pedido ya no va a llegar, cancélalo');
export type RecibirPedidoDto = z.infer<typeof recibirPedidoSchema>;

export const ESTADOS_PEDIDO = ['PENDIENTE', 'RECIBIDO', 'CANCELADO'] as const;
