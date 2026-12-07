import type { Database } from '../db/db.module.js';
import { bitacora } from '../db/schema.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Qué tipo de cosa pasó. Se agrupan en la pantalla de Historial del gerente. */
export const TIPOS_EVENTO = [
  // Caja
  'VENTA',
  'VENTA_CANCELADA',
  'PRODUCTO_QUITADO',
  'VENTA_VACIADA',
  'TURNO_ABIERTO',
  'TURNO_CERRADO',
  'CONFIGURACION_CAMBIADA',
  // Inventario
  'PRODUCTO_NUEVO',
  'PRODUCTO_EDITADO',
  'PRODUCTO_DESACTIVADO',
  'PRODUCTO_ACTIVADO',
  'ENTRADA',
  'AJUSTE',
  'BAJA',
  'CADUCIDAD_ANOTADA',
  'LOTE_CORREGIDO',
  // Proveedores y pedidos
  'PROVEEDOR_NUEVO',
  'PROVEEDOR_EDITADO',
  'PEDIDO_NUEVO',
  'PEDIDO_EDITADO',
  'PEDIDO_CANCELADO',
  'PEDIDO_RECIBIDO',
  // Consultorio
  'PACIENTE_NUEVO',
  'PACIENTE_EDITADO',
  'CONSULTA',
  'CONSULTA_EDITADA',
  'RECETA',
  'CONSULTA_VISTA',
  // Equipo
  'USUARIO_NUEVO',
  'USUARIO_EDITADO',
  'SESION',
] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];

/** Grupos del filtro "Qué pasó" del Historial. */
export const GRUPOS_EVENTO: Record<string, readonly TipoEvento[]> = {
  ventas: ['VENTA'],
  cancelaciones: ['VENTA_CANCELADA', 'PRODUCTO_QUITADO', 'VENTA_VACIADA'],
  caja: ['TURNO_ABIERTO', 'TURNO_CERRADO'],
  inventario: [
    'PRODUCTO_NUEVO',
    'PRODUCTO_EDITADO',
    'PRODUCTO_DESACTIVADO',
    'PRODUCTO_ACTIVADO',
    'ENTRADA',
    'AJUSTE',
    'BAJA',
    'CADUCIDAD_ANOTADA',
    'LOTE_CORREGIDO',
    'PROVEEDOR_NUEVO',
    'PROVEEDOR_EDITADO',
    'PEDIDO_NUEVO',
    'PEDIDO_EDITADO',
    'PEDIDO_CANCELADO',
    'PEDIDO_RECIBIDO',
  ],
  consultorio: ['PACIENTE_NUEVO', 'PACIENTE_EDITADO', 'CONSULTA', 'CONSULTA_EDITADA', 'RECETA', 'CONSULTA_VISTA'],
  equipo: ['USUARIO_NUEVO', 'USUARIO_EDITADO', 'SESION', 'CONFIGURACION_CAMBIADA'],
};

export interface Evento {
  tipo: TipoEvento;
  descripcion: string;
  monto?: string | number | null;
  ventaId?: string | null;
  consultaId?: string | null;
  productoId?: string | null;
}

/**
 * Anota en el historial lo que hizo alguien. Se llama dentro de la misma transacción que el cambio,
 * así no puede quedar un cambio sin su renglón en el historial.
 */
export async function anotar(db: Database | Tx, quien: { id: string | null; farmaciaId: string }, e: Evento) {
  await db.insert(bitacora).values({
    farmaciaId: quien.farmaciaId,
    usuarioId: quien.id,
    tipo: e.tipo,
    descripcion: e.descripcion,
    monto: e.monto === undefined || e.monto === null ? null : Number(e.monto).toFixed(2),
    ventaId: e.ventaId ?? null,
    consultaId: e.consultaId ?? null,
    productoId: e.productoId ?? null,
  });
}

const formatoPesos = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' });
/** "$1,234.50" */
export const pesos = (valor: string | number) => formatoPesos.format(Number(valor));

/** "Paracetamol 500 mg Tabletas" */
export const nombreProducto = (p: { nombre: string; concentracion?: string | null; presentacion?: string | null }) =>
  [p.nombre, p.concentracion, p.presentacion].filter(Boolean).join(' ');

export const textoFormaPago = (f: string) =>
  f === 'EFECTIVO' ? 'en efectivo' : f === 'TARJETA' ? 'con tarjeta' : 'por transferencia';

export const piezasTexto = (n: number) => `${n} ${n === 1 ? 'pieza' : 'piezas'}`;
