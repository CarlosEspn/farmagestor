import { z } from 'zod';
import {
  conCambios,
  nombreSchema,
  passwordSchema,
  textoEditable,
  textoOpcional,
  usuarioSchema,
} from '../common/schemas.js';
import { mesesSchema, montoSchema } from '../suscripcion/suscripcion.schemas.js';

export const crearFarmaciaSchema = z.object({
  nombre: z.string().trim().min(2, 'Escribe el nombre de la farmacia').max(120),
  direccion: textoOpcional(),
  telefono: textoOpcional(30),
  gerente: z.object({
    nombre: nombreSchema,
    usuario: usuarioSchema,
    password: passwordSchema,
  }),
  /** Pago inicial. meses null = sin vencimiento (por ejemplo, tu propia farmacia). */
  suscripcion: z.object({ meses: mesesSchema.nullable(), monto: montoSchema }),
});
export type CrearFarmaciaDto = z.infer<typeof crearFarmaciaSchema>;

export const actualizarFarmaciaSchema = z
  .object({
    nombre: z.string().trim().min(2, 'Escribe el nombre de la farmacia').max(120).optional(),
    direccion: textoEditable(),
    telefono: textoEditable(30),
    activa: z.boolean().optional(),
  })
  .refine(conCambios, 'No hay nada que cambiar');
export type ActualizarFarmaciaDto = z.infer<typeof actualizarFarmaciaSchema>;

export const logoSchema = z.object({
  imagen: z.string().max(600_000, 'El logo es demasiado grande'),
});
export type LogoDto = z.infer<typeof logoSchema>;
