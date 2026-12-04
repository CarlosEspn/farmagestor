import { z } from 'zod';
import { conCambios, nombreSchema, textoEditable, textoOpcional } from '../common/schemas.js';
import { SEXOS } from '../db/schema.js';
import { hoy } from '../suscripcion/fechas.js';

/** Al crear: si no llega o llega vacío, queda en null. */
const alCrear = <T extends z.ZodType>(s: T) =>
  s
    .optional()
    .nullable()
    .transform((v) => (v === undefined || v === null ? null : v) as z.output<T> | null);

/** Al editar: si no llega no se toca; si llega null se borra. */
const alEditar = <T extends z.ZodType>(s: T) => s.optional().nullable();

const fechaNacimiento = z.iso
  .date('Escribe una fecha de nacimiento válida')
  .refine((f) => f >= '1900-01-01' && f <= hoy(), 'Revisa la fecha de nacimiento');

const sexo = z.enum(SEXOS, 'Elige femenino o masculino');

// ---------- Pacientes ----------

export const crearPacienteSchema = z.object({
  nombre: nombreSchema,
  sexo: alCrear(sexo),
  fechaNacimiento: alCrear(fechaNacimiento),
  telefono: textoOpcional(30),
  domicilio: textoOpcional(200),
  alergias: textoOpcional(300),
  notas: textoOpcional(500),
});
export type CrearPacienteDto = z.infer<typeof crearPacienteSchema>;

export const actualizarPacienteSchema = z
  .object({
    nombre: nombreSchema.optional(),
    sexo: alEditar(sexo),
    fechaNacimiento: alEditar(fechaNacimiento),
    telefono: textoEditable(30),
    domicilio: textoEditable(200),
    alergias: textoEditable(300),
    notas: textoEditable(500),
  })
  .refine(conCambios, 'No hay cambios que guardar');
export type ActualizarPacienteDto = z.infer<typeof actualizarPacienteSchema>;

// ---------- Receta ----------

export const itemRecetaSchema = z.object({
  productoId: z
    .uuid('Medicamento no válido')
    .optional()
    .nullable()
    .transform((v) => v ?? null),
  medicamento: z.string().trim().min(2, 'Escribe el nombre del medicamento').max(200),
  dosis: textoOpcional(100),
  frecuencia: textoOpcional(100),
  duracion: textoOpcional(100),
  via: textoOpcional(50),
  cantidad: z
    .number('Escribe cuántas cajas o piezas')
    .int('La cantidad debe ser entera')
    .min(1, 'La cantidad mínima es 1')
    .max(100, 'La cantidad es demasiado alta')
    .default(1),
  indicaciones: textoOpcional(300),
});

export const recetaSchema = z.object({
  indicaciones: textoOpcional(1000),
  items: z.array(itemRecetaSchema).min(1, 'Agrega al menos un medicamento').max(20, 'Son demasiados medicamentos'),
});
export type RecetaDto = z.infer<typeof recetaSchema>;

// ---------- Consulta ----------

// Las mismas reglas están en la pantalla (apps/web/src/lib/consultorio.ts) para avisar antes de guardar.
const numero = (nombre: string, min: number, max: number, unidad: string) => {
  const mensaje = `${nombre} debe estar entre ${min} y ${max} ${unidad}`;
  return z.number(mensaje).min(min, mensaje).max(max, mensaje);
};
const entero = (nombre: string, min: number, max: number, unidad: string) =>
  numero(nombre, min, max, unidad).int(`${nombre} va sin decimales`);
const presion = z
  .string()
  .trim()
  .regex(/^\d{2,3}\/\d{2,3}$/, 'Escribe la presión con sus dos cifras, como 120/80')
  .refine((p) => {
    const [alta, baja] = p.split('/').map(Number);
    return alta >= 50 && alta <= 260 && baja >= 20 && baja <= 160 && alta > baja;
  }, 'Revisa la presión: la primera cifra va más alta, como 120/80');

const signos = {
  pesoKg: numero('El peso', 0.5, 400, 'kg'),
  tallaCm: entero('La talla', 20, 250, 'cm'),
  temperaturaC: numero('La temperatura', 30, 45, '°C'),
  presionArterial: presion,
  frecuenciaCardiaca: entero('La frecuencia cardiaca', 20, 250, 'lpm'),
  frecuenciaRespiratoria: entero('La frecuencia respiratoria', 5, 80, 'rpm'),
  saturacionOxigeno: entero('La oxigenación', 50, 100, '%'),
};

export const crearConsultaSchema = z.object({
  pacienteId: z.uuid('Elige un paciente'),
  motivo: z.string().trim().min(3, 'Escribe el motivo de la consulta').max(500),
  pesoKg: alCrear(signos.pesoKg),
  tallaCm: alCrear(signos.tallaCm),
  temperaturaC: alCrear(signos.temperaturaC),
  presionArterial: alCrear(signos.presionArterial),
  frecuenciaCardiaca: alCrear(signos.frecuenciaCardiaca),
  frecuenciaRespiratoria: alCrear(signos.frecuenciaRespiratoria),
  saturacionOxigeno: alCrear(signos.saturacionOxigeno),
  exploracion: textoOpcional(2000),
  diagnostico: textoOpcional(1000),
  notas: textoOpcional(2000),
  receta: recetaSchema.optional().nullable(),
});
export type CrearConsultaDto = z.infer<typeof crearConsultaSchema>;

export const actualizarConsultaSchema = z
  .object({
    motivo: z.string().trim().min(3, 'Escribe el motivo de la consulta').max(500).optional(),
    pesoKg: alEditar(signos.pesoKg),
    tallaCm: alEditar(signos.tallaCm),
    temperaturaC: alEditar(signos.temperaturaC),
    presionArterial: alEditar(signos.presionArterial),
    frecuenciaCardiaca: alEditar(signos.frecuenciaCardiaca),
    frecuenciaRespiratoria: alEditar(signos.frecuenciaRespiratoria),
    saturacionOxigeno: alEditar(signos.saturacionOxigeno),
    exploracion: textoEditable(2000),
    diagnostico: textoEditable(1000),
    notas: textoEditable(2000),
  })
  .refine(conCambios, 'No hay cambios que guardar');
export type ActualizarConsultaDto = z.infer<typeof actualizarConsultaSchema>;
