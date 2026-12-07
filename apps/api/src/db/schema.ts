import {
  boolean,
  check,
  customType,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

export const ROLES = ['ADMIN', 'GERENTE', 'CAJERO', 'DOCTOR'] as const;
export type Rol = (typeof ROLES)[number];

/** Roles que trabajan dentro de una farmacia (todos menos el admin de la plataforma). */
export const ROLES_FARMACIA = ['GERENTE', 'CAJERO', 'DOCTOR'] as const;
export type RolFarmacia = (typeof ROLES_FARMACIA)[number];

export const rolEnum = pgEnum('rol', ROLES);

/** Bytes de un archivo guardados en la base (se usa para el logo). */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const farmacias = pgTable('farmacias', {
  id: uuid('id').primaryKey().defaultRandom(),
  nombre: text('nombre').notNull(),
  direccion: text('direccion'),
  telefono: text('telefono'),
  activa: boolean('activa').notNull().default(true),
  // El logo va en la base y no en el disco, para poder mudar la app sin perderlo.
  logo: bytea('logo'),
  logoTipo: text('logo_tipo'),
  logoActualizadoEn: timestamp('logo_actualizado_en', { withTimezone: true }),
  // Primer día en que la farmacia ya no puede entrar si no renueva. null = nunca se suspende sola.
  venceEl: date('vence_el', { mode: 'string' }),
  // Último número de venta usado; cada farmacia lleva su propio folio.
  ultimoFolio: integer('ultimo_folio').notNull().default(0),
  // Último folio de receta usado, también por farmacia.
  ultimoFolioReceta: integer('ultimo_folio_receta').notNull().default(0),
  // Último número del libro de antibióticos (se anota en la receta que se queda).
  ultimoRegistroAntibiotico: integer('ultimo_registro_antibiotico').notNull().default(0),
  // Último folio de pedido a proveedores.
  ultimoPedido: integer('ultimo_pedido').notNull().default(0),
  // Cómo trabaja la farmacia (formas de pago, corte, ticket, avisos). Lo que falte toma su valor de siempre.
  ajustes: jsonb('ajustes').notNull().default({}),
  creadaEn: timestamp('creada_en', { withTimezone: true }).notNull().defaultNow(),
});

export const usuarios = pgTable(
  'usuarios',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // El admin de la plataforma es el único usuario sin farmacia.
    farmaciaId: uuid('farmacia_id').references(() => farmacias.id),
    nombre: text('nombre').notNull(),
    usuario: text('usuario').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    rol: rolEnum('rol').notNull(),
    activo: boolean('activo').notNull().default(true),
    // Datos que se imprimen en la receta (solo doctores).
    cedula: text('cedula'),
    institucionCedula: text('institucion_cedula'),
    especialidad: text('especialidad'),
    domicilioConsultorio: text('domicilio_consultorio'),
    telefonoConsultorio: text('telefono_consultorio'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('usuarios_farmacia_idx').on(t.farmaciaId)],
);

/** PAGO: se registró que pagaron. AJUSTE: el admin cambió la fecha a mano. */
export const tipoPagoEnum = pgEnum('tipo_pago', ['PAGO', 'AJUSTE']);

/** Historial de pagos y cambios de vencimiento de cada farmacia. */
export const pagos = pgTable(
  'pagos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    tipo: tipoPagoEnum('tipo').notNull(),
    meses: integer('meses'),
    venceAntes: date('vence_antes', { mode: 'string' }),
    venceDespues: date('vence_despues', { mode: 'string' }),
    monto: numeric('monto', { precision: 10, scale: 2 }),
    nota: text('nota'),
    registradoPor: uuid('registrado_por').references(() => usuarios.id),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    // Un pago no se borra: si hubo devolución se marca como cancelado y deja de contar.
    canceladoEn: timestamp('cancelado_en', { withTimezone: true }),
    canceladoPor: uuid('cancelado_por').references(() => usuarios.id),
    motivoCancelacion: text('motivo_cancelacion'),
  },
  (t) => [index('pagos_farmacia_idx').on(t.farmaciaId)],
);

// ---------------- Inventario ----------------

export const productos = pgTable(
  'productos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    nombre: text('nombre').notNull(), // nombre comercial
    sustanciaActiva: text('sustancia_activa'),
    concentracion: text('concentracion'), // 500 mg
    presentacion: text('presentacion'), // tabletas, suspensión…
    categoria: text('categoria'),
    codigoBarras: text('codigo_barras'),
    precio: numeric('precio', { precision: 10, scale: 2 }).notNull(),
    // Lo que le cuesta a la farmacia cada pieza: el promedio de lo que se ha pagado. Solo lo ve el gerente.
    costo: numeric('costo', { precision: 10, scale: 2 }),
    existencia: integer('existencia').notNull().default(0),
    stockMinimo: integer('stock_minimo').notNull().default(5),
    requiereReceta: boolean('requiere_receta').notNull().default(false),
    esAntibiotico: boolean('es_antibiotico').notNull().default(false),
    activo: boolean('activo').notNull().default(true),
    // Dónde está en la farmacia (opcional): estante (número o nombre corto), nivel (1 = repisa de arriba) y espacio.
    estante: text('estante'),
    nivel: integer('nivel'),
    espacio: integer('espacio'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('productos_farmacia_idx').on(t.farmaciaId),
    // Un código de barras no se repite dentro de la misma farmacia.
    uniqueIndex('productos_codigo_unico')
      .on(t.farmaciaId, t.codigoBarras)
      .where(sql`${t.codigoBarras} is not null`),
    check('productos_existencia_no_negativa', sql`${t.existencia} >= 0`),
    check('productos_costo_no_negativo', sql`${t.costo} is null or ${t.costo} >= 0`),
  ],
);

/** ALTA: existencia inicial. ENTRADA: llegó mercancía. AJUSTE: conteo. VENTA / CANCELACION: caja. */
// MERMA: piezas que se sacan del inventario porque caducaron o se dañaron.
export const tipoMovimientoEnum = pgEnum('tipo_movimiento', ['ALTA', 'ENTRADA', 'AJUSTE', 'VENTA', 'CANCELACION', 'MERMA']);

export const movimientosInventario = pgTable(
  'movimientos_inventario',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    tipo: tipoMovimientoEnum('tipo').notNull(),
    cantidad: integer('cantidad').notNull(), // positiva entra, negativa sale
    existenciaDespues: integer('existencia_despues').notNull(),
    // Lo que se pagó por cada pieza (en el alta y en las entradas de mercancía, si se anotó).
    costoUnitario: numeric('costo_unitario', { precision: 10, scale: 2 }),
    motivo: text('motivo'),
    ventaId: uuid('venta_id'),
    // De qué proveedor y de qué pedido llegó la mercancía (si se anotó).
    proveedorId: uuid('proveedor_id').references(() => proveedores.id),
    pedidoId: uuid('pedido_id').references(() => pedidos.id),
    usuarioId: uuid('usuario_id').references(() => usuarios.id),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('movimientos_producto_idx').on(t.productoId)],
);

// ---------------- Caja ----------------

export const turnosCaja = pgTable(
  'turnos_caja',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    fondoInicial: numeric('fondo_inicial', { precision: 10, scale: 2 }).notNull(),
    abiertoEn: timestamp('abierto_en', { withTimezone: true }).notNull().defaultNow(),
    cerradoEn: timestamp('cerrado_en', { withTimezone: true }),
    efectivoEsperado: numeric('efectivo_esperado', { precision: 10, scale: 2 }),
    efectivoContado: numeric('efectivo_contado', { precision: 10, scale: 2 }),
    // Lo que dice el reporte de la terminal bancaria al hacer el corte (para cuadrar lo cobrado con tarjeta).
    tarjetaEsperada: numeric('tarjeta_esperada', { precision: 10, scale: 2 }),
    tarjetaTerminal: numeric('tarjeta_terminal', { precision: 10, scale: 2 }),
    notaCierre: text('nota_cierre'),
  },
  (t) => [
    index('turnos_farmacia_idx').on(t.farmaciaId),
    // Cada persona solo puede tener un turno abierto a la vez.
    uniqueIndex('turnos_uno_abierto').on(t.usuarioId).where(sql`${t.cerradoEn} is null`),
  ],
);

export const formaPagoEnum = pgEnum('forma_pago', ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA']);
export const estadoVentaEnum = pgEnum('estado_venta', ['PAGADA', 'CANCELADA']);

export const ventas = pgTable(
  'ventas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    folio: integer('folio').notNull(),
    turnoId: uuid('turno_id')
      .notNull()
      .references(() => turnosCaja.id),
    usuarioId: uuid('usuario_id')
      .notNull()
      .references(() => usuarios.id),
    total: numeric('total', { precision: 10, scale: 2 }).notNull(),
    formaPago: formaPagoEnum('forma_pago').notNull(),
    efectivoRecibido: numeric('efectivo_recibido', { precision: 10, scale: 2 }),
    cambio: numeric('cambio', { precision: 10, scale: 2 }),
    // Número de autorización del voucher (tarjeta) o referencia / clave de rastreo (transferencia).
    referenciaPago: text('referencia_pago'),
    // Si se surtió una receta del consultorio, de cuál.
    recetaId: uuid('receta_id').references(() => recetas.id),
    estado: estadoVentaEnum('estado').notNull().default('PAGADA'),
    canceladaEn: timestamp('cancelada_en', { withTimezone: true }),
    canceladaPor: uuid('cancelada_por').references(() => usuarios.id),
    motivoCancelacion: text('motivo_cancelacion'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ventas_farmacia_idx').on(t.farmaciaId, t.creadoEn),
    uniqueIndex('ventas_folio_unico').on(t.farmaciaId, t.folio),
  ],
);

export const detalleVenta = pgTable(
  'detalle_venta',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ventaId: uuid('venta_id')
      .notNull()
      .references(() => ventas.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    // Se copia el nombre y precio del momento, por si después cambian.
    descripcion: text('descripcion').notNull(),
    cantidad: integer('cantidad').notNull(),
    precioUnitario: numeric('precio_unitario', { precision: 10, scale: 2 }).notNull(),
    subtotal: numeric('subtotal', { precision: 10, scale: 2 }).notNull(),
    // Costo de la pieza al venderla, para la ganancia. Vacío si el producto todavía no tenía costo.
    costoUnitario: numeric('costo_unitario', { precision: 10, scale: 2 }),
  },
  (t) => [index('detalle_venta_idx').on(t.ventaId)],
);

/** Datos de la receta de cada antibiótico vendido (control que pide la autoridad sanitaria). */
export const registroAntibioticos = pgTable(
  'registro_antibioticos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    ventaId: uuid('venta_id')
      .notNull()
      .references(() => ventas.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    cantidad: integer('cantidad').notNull(),
    // Número consecutivo del libro; el mismo para todos los antibióticos de una receta. Se anota en la receta.
    numero: integer('numero').notNull(),
    medicoNombre: text('medico_nombre').notNull(),
    medicoCedula: text('medico_cedula').notNull(),
    // Solo hace falta si la receta no se queda en la farmacia (se sella y se regresa).
    medicoDomicilio: text('medico_domicilio'),
    fechaReceta: date('fecha_receta', { mode: 'string' }).notNull(),
    // true: la farmacia se quedó con la receta (se surtió todo). false: se selló y se le regresó al cliente.
    recetaRetenida: boolean('receta_retenida').notNull().default(true),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('antibioticos_farmacia_idx').on(t.farmaciaId, t.creadoEn),
    index('antibioticos_numero_idx').on(t.farmaciaId, t.numero),
  ],
);

export type Farmacia = typeof farmacias.$inferSelect;
export type Usuario = typeof usuarios.$inferSelect;

// ---------- Consultorio (solo doctores) ----------

export const SEXOS = ['FEMENINO', 'MASCULINO'] as const;
export const sexoEnum = pgEnum('sexo', SEXOS);

export const pacientes = pgTable(
  'pacientes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    nombre: text('nombre').notNull(),
    sexo: sexoEnum('sexo'),
    fechaNacimiento: date('fecha_nacimiento', { mode: 'string' }),
    telefono: text('telefono'),
    domicilio: text('domicilio'),
    alergias: text('alergias'),
    notas: text('notas'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('pacientes_farmacia_idx').on(t.farmaciaId, t.nombre)],
);

/** Nota médica de una consulta (expediente del paciente). No se borra. */
export const consultas = pgTable(
  'consultas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    pacienteId: uuid('paciente_id')
      .notNull()
      .references(() => pacientes.id),
    doctorId: uuid('doctor_id')
      .notNull()
      .references(() => usuarios.id),
    motivo: text('motivo').notNull(),
    pesoKg: numeric('peso_kg', { precision: 5, scale: 2 }),
    tallaCm: integer('talla_cm'),
    temperaturaC: numeric('temperatura_c', { precision: 4, scale: 1 }),
    presionArterial: text('presion_arterial'),
    frecuenciaCardiaca: integer('frecuencia_cardiaca'),
    frecuenciaRespiratoria: integer('frecuencia_respiratoria'),
    saturacionOxigeno: integer('saturacion_oxigeno'),
    exploracion: text('exploracion'),
    diagnostico: text('diagnostico'),
    notas: text('notas'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    index('consultas_farmacia_idx').on(t.farmaciaId, t.creadoEn),
    index('consultas_paciente_idx').on(t.pacienteId),
  ],
);

/** Un medicamento dentro de una receta. Si está en el inventario lleva productoId. */
export interface ItemReceta {
  productoId: string | null;
  medicamento: string;
  dosis: string | null;
  frecuencia: string | null;
  duracion: string | null;
  via: string | null;
  cantidad: number;
  indicaciones: string | null;
}

export const recetas = pgTable(
  'recetas',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    consultaId: uuid('consulta_id')
      .notNull()
      .unique()
      .references(() => consultas.id),
    folio: integer('folio').notNull(),
    // Versión vigente; las anteriores quedan en receta_versiones.
    version: integer('version').notNull().default(1),
    creadaEn: timestamp('creada_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadaEn: timestamp('actualizada_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('recetas_folio_unico').on(t.farmaciaId, t.folio)],
);

/** Cada vez que se edita una receta se guarda una versión nueva; ninguna se borra. */
export const recetaVersiones = pgTable(
  'receta_versiones',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    recetaId: uuid('receta_id')
      .notNull()
      .references(() => recetas.id),
    version: integer('version').notNull(),
    indicaciones: text('indicaciones'),
    items: jsonb('items').$type<ItemReceta[]>().notNull(),
    creadoPor: uuid('creado_por')
      .notNull()
      .references(() => usuarios.id),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('receta_version_unica').on(t.recetaId, t.version)],
);

// ---------- Lotes y caducidades ----------

/**
 * Piezas de un producto que caducan en la misma fecha (normalmente, las que llegaron juntas).
 * La suma de los lotes nunca pasa de la existencia del producto; lo que falta son piezas sin caducidad anotada.
 */
export const lotes = pgTable(
  'lotes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    numero: text('numero'), // el lote impreso en la caja (opcional)
    caduca: date('caduca', { mode: 'string' }).notNull(), // último día del mes impreso
    existencia: integer('existencia').notNull(),
    recibido: integer('recibido').notNull(),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('lotes_farmacia_caduca_idx').on(t.farmaciaId, t.caduca),
    index('lotes_producto_idx').on(t.productoId),
    check('lotes_existencia_no_negativa', sql`${t.existencia} >= 0`),
  ],
);

/** De qué lotes salió cada venta, para regresarlas al mismo lote si se cancela. */
export const consumosLote = pgTable(
  'consumos_lote',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    ventaId: uuid('venta_id')
      .notNull()
      .references(() => ventas.id),
    loteId: uuid('lote_id')
      .notNull()
      .references(() => lotes.id),
    cantidad: integer('cantidad').notNull(),
  },
  (t) => [index('consumos_lote_venta_idx').on(t.ventaId)],
);

// ---------- Historial de todo lo que pasa ----------

/**
 * Lo que hace cada quien en su farmacia: ventas, cancelaciones, productos que se quitan antes de cobrar,
 * inventario, consultas y cambios al equipo. Solo se agrega: la base no deja editar ni borrar renglones.
 */
export const bitacora = pgTable(
  'bitacora',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    usuarioId: uuid('usuario_id').references(() => usuarios.id),
    tipo: text('tipo').notNull(),
    descripcion: text('descripcion').notNull(),
    // Dinero involucrado, si hubo (venta, cancelación, lo que se quitó de una venta).
    monto: numeric('monto', { precision: 10, scale: 2 }),
    ventaId: uuid('venta_id'),
    consultaId: uuid('consulta_id'),
    productoId: uuid('producto_id'),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('bitacora_farmacia_idx').on(t.farmaciaId, t.creadoEn),
    index('bitacora_usuario_idx').on(t.usuarioId, t.creadoEn),
  ],
);

// ---------- Proveedores y pedidos ----------

/** A quién le compra la farmacia. Se guardan para solo elegirlos al hacer un pedido. */
export const proveedores = pgTable(
  'proveedores',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    nombre: text('nombre').notNull(),
    // Para mandarle el pedido por WhatsApp.
    telefono: text('telefono'),
    agente: text('agente'),
    // Días en que pasa el agente o entrega: 1 = lunes … 7 = domingo.
    diasVisita: integer('dias_visita').array().notNull().default(sql`'{}'::integer[]`),
    rfc: text('rfc'),
    direccion: text('direccion'),
    activo: boolean('activo').notNull().default(true),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    actualizadoEn: timestamp('actualizado_en', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // El mismo nombre no se repite en una farmacia (sin importar mayúsculas).
  (t) => [uniqueIndex('proveedores_nombre_unico').on(t.farmaciaId, sql`lower(${t.nombre})`)],
);

/** PENDIENTE: ya se pidió y no ha llegado. RECIBIDO: ya se le dio entrada. CANCELADO: ya no va a llegar. */
export const estadoPedidoEnum = pgEnum('estado_pedido', ['PENDIENTE', 'RECIBIDO', 'CANCELADO']);

export const pedidos = pgTable(
  'pedidos',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    farmaciaId: uuid('farmacia_id')
      .notNull()
      .references(() => farmacias.id),
    folio: integer('folio').notNull(),
    proveedorId: uuid('proveedor_id')
      .notNull()
      .references(() => proveedores.id),
    estado: estadoPedidoEnum('estado').notNull().default('PENDIENTE'),
    nota: text('nota'),
    creadoPor: uuid('creado_por')
      .notNull()
      .references(() => usuarios.id),
    creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow(),
    recibidoEn: timestamp('recibido_en', { withTimezone: true }),
    recibidoPor: uuid('recibido_por').references(() => usuarios.id),
    canceladoEn: timestamp('cancelado_en', { withTimezone: true }),
    canceladoPor: uuid('cancelado_por').references(() => usuarios.id),
  },
  (t) => [
    uniqueIndex('pedidos_folio_unico').on(t.farmaciaId, t.folio),
    index('pedidos_farmacia_idx').on(t.farmaciaId, t.estado, t.creadoEn),
  ],
);

/** Lo que lleva cada pedido: lo que se pidió y, al recibirlo, lo que llegó y a cuánto. */
export const pedidoDetalle = pgTable(
  'pedido_detalle',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pedidoId: uuid('pedido_id')
      .notNull()
      .references(() => pedidos.id),
    productoId: uuid('producto_id')
      .notNull()
      .references(() => productos.id),
    cantidad: integer('cantidad').notNull(),
    cantidadRecibida: integer('cantidad_recibida'),
    costoUnitario: numeric('costo_unitario', { precision: 10, scale: 2 }),
  },
  (t) => [uniqueIndex('pedido_detalle_unico').on(t.pedidoId, t.productoId)],
);
