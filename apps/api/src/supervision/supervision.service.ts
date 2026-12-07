import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { SessionUser } from '../auth/session.js';
import { anotar, GRUPOS_EVENTO } from '../bitacora/bitacora.js';
import { aCentavos, aPesos, farmaciaDe } from '../common/dinero.js';
import { enRango, rango, type Rango } from '../common/rango.js';
import { ConsultorioService } from '../consultorio/consultorio.service.js';
import { DB, type Database } from '../db/db.module.js';
import { bitacora, consultas, detalleVenta, pacientes, productos, recetas, turnosCaja, usuarios, ventas } from '../db/schema.js';
import { patronBusqueda } from '../inventario/inventario.service.js';
import { diasEntre, ZONA_HORARIA } from '../suscripcion/fechas.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Hasta cuántos renglones se mandan en una lista; para más, se filtra por menos días o por empleado. */
const LIMITE = 500;

const idValido = (id?: string) => (id && UUID.test(id) ? id : null);

const suma = (valores: (string | number | null)[]) => aPesos(valores.reduce<number>((s, v) => s + aCentavos(v ?? 0), 0));

@Injectable()
export class SupervisionService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(ConsultorioService) private readonly consultorio: ConsultorioService,
  ) {}

  /** Todo el equipo, para los filtros (incluye a los desactivados: su historial sigue ahí). */
  empleados(user: SessionUser) {
    return this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre, rol: usuarios.rol, activo: usuarios.activo })
      .from(usuarios)
      .where(eq(usuarios.farmaciaId, farmaciaDe(user)))
      .orderBy(asc(usuarios.rol), asc(usuarios.nombre));
  }

  // ---------- Resumen por empleado ----------

  async resumen(user: SessionUser, f: { desde?: string; hasta?: string }) {
    const farmaciaId = farmaciaDe(user);
    const r = rango(f.desde, f.hasta);
    const pagada = sql`${ventas.estado} = 'PAGADA'`;
    const cancelada = sql`${ventas.estado} = 'CANCELADA'`;

    const porCajero = await this.db
      .select({
        id: usuarios.id,
        nombre: usuarios.nombre,
        rol: usuarios.rol,
        ventas: sql<number>`count(*) filter (where ${pagada})::int`,
        vendido: sql<string>`coalesce(sum(${ventas.total}) filter (where ${pagada}), 0)`,
        efectivo: sql<string>`coalesce(sum(${ventas.total}) filter (where ${pagada} and ${ventas.formaPago} = 'EFECTIVO'), 0)`,
        tarjeta: sql<string>`coalesce(sum(${ventas.total}) filter (where ${pagada} and ${ventas.formaPago} = 'TARJETA'), 0)`,
        transferencia: sql<string>`coalesce(sum(${ventas.total}) filter (where ${pagada} and ${ventas.formaPago} = 'TRANSFERENCIA'), 0)`,
        canceladas: sql<number>`count(*) filter (where ${cancelada})::int`,
        montoCancelado: sql<string>`coalesce(sum(${ventas.total}) filter (where ${cancelada}), 0)`,
        primera: sql<string>`min(${ventas.creadoEn})`,
        ultima: sql<string>`max(${ventas.creadoEn})`,
      })
      .from(ventas)
      .innerJoin(usuarios, eq(usuarios.id, ventas.usuarioId))
      .where(and(eq(ventas.farmaciaId, farmaciaId), enRango(ventas.creadoEn, r)))
      .groupBy(usuarios.id);

    const quitados = await this.db
      .select({
        id: bitacora.usuarioId,
        quitados: sql<number>`count(*)::int`,
        montoQuitado: sql<string>`coalesce(sum(${bitacora.monto}), 0)`,
      })
      .from(bitacora)
      .where(
        and(
          eq(bitacora.farmaciaId, farmaciaId),
          inArray(bitacora.tipo, ['PRODUCTO_QUITADO', 'VENTA_VACIADA']),
          enRango(bitacora.creadoEn, r),
        ),
      )
      .groupBy(bitacora.usuarioId);

    const turnos = await this.turnosEnRango(farmaciaId, r);

    // Cajeros: cualquiera que haya vendido, abierto caja o quitado algo en esos días.
    const ids = new Set([...porCajero.map((c) => c.id), ...turnos.map((t) => t.usuarioId), ...quitados.map((q) => q.id!)]);
    const nombres = ids.size
      ? await this.db
          .select({ id: usuarios.id, nombre: usuarios.nombre, rol: usuarios.rol })
          .from(usuarios)
          .where(inArray(usuarios.id, [...ids]))
      : [];
    const cajeros = [...ids]
      .map((id) => {
        const v = porCajero.find((c) => c.id === id);
        const q = quitados.find((x) => x.id === id);
        const persona = nombres.find((n) => n.id === id)!;
        return {
          id,
          nombre: persona.nombre,
          rol: persona.rol,
          ventas: v?.ventas ?? 0,
          vendido: v ? aPesos(aCentavos(v.vendido)) : '0.00',
          efectivo: v ? aPesos(aCentavos(v.efectivo)) : '0.00',
          tarjeta: v ? aPesos(aCentavos(v.tarjeta)) : '0.00',
          transferencia: v ? aPesos(aCentavos(v.transferencia)) : '0.00',
          canceladas: v?.canceladas ?? 0,
          montoCancelado: v ? aPesos(aCentavos(v.montoCancelado)) : '0.00',
          quitados: q?.quitados ?? 0,
          montoQuitado: q ? aPesos(aCentavos(q.montoQuitado)) : '0.00',
          primera: v?.primera ?? null,
          ultima: v?.ultima ?? null,
          turnos: turnos
            .filter((t) => t.usuarioId === id)
            .map((t) => ({ id: t.id, abiertoEn: t.abiertoEn, cerradoEn: t.cerradoEn, diferencia: t.diferencia })),
        };
      })
      .sort((a, b) => aCentavos(b.vendido) - aCentavos(a.vendido) || a.nombre.localeCompare(b.nombre, 'es'));

    const doctores = await this.db
      .select({
        id: usuarios.id,
        nombre: usuarios.nombre,
        consultas: sql<number>`count(*)::int`,
        pacientes: sql<number>`count(distinct ${consultas.pacienteId})::int`,
        recetas: sql<number>`count(${recetas.id})::int`,
        surtidas: sql<number>`count(${recetas.id}) filter (where exists (select 1 from ventas v where v.receta_id = ${recetas.id} and v.estado = 'PAGADA'))::int`,
        primera: sql<string>`min(${consultas.creadoEn})`,
        ultima: sql<string>`max(${consultas.creadoEn})`,
      })
      .from(consultas)
      .innerJoin(usuarios, eq(usuarios.id, consultas.doctorId))
      .leftJoin(recetas, eq(recetas.consultaId, consultas.id))
      .where(and(eq(consultas.farmaciaId, farmaciaId), enRango(consultas.creadoEn, r)))
      .groupBy(usuarios.id)
      .orderBy(desc(sql`count(*)`));

    return {
      ...r,
      totales: {
        vendido: suma(cajeros.map((c) => c.vendido)),
        ventas: cajeros.reduce((n, c) => n + c.ventas, 0),
        canceladas: cajeros.reduce((n, c) => n + c.canceladas, 0),
        montoCancelado: suma(cajeros.map((c) => c.montoCancelado)),
        quitados: cajeros.reduce((n, c) => n + c.quitados, 0),
        montoQuitado: suma(cajeros.map((c) => c.montoQuitado)),
        consultas: doctores.reduce((n, d) => n + d.consultas, 0),
      },
      cajeros,
      doctores,
    };
  }

  // ---------- Ventas ----------

  async ventas(user: SessionUser, f: { desde?: string; hasta?: string; usuario?: string; estado?: string; buscar?: string }) {
    const farmaciaId = farmaciaDe(user);
    const r = rango(f.desde, f.hasta);
    const buscar = f.buscar?.trim().slice(0, 40);
    // Al buscar un folio o un número de autorización no importan los días: se busca en todas las ventas.
    const condiciones: SQL[] = [
      eq(ventas.farmaciaId, farmaciaId),
      buscar
        ? or(
            /^\d{1,9}$/.test(buscar) ? eq(ventas.folio, Number(buscar)) : sql`false`,
            ilike(ventas.referenciaPago, patronBusqueda(buscar)),
          )!
        : enRango(ventas.creadoEn, r),
    ];
    const usuario = idValido(f.usuario);
    if (usuario) condiciones.push(eq(ventas.usuarioId, usuario));

    const [resumen] = await this.db
      .select({
        cobradas: sql<number>`count(*) filter (where ${ventas.estado} = 'PAGADA')::int`,
        vendido: sql<string>`coalesce(sum(${ventas.total}) filter (where ${ventas.estado} = 'PAGADA'), 0)`,
        canceladas: sql<number>`count(*) filter (where ${ventas.estado} = 'CANCELADA')::int`,
        montoCancelado: sql<string>`coalesce(sum(${ventas.total}) filter (where ${ventas.estado} = 'CANCELADA'), 0)`,
      })
      .from(ventas)
      .where(and(...condiciones));

    if (f.estado === 'canceladas') condiciones.push(eq(ventas.estado, 'CANCELADA'));
    if (f.estado === 'cobradas') condiciones.push(eq(ventas.estado, 'PAGADA'));
    const cancelo = alias(usuarios, 'cancelo');
    const lista = await this.db
      .select({
        id: ventas.id,
        folio: ventas.folio,
        creadoEn: ventas.creadoEn,
        total: ventas.total,
        formaPago: ventas.formaPago,
        referenciaPago: ventas.referenciaPago,
        estado: ventas.estado,
        cajero: usuarios.nombre,
        cajeroId: usuarios.id,
        piezas: sql<number>`(select coalesce(sum(${detalleVenta.cantidad}), 0)::int from ${detalleVenta} where ${detalleVenta.ventaId} = ${ventas.id})`,
        motivoCancelacion: ventas.motivoCancelacion,
        canceladaEn: ventas.canceladaEn,
        canceladaPor: cancelo.nombre,
        recetaFolio: recetas.folio,
      })
      .from(ventas)
      .innerJoin(usuarios, eq(usuarios.id, ventas.usuarioId))
      .leftJoin(cancelo, eq(cancelo.id, ventas.canceladaPor))
      .leftJoin(recetas, eq(recetas.id, ventas.recetaId))
      .where(and(...condiciones))
      .orderBy(desc(ventas.creadoEn))
      .limit(LIMITE + 1);

    return {
      ...r,
      resumen: {
        cobradas: resumen.cobradas,
        vendido: aPesos(aCentavos(resumen.vendido)),
        canceladas: resumen.canceladas,
        montoCancelado: aPesos(aCentavos(resumen.montoCancelado)),
      },
      ventas: lista.slice(0, LIMITE),
      mas: lista.length > LIMITE,
    };
  }

  // ---------- Cortes de caja ----------

  /** Turnos que estuvieron abiertos en esos días, con lo que se vendió en cada uno. */
  private async turnosEnRango(farmaciaId: string, r: Rango, usuario?: string | null) {
    const condiciones: SQL[] = [
      eq(turnosCaja.farmaciaId, farmaciaId),
      sql`(${turnosCaja.abiertoEn} at time zone ${ZONA_HORARIA})::date <= ${r.hasta}::date`,
      or(isNull(turnosCaja.cerradoEn), sql`(${turnosCaja.cerradoEn} at time zone ${ZONA_HORARIA})::date >= ${r.desde}::date`)!,
    ];
    if (usuario) condiciones.push(eq(turnosCaja.usuarioId, usuario));
    const turnos = await this.db
      .select({
        id: turnosCaja.id,
        usuarioId: turnosCaja.usuarioId,
        cajero: usuarios.nombre,
        abiertoEn: turnosCaja.abiertoEn,
        cerradoEn: turnosCaja.cerradoEn,
        fondoInicial: turnosCaja.fondoInicial,
        efectivoEsperado: turnosCaja.efectivoEsperado,
        efectivoContado: turnosCaja.efectivoContado,
        tarjetaTerminal: turnosCaja.tarjetaTerminal,
        nota: turnosCaja.notaCierre,
      })
      .from(turnosCaja)
      .innerJoin(usuarios, eq(usuarios.id, turnosCaja.usuarioId))
      .where(and(...condiciones))
      .orderBy(desc(turnosCaja.abiertoEn))
      .limit(LIMITE);

    const totales = turnos.length
      ? await this.db
          .select({
            turnoId: ventas.turnoId,
            formaPago: ventas.formaPago,
            cuantas: sql<number>`count(*)::int`,
            total: sql<string>`coalesce(sum(${ventas.total}), 0)`,
          })
          .from(ventas)
          .where(and(inArray(ventas.turnoId, turnos.map((t) => t.id)), eq(ventas.estado, 'PAGADA')))
          .groupBy(ventas.turnoId, ventas.formaPago)
      : [];

    return turnos.map((t) => {
      const delTurno = totales.filter((x) => x.turnoId === t.id);
      const por = (forma: string) => aCentavos(delTurno.find((x) => x.formaPago === forma)?.total ?? 0);
      const efectivo = por('EFECTIVO');
      const tarjeta = por('TARJETA');
      const transferencia = por('TRANSFERENCIA');
      const esperado = t.efectivoEsperado ?? aPesos(aCentavos(t.fondoInicial) + efectivo);
      return {
        ...t,
        ventas: delTurno.reduce((n, x) => n + x.cuantas, 0),
        efectivo: aPesos(efectivo),
        tarjeta: aPesos(tarjeta),
        transferencia: aPesos(transferencia),
        totalVendido: aPesos(efectivo + tarjeta + transferencia),
        efectivoEsperado: esperado,
        diferencia: t.efectivoContado !== null ? aPesos(aCentavos(t.efectivoContado) - aCentavos(esperado)) : null,
        // Lo cobrado con tarjeta contra el reporte de la terminal (si se anotó en el corte).
        diferenciaTarjeta: t.tarjetaTerminal !== null ? aPesos(aCentavos(t.tarjetaTerminal) - tarjeta) : null,
      };
    });
  }

  async cortes(user: SessionUser, f: { desde?: string; hasta?: string; usuario?: string }) {
    const r = rango(f.desde, f.hasta);
    return { ...r, turnos: await this.turnosEnRango(farmaciaDe(user), r, idValido(f.usuario)) };
  }

  // ---------- Consultas ----------

  async consultas(user: SessionUser, f: { desde?: string; hasta?: string; usuario?: string }) {
    const r = rango(f.desde, f.hasta);
    const condiciones: SQL[] = [eq(consultas.farmaciaId, farmaciaDe(user)), enRango(consultas.creadoEn, r)];
    const doctor = idValido(f.usuario);
    if (doctor) condiciones.push(eq(consultas.doctorId, doctor));
    const lista = await this.db
      .select({
        id: consultas.id,
        creadoEn: consultas.creadoEn,
        motivo: consultas.motivo,
        diagnostico: consultas.diagnostico,
        doctor: { id: usuarios.id, nombre: usuarios.nombre },
        paciente: {
          id: pacientes.id,
          nombre: pacientes.nombre,
          sexo: pacientes.sexo,
          fechaNacimiento: pacientes.fechaNacimiento,
        },
        recetaFolio: recetas.folio,
        surtida: sql<boolean>`exists (select 1 from ventas v where v.receta_id = ${recetas.id} and v.estado = 'PAGADA')`,
      })
      .from(consultas)
      .innerJoin(usuarios, eq(usuarios.id, consultas.doctorId))
      .innerJoin(pacientes, eq(pacientes.id, consultas.pacienteId))
      .leftJoin(recetas, eq(recetas.consultaId, consultas.id))
      .where(and(...condiciones))
      .orderBy(desc(consultas.creadoEn))
      .limit(LIMITE + 1);
    return { ...r, consultas: lista.slice(0, LIMITE), mas: lista.length > LIMITE };
  }

  async consulta(user: SessionUser, id: string) {
    const detalle = await this.consultorio.detalleConsulta(user, id);
    await anotar(this.db, { id: user.id, farmaciaId: farmaciaDe(user) }, {
      tipo: 'CONSULTA_VISTA',
      descripcion: `Vio la consulta de ${detalle.paciente.nombre} (la dio ${detalle.doctor.nombre})`,
      consultaId: id,
    });
    return detalle;
  }

  // ---------- Historial ----------

  async historial(
    user: SessionUser,
    f: { desde?: string; hasta?: string; usuario?: string; grupo?: string; antes?: string },
  ) {
    const r = rango(f.desde, f.hasta);
    const condiciones: SQL[] = [eq(bitacora.farmaciaId, farmaciaDe(user)), enRango(bitacora.creadoEn, r)];
    const usuario = idValido(f.usuario);
    if (usuario) condiciones.push(eq(bitacora.usuarioId, usuario));
    const tipos = f.grupo ? GRUPOS_EVENTO[f.grupo] : undefined;
    if (tipos) condiciones.push(inArray(bitacora.tipo, [...tipos]));
    // Para ver más: los anteriores al último que ya se mostró ("fecha|id", para no saltarse dos del mismo instante).
    const [fecha, id] = (f.antes ?? '').split('|');
    if (fecha && !Number.isNaN(Date.parse(fecha)) && idValido(id)) {
      condiciones.push(sql`(${bitacora.creadoEn}, ${bitacora.id}) < (${fecha}::timestamptz, ${id}::uuid)`);
    }

    const POR_PAGINA = 200;
    const eventos = await this.db
      .select({
        id: bitacora.id,
        creadoEn: bitacora.creadoEn,
        tipo: bitacora.tipo,
        descripcion: bitacora.descripcion,
        monto: bitacora.monto,
        ventaId: bitacora.ventaId,
        consultaId: bitacora.consultaId,
        productoId: bitacora.productoId,
        usuarioId: bitacora.usuarioId,
        usuario: usuarios.nombre,
        rol: usuarios.rol,
        cursor: sql<string>`to_char(${bitacora.creadoEn} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' || ${bitacora.id}`,
      })
      .from(bitacora)
      .leftJoin(usuarios, eq(usuarios.id, bitacora.usuarioId))
      .where(and(...condiciones))
      .orderBy(desc(bitacora.creadoEn), desc(bitacora.id))
      .limit(POR_PAGINA + 1);
    return { ...r, eventos: eventos.slice(0, POR_PAGINA), mas: eventos.length > POR_PAGINA };
  }
  // ---------- Ganancias ----------

  /**
   * Cuánto se vendió, cuánto costó lo vendido y cuánto se ganó (solo ventas cobradas).
   * La ganancia solo cuenta lo que tiene costo; lo vendido sin costo se reporta aparte para que lo completen.
   */
  async ganancias(user: SessionUser, f: { desde?: string; hasta?: string }) {
    const farmaciaId = farmaciaDe(user);
    const r = rango(f.desde, f.hasta);
    const dv = detalleVenta;
    const conCosto = sql`${dv.costoUnitario} is not null`;
    const columnas = {
      vendido: sql<string>`coalesce(sum(${dv.subtotal}), 0)`,
      vendidoConCosto: sql<string>`coalesce(sum(${dv.subtotal}) filter (where ${conCosto}), 0)`,
      costo: sql<string>`coalesce(sum(${dv.costoUnitario} * ${dv.cantidad}), 0)`,
      piezas: sql<number>`coalesce(sum(${dv.cantidad}), 0)::int`,
      piezasSinCosto: sql<number>`coalesce(sum(${dv.cantidad}) filter (where not ${conCosto}), 0)::int`,
    };
    const condiciones = and(eq(ventas.farmaciaId, farmaciaId), eq(ventas.estado, 'PAGADA'), enRango(ventas.creadoEn, r));
    const conGanancia = <T extends { vendido: string; vendidoConCosto: string; costo: string }>(x: T) => {
      const ganancia = aCentavos(x.vendidoConCosto) - aCentavos(x.costo);
      return {
        ...x,
        // Siempre con dos decimales ("0.00" y no "0" cuando no hubo ventas).
        vendido: aPesos(aCentavos(x.vendido)),
        vendidoConCosto: aPesos(aCentavos(x.vendidoConCosto)),
        costo: aPesos(aCentavos(x.costo)),
        ganancia: aPesos(ganancia),
        // De cada $100 vendidos (con costo), cuánto queda.
        margen: aCentavos(x.vendidoConCosto) > 0 ? Math.round((ganancia / aCentavos(x.vendidoConCosto)) * 1000) / 10 : null,
      };
    };

    const [totales] = await this.db
      .select({ ...columnas, ventas: sql<number>`count(distinct ${ventas.id})::int` })
      .from(dv)
      .innerJoin(ventas, eq(ventas.id, dv.ventaId))
      .where(condiciones);

    // Un día: por hora. Hasta dos meses: por día. Más: por mes.
    const dias = diasEntre(r.desde, r.hasta) + 1;
    const agrupado = dias === 1 ? 'hora' : dias <= 62 ? 'dia' : 'mes';
    const local = sql`(${ventas.creadoEn} at time zone ${ZONA_HORARIA})`;
    const clave =
      agrupado === 'hora'
        ? sql<string>`lpad(extract(hour from ${local})::int::text, 2, '0')`
        : agrupado === 'dia'
          ? sql<string>`to_char(${local}, 'YYYY-MM-DD')`
          : sql<string>`to_char(${local}, 'YYYY-MM')`;
    const filas = await this.db
      .select({ clave, ...columnas })
      .from(dv)
      .innerJoin(ventas, eq(ventas.id, dv.ventaId))
      .where(condiciones)
      // Por la primera columna: la zona horaria va como parámetro y Postgres no reconoce la expresión repetida.
      .groupBy(sql`1`);
    const porClave = new Map(filas.map((x) => [x.clave, conGanancia(x)]));
    const serie = clavesDelRango(r, agrupado, filas.map((x) => x.clave)).map((c) => {
      const x = porClave.get(c);
      return { clave: c, vendido: x?.vendido ?? '0.00', ganancia: x?.ganancia ?? '0.00' };
    });

    const porProducto = await this.db
      .select({
        productoId: dv.productoId,
        nombre: productos.nombre,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
        precio: productos.precio,
        costoActual: productos.costo,
        ...columnas,
      })
      .from(dv)
      .innerJoin(ventas, eq(ventas.id, dv.ventaId))
      .innerJoin(productos, eq(productos.id, dv.productoId))
      .where(condiciones)
      .groupBy(dv.productoId, productos.id);

    const porCajero = await this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre, ventas: sql<number>`count(distinct ${ventas.id})::int`, ...columnas })
      .from(dv)
      .innerJoin(ventas, eq(ventas.id, dv.ventaId))
      .innerJoin(usuarios, eq(usuarios.id, ventas.usuarioId))
      .where(condiciones)
      .groupBy(usuarios.id);

    // Lo que hoy cuesta más de lo que se vende.
    const conPerdida = await this.db
      .select({
        id: productos.id,
        nombre: productos.nombre,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
        precio: productos.precio,
        costo: productos.costo,
      })
      .from(productos)
      .where(and(eq(productos.farmaciaId, farmaciaId), eq(productos.activo, true), sql`${productos.costo} > ${productos.precio}`))
      .orderBy(asc(productos.nombre));

    // Lo que vale hoy lo que hay en la farmacia.
    const [inventario] = await this.db
      .select({
        valorCosto: sql<string>`coalesce(sum(${productos.existencia} * ${productos.costo}), 0)::numeric(14, 2)`,
        valorVenta: sql<string>`coalesce(sum(${productos.existencia} * ${productos.precio}), 0)::numeric(14, 2)`,
        valorVentaConCosto: sql<string>`coalesce(sum(${productos.existencia} * ${productos.precio}) filter (where ${productos.costo} is not null), 0)::numeric(14, 2)`,
        piezas: sql<number>`coalesce(sum(${productos.existencia}), 0)::int`,
        sinCosto: sql<number>`count(*) filter (where ${productos.costo} is null)::int`,
      })
      .from(productos)
      .where(and(eq(productos.farmaciaId, farmaciaId), eq(productos.activo, true)));

    const ordenGanancia = (a: { ganancia: string }, b: { ganancia: string }) => aCentavos(b.ganancia) - aCentavos(a.ganancia);
    return {
      ...r,
      agrupado,
      totales: conGanancia(totales),
      serie,
      productos: porProducto.map(conGanancia).sort(ordenGanancia),
      cajeros: porCajero.map(conGanancia).sort(ordenGanancia),
      conPerdida,
      inventario,
    };
  }
}

/** Todas las horas, días o meses del rango, aunque no haya ventas, para que la gráfica no se salte ninguno. */
function clavesDelRango(r: Rango, agrupado: 'hora' | 'dia' | 'mes', conVentas: string[]): string[] {
  if (agrupado === 'hora') {
    // De las 8 a las 20, o más si hubo ventas antes o después.
    const horas = conVentas.map(Number);
    const desde = Math.min(8, ...horas);
    const hasta = Math.max(20, ...horas);
    return Array.from({ length: hasta - desde + 1 }, (_, i) => String(desde + i).padStart(2, '0'));
  }
  const claves: string[] = [];
  const fecha = new Date(`${r.desde}T12:00:00Z`);
  const fin = new Date(`${r.hasta}T12:00:00Z`);
  while (fecha <= fin) {
    const dia = fecha.toISOString().slice(0, 10);
    const c = agrupado === 'dia' ? dia : dia.slice(0, 7);
    if (claves.at(-1) !== c) claves.push(c);
    fecha.setUTCDate(fecha.getUTCDate() + 1);
  }
  return claves;
}
