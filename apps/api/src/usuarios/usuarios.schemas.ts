import { z } from 'zod';
import {
  conCambios,
  nombreSchema,
  passwordSchema,
  textoEditable,
  textoOpcional,
  usuarioSchema,
} from '../common/schemas.js';
import { ROLES_FARMACIA } from '../db/schema.js';

const rolSchema = z.enum(ROLES_FARMACIA, 'El rol debe ser gerente, cajero o doctor');

export const crearUsuarioSchema = z
  .object({
    nombre: nombreSchema,
    usuario: usuarioSchema,
    password: passwordSchema,
    rol: rolSchema,
    cedula: textoOpcional(30),
    institucionCedula: textoOpcional(),
    especialidad: textoOpcional(),
    domicilioConsultorio: textoOpcional(),
    telefonoConsultorio: textoOpcional(30),
  })
  .refine((u) => u.rol !== 'DOCTOR' || u.cedula, {
    message: 'La cédula profesional es obligatoria para un doctor',
    path: ['cedula'],
  });
export type CrearUsuarioDto = z.infer<typeof crearUsuarioSchema>;

export const actualizarUsuarioSchema = z
  .object({
    nombre: nombreSchema.optional(),
    usuario: usuarioSchema.optional(),
    rol: rolSchema.optional(),
    activo: z.boolean().optional(),
    cedula: textoEditable(30),
    institucionCedula: textoEditable(),
    especialidad: textoEditable(),
    domicilioConsultorio: textoEditable(),
    telefonoConsultorio: textoEditable(30),
  })
  .refine(conCambios, 'No hay nada que cambiar');
export type ActualizarUsuarioDto = z.infer<typeof actualizarUsuarioSchema>;

export const cambiarPasswordSchema = z.object({ password: passwordSchema });
export type CambiarPasswordDto = z.infer<typeof cambiarPasswordSchema>;
