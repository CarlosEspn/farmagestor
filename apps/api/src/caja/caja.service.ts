import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { aCentavos, aPesos, farmaciaDe } from '../common/dinero.js';
import { ajustesDe } from '../configuracion/ajustes.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import {
  consultas,
  detalleVenta,
  farmacias,
  movimientosInventario,
  pacientes,
  productos,
  recetaVersiones,
  recetas,
  registroAntibioticos,
  turnosCaja,
  usuarios,
  ventas,
} from '../db/schema.js';
import { anotar, nombreProducto, pesos, piezasTexto, textoFormaPago } from '../bitacora/bitacora.js';
import { versionLogo } from '../farmacias/farmacias.service.js';
import { patronBusqueda } from '../inventario/inventario.service.js';
import { caducadasPorProducto, descontarVenta, regresarVenta } from '../inventario/lotes.js';
import { hoy, ZONA_HORARIA } from '../suscripcion/fechas.js';
import type { AbrirTurnoDto, CancelarVentaDto, CerrarTurnoDto, QuitadosDto, VentaDto } from './caja.schemas.js';

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

/** Lo que la caja necesita saber de un producto (es función porque "caducadas" depende del día). */
const columnasCaja = () => ({
  id: productos.id,
  nombre: productos.nombre,
  sustanciaActiva: productos.sustanciaActiva,
  concentracion: productos.concentracion,
  presentacion: productos.presentacion,
  codigoBarras: productos.codigoBarras,
  precio: productos.precio,
  existencia: productos.existencia,
  requiereReceta: productos.requiereReceta,
  esAntibiotico: productos.esAntibiotico,
  estante: productos.estante,
  nivel: productos.nivel,
  espacio: productos.espacio,
  // Piezas caducadas: no se pueden vender.
  // "productos"."id" va escrito completo: dentro de la subconsulta, "id" solo sería el del lote.
  caducadas: sql<number>`(select coalesce(sum(l.existencia), 0)::int from lotes l where l.producto_id = "productos"."id" and l.existencia > 0 and l.caduca < ${hoy()}::date)`,
});

/** Nombre que sale en el ticket: "Paracetamol 500 mg tabletas". */
const descripcionDe = (p: { nombre: string; concentracion: string | null; presentacion: string | null }) =>
  [p.nombre, p.concentracion, p.presentacion].filter(Boolean).join(' ');

/** Domicilio de un doctor de la farmacia: el de su consultorio o, si no lo tiene, el de la farmacia. */
const domicilioDoctor = sql<string | null>`coalesce(nullif(trim(${usuarios.domicilioConsultorio}), ''), ${farmacias.direccion})`;

@Injectable()
export class CajaService {
  constructor(@Inject(DB) private readonly db: Database) {}

  // ---------- Productos ----------

  async buscarProductos(user: SessionUser, texto: string) {
    const farmaciaId = farmaciaDe(user);
    const q = texto.trim();
    if (!q) return [];
    const patron = patronBusqueda(q);
    return this.db
      .select(columnasCaja())
      .from(productos)
      .where(
        and(
          eq(productos.farmaciaId, farmaciaId),
          eq(productos.activo, true),
          or(
            eq(productos.codigoBarras, q.replace(/\s+/g, '')),
            ilike(productos.nombre, patron),
            ilike(productos.sustanciaActiva, patron),
          ),
        ),
      )
      // Primero el que coincide exacto con el código, luego por nombre.
      .orderBy(sql`(${productos.codigoBarras} = ${q.replace(/\s+/g, '')}) desc nulls last`, asc(productos.nombre))
      .limit(20);
  }

  // ---------- Turno ----------

  private async turnoAbiertoDe(tx: Database | Tx, user: SessionUser, bloquear = false) {
    const consulta = tx
      .select()
      .from(turnosCaja)
      .where(and(eq(turnosCaja.usuarioId, user.id), isNull(turnosCaja.cerradoEn)))
      .limit(1);
    const [turno] = bloquear ? await consulta.for('update') : await consulta;
    return turno ?? null;
  }

  /** Totales del turno: ventas cobradas por forma de pago y efectivo que debería haber. */
  private async resumenTurno(tx: Database | Tx, turno: typeof turnosCaja.$inferSelect) {
    const filas = await tx
      .select({ formaPago: ventas.formaPago, total: sql<string>`coalesce(sum(${ventas.total}), 0)`, cuantas: sql<number>`count(*)::int` })
      .from(ventas)
      .where(and(eq(ventas.turnoId, turno.id), eq(ventas.estado, 'PAGADA')))
      .groupBy(ventas.formaPago);
    const por = (f: string) => aCentavos(filas.find((x) => x.formaPago === f)?.total ?? 0);
    const efectivo = por('EFECTIVO');
    const tarjeta = por('TARJETA');
    const transferencia = por('TRANSFERENCIA');
    return {
      id: turno.id,
      abiertoEn: turno.abiertoEn,
      cerradoEn: turno.cerradoEn,
      fondoInicial: turno.fondoInicial,
      ventas: filas.reduce((n, x) => n + x.cuantas, 0),
      efectivo: aPesos(efectivo),
      tarjeta: aPesos(tarjeta),
      transferencia: aPesos(transferencia),
      totalVendido: aPesos(efectivo + tarjeta + transferencia),
      efectivoEsperado: aPesos(aCentavos(turno.fondoInicial) + efectivo),
    };
  }

  async turnoActual(user: SessionUser) {
    farmaciaDe(user);
    const turno = await this.turnoAbiertoDe(this.db, user);
    return turno ? this.resumenTurno(this.db, turno) : null;
  }

  async abrirTurno(user: SessionUser, dto: AbrirTurnoDto) {
    const farmaciaId = farmaciaDe(user);
    try {
      return await this.db.transaction(async (tx) => {
        const [turno] = await tx
          .insert(turnosCaja)
          .values({ farmaciaId, usuarioId: user.id, fondoInicial: dto.fondoInicial.toFixed(2) })
          .returning();
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'TURNO_ABIERTO',
          descripcion: `Abrió su turno de caja con ${pesos(dto.fondoInicial)} de fondo`,
          monto: dto.fondoInicial,
        });
        return this.resumenTurno(tx, turno);
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('Ya tienes un turno abierto');
      throw error;
    }
  }

  /** Corte de caja: se compara lo que debería haber con lo que se contó. */
  cerrarTurno(user: SessionUser, dto: CerrarTurnoDto) {
    return this.db.transaction(async (tx) => {
      const turno = await this.turnoAbiertoDe(tx, user, true);
      if (!turno) throw new ConflictException('No tienes un turno abierto');
      const resumen = await this.resumenTurno(tx, turno);
      const ajustes = await ajustesDe(tx, turno.farmaciaId);
      // Si la farmacia cuadra la terminal y hubo cobros con tarjeta, hace falta lo que dice su reporte.
      if (ajustes.cuadrarTerminal && aCentavos(resumen.tarjeta) > 0 && dto.tarjetaTerminal === null) {
        throw new BadRequestException('Escribe el total con tarjeta que dice el reporte de la terminal');
      }
      const [cerrado] = await tx
        .update(turnosCaja)
        .set({
          cerradoEn: sql`now()`,
          efectivoEsperado: resumen.efectivoEsperado,
          efectivoContado: dto.efectivoContado.toFixed(2),
          tarjetaEsperada: resumen.tarjeta,
          tarjetaTerminal: dto.tarjetaTerminal === null ? null : dto.tarjetaTerminal.toFixed(2),
          notaCierre: dto.nota,
        })
        .where(eq(turnosCaja.id, turno.id))
        .returning();
      const diferencia = aCentavos(dto.efectivoContado) - aCentavos(resumen.efectivoEsperado);
      const diferenciaTarjeta = dto.tarjetaTerminal === null ? null : aCentavos(dto.tarjetaTerminal) - aCentavos(resumen.tarjeta);
      const comoQuedo = (d: number) =>
        d === 0 ? ' (cuadró exacto)' : d < 0 ? ` (faltaron ${pesos(-d / 100)})` : ` (sobraron ${pesos(d / 100)})`;
      await anotar(tx, { id: user.id, farmaciaId: turno.farmaciaId }, {
        tipo: 'TURNO_CERRADO',
        descripcion:
          `Hizo el corte de caja: debía haber ${pesos(resumen.efectivoEsperado)} en efectivo y contó ${pesos(dto.efectivoContado)}` +
          comoQuedo(diferencia) +
          (diferenciaTarjeta === null
            ? ''
            : `. Con tarjeta: la app dice ${pesos(resumen.tarjeta)} y la terminal ${pesos(dto.tarjetaTerminal!)}` +
              (diferenciaTarjeta === 0 ? ' (cuadró)' : ` (diferencia de ${pesos(Math.abs(diferenciaTarjeta) / 100)})`)) +
          (dto.nota ? `. Nota: ${dto.nota}` : ''),
        monto: aPesos(diferencia),
      });
      return {
        ...resumen,
        cerradoEn: cerrado.cerradoEn,
        efectivoContado: cerrado.efectivoContado,
        diferencia: aPesos(aCentavos(dto.efectivoContado) - aCentavos(resumen.efectivoEsperado)),
        tarjetaTerminal: cerrado.tarjetaTerminal,
        diferenciaTarjeta: diferenciaTarjeta === null ? null : aPesos(diferenciaTarjeta),
        nota: cerrado.notaCierre,
      };
    });
  }

  // ---------- Ventas ----------

  async cobrar(user: SessionUser, dto: VentaDto) {
    const farmaciaId = farmaciaDe(user);

    // Si el mismo producto viene dos veces se suman las cantidades.
    const cantidades = new Map<string, number>();
    for (const item of dto.items) cantidades.set(item.productoId, (cantidades.get(item.productoId) ?? 0) + item.cantidad);
    const ids = [...cantidades.keys()];

    const ventaId = await this.db.transaction(async (tx) => {
      const turno = await this.turnoAbiertoDe(tx, user, true);
      if (!turno) throw new ConflictException('Abre tu turno antes de cobrar');

      // Se bloquean los productos para que dos cajas no vendan la misma última pieza.
      const filas = await tx
        .select()
        .from(productos)
        .where(and(eq(productos.farmaciaId, farmaciaId), inArray(productos.id, ids)))
        .orderBy(asc(productos.id))
        .for('update');

      // Lo caducado no se vende: si todo lo que queda está caducado se bloquea.
      const caducadas = await caducadasPorProducto(tx, ids);
      let totalCentavos = 0;
      const renglones = ids.map((id) => {
        const p = filas.find((f) => f.id === id);
        if (!p || !p.activo) throw new BadRequestException('Uno de los productos ya no está disponible');
        const cantidad = cantidades.get(id)!;
        if (p.existencia < cantidad) {
          throw new ConflictException(`Solo hay ${p.existencia} de ${descripcionDe(p)}`);
        }
        const vendibles = p.existencia - (caducadas.get(id) ?? 0);
        if (vendibles < cantidad) {
          throw new ConflictException(
            vendibles <= 0
              ? `Todo lo que queda de ${descripcionDe(p)} está caducado; no se puede vender`
              : `Solo hay ${vendibles} de ${descripcionDe(p)} sin caducar`,
          );
        }
        const subtotal = aCentavos(p.precio) * cantidad;
        totalCentavos += subtotal;
        return { p, cantidad, subtotal };
      });

      let datosReceta = dto.receta ?? null;
      // Si eligieron a un doctor de la farmacia, su nombre, cédula y domicilio salen de su cuenta.
      if (datosReceta?.medicoId) {
        const doctor = await this.doctorDeFarmacia(tx, farmaciaId, datosReceta.medicoId);
        if (!doctor?.cedula) throw new BadRequestException('Ese médico no es de tu farmacia');
        datosReceta = {
          ...datosReceta,
          medicoNombre: doctor.nombre,
          medicoCedula: doctor.cedula,
          // Si ni el consultorio ni la farmacia tienen domicilio, vale el que escribieron.
          medicoDomicilio: datosReceta.retenida ? null : (doctor.domicilio ?? datosReceta.medicoDomicilio),
        };
      }
      // Si se surte una receta del consultorio, sus datos sirven para el libro de antibióticos.
      if (dto.recetaId) {
        const receta = await this.recetaDeFarmacia(tx, farmaciaId, dto.recetaId);
        if (!receta) throw new BadRequestException('Esa receta no es de tu farmacia');
        if (!datosReceta && receta.medicoCedula) {
          datosReceta = {
            medicoNombre: receta.medicoNombre,
            medicoCedula: receta.medicoCedula,
            fechaReceta: receta.fechaReceta,
            retenida: true,
            medicoDomicilio: null,
            medicoId: null,
          };
        }
        // El médico del consultorio: su domicilio es el de su consultorio o el de la farmacia.
        if (datosReceta && !datosReceta.retenida && !datosReceta.medicoDomicilio) {
          datosReceta = { ...datosReceta, medicoDomicilio: receta.medicoDomicilio };
        }
      }

      const antibioticos = renglones.filter((r) => r.p.esAntibiotico);
      if (antibioticos.length > 0 && !datosReceta) {
        throw new BadRequestException('Para vender antibióticos captura los datos de la receta');
      }
      if (antibioticos.length > 0 && !datosReceta!.retenida && !datosReceta!.medicoDomicilio) {
        throw new BadRequestException('Si la receta se regresa al cliente, escribe el domicilio del médico');
      }

      // Lo que la farmacia configuró: qué formas de pago acepta y si pide el número del voucher.
      const ajustes = await ajustesDe(tx, farmaciaId);
      const forma = { EFECTIVO: 'efectivo', TARJETA: 'tarjeta', TRANSFERENCIA: 'transferencia' } as const;
      if (!ajustes.formasPago[forma[dto.formaPago]]) {
        throw new BadRequestException(`Esta farmacia no acepta pagos con ${forma[dto.formaPago]}`);
      }
      const pedir =
        dto.formaPago === 'TARJETA' ? ajustes.autorizacionTarjeta : dto.formaPago === 'TRANSFERENCIA' ? ajustes.referenciaTransferencia : 'NO';
      const referenciaPago = pedir === 'NO' ? null : dto.referencia;
      if (pedir === 'OBLIGATORIO' && !referenciaPago) {
        throw new BadRequestException(
          dto.formaPago === 'TARJETA'
            ? 'Escribe el número de autorización que viene en el voucher'
            : 'Escribe la referencia o clave de rastreo de la transferencia',
        );
      }

      let efectivoRecibido: string | null = null;
      let cambio: string | null = null;
      if (dto.formaPago === 'EFECTIVO') {
        if (dto.efectivoRecibido == null) throw new BadRequestException('Escribe con cuánto pagan');
        const recibido = aCentavos(dto.efectivoRecibido);
        if (recibido < totalCentavos) throw new BadRequestException('El efectivo recibido no alcanza para el total');
        efectivoRecibido = aPesos(recibido);
        cambio = aPesos(recibido - totalCentavos);
      }

      const [{ folio }] = await tx
        .update(farmacias)
        .set({ ultimoFolio: sql`${farmacias.ultimoFolio} + 1` })
        .where(eq(farmacias.id, farmaciaId))
        .returning({ folio: farmacias.ultimoFolio });

      const [venta] = await tx
        .insert(ventas)
        .values({
          farmaciaId,
          folio,
          turnoId: turno.id,
          usuarioId: user.id,
          total: aPesos(totalCentavos),
          formaPago: dto.formaPago,
          efectivoRecibido,
          cambio,
          referenciaPago,
          recetaId: dto.recetaId,
        })
        .returning({ id: ventas.id });

      for (const { p, cantidad, subtotal } of renglones) {
        await tx.insert(detalleVenta).values({
          ventaId: venta.id,
          productoId: p.id,
          descripcion: descripcionDe(p),
          cantidad,
          precioUnitario: p.precio,
          subtotal: aPesos(subtotal),
          // Lo que costó la pieza en ese momento, para la ganancia del gerente.
          costoUnitario: p.costo,
        });
        const [actualizado] = await tx
          .update(productos)
          .set({ existencia: sql`${productos.existencia} - ${cantidad}` })
          .where(eq(productos.id, p.id))
          .returning({ existencia: productos.existencia });
        await descontarVenta(tx, p.id, p.existencia, cantidad, venta.id);
        await tx.insert(movimientosInventario).values({
          farmaciaId,
          productoId: p.id,
          tipo: 'VENTA',
          cantidad: -cantidad,
          existenciaDespues: actualizado.existencia,
          motivo: `Venta folio ${folio}`,
          ventaId: venta.id,
          usuarioId: user.id,
        });
      }

      const piezas = renglones.reduce((n, r) => n + r.cantidad, 0);
      await anotar(tx, { id: user.id, farmaciaId }, {
        tipo: 'VENTA',
        descripcion: `Cobró la venta ${folio} por ${pesos(aPesos(totalCentavos))} ${textoFormaPago(dto.formaPago)}${referenciaPago ? ` (${dto.formaPago === 'TARJETA' ? 'autorización' : 'referencia'} ${referenciaPago})` : ''} (${piezasTexto(piezas)})`,
        monto: aPesos(totalCentavos),
        ventaId: venta.id,
      });

      if (antibioticos.length > 0) {
        // Un número del libro por receta; el cajero lo anota en la receta.
        const [{ numero }] = await tx
          .update(farmacias)
          .set({ ultimoRegistroAntibiotico: sql`${farmacias.ultimoRegistroAntibiotico} + 1` })
          .where(eq(farmacias.id, farmaciaId))
          .returning({ numero: farmacias.ultimoRegistroAntibiotico });
        for (const { p, cantidad } of antibioticos) {
          await tx.insert(registroAntibioticos).values({
            farmaciaId,
            ventaId: venta.id,
            productoId: p.id,
            cantidad,
            numero,
            medicoNombre: datosReceta!.medicoNombre,
            medicoCedula: datosReceta!.medicoCedula,
            medicoDomicilio: datosReceta!.retenida ? null : datosReceta!.medicoDomicilio,
            fechaReceta: datosReceta!.fechaReceta,
            recetaRetenida: datosReceta!.retenida,
          });
        }
      }
      return venta.id;
    });

    return this.detalle(user, ventaId);
  }

  /** Todo lo que lleva el ticket. */
  async detalle(user: SessionUser, ventaId: string) {
    const farmaciaId = farmaciaDe(user);
    const [venta] = await this.db
      .select({
        id: ventas.id,
        folio: ventas.folio,
        creadoEn: ventas.creadoEn,
        total: ventas.total,
        formaPago: ventas.formaPago,
        efectivoRecibido: ventas.efectivoRecibido,
        cambio: ventas.cambio,
        referenciaPago: ventas.referenciaPago,
        estado: ventas.estado,
        motivoCancelacion: ventas.motivoCancelacion,
        cajero: usuarios.nombre,
        recetaFolio: recetas.folio,
        farmacia: {
          id: farmacias.id,
          nombre: farmacias.nombre,
          direccion: farmacias.direccion,
          telefono: farmacias.telefono,
          logoActualizadoEn: farmacias.logoActualizadoEn,
        },
      })
      .from(ventas)
      .innerJoin(usuarios, eq(usuarios.id, ventas.usuarioId))
      .innerJoin(farmacias, eq(farmacias.id, ventas.farmaciaId))
      .leftJoin(recetas, eq(recetas.id, ventas.recetaId))
      .where(and(eq(ventas.id, ventaId), eq(ventas.farmaciaId, farmaciaId)))
      .limit(1);
    if (!venta) throw new NotFoundException('No existe esa venta en tu farmacia');
    const items = await this.db
      .select({
        descripcion: detalleVenta.descripcion,
        cantidad: detalleVenta.cantidad,
        precioUnitario: detalleVenta.precioUnitario,
        subtotal: detalleVenta.subtotal,
      })
      .from(detalleVenta)
      .where(eq(detalleVenta.ventaId, ventaId))
      .orderBy(asc(detalleVenta.descripcion));
    // Número del libro de antibióticos y qué se hizo con la receta, si la venta llevó antibióticos.
    const [antibioticos] = await this.db
      .select({ numero: registroAntibioticos.numero, retenida: registroAntibioticos.recetaRetenida })
      .from(registroAntibioticos)
      .where(eq(registroAntibioticos.ventaId, ventaId))
      .limit(1);
    const { logoActualizadoEn, ...farmacia } = venta.farmacia;
    return {
      ...venta,
      farmacia: { ...farmacia, logoVersion: versionLogo(logoActualizadoEn) },
      items,
      antibioticos: antibioticos ?? null,
      pieTicket: (await ajustesDe(this.db, farmaciaId)).pieTicket,
    };
  }

  // ---------- Recetas del consultorio ----------

  /** Datos de una receta que la caja necesita para el libro de antibióticos. */
  private async recetaDeFarmacia(tx: Database | Tx, farmaciaId: string, recetaId: string) {
    const [receta] = await tx
      .select({
        id: recetas.id,
        folio: recetas.folio,
        version: recetas.version,
        medicoNombre: usuarios.nombre,
        medicoCedula: usuarios.cedula,
        medicoDomicilio: domicilioDoctor,
        fechaReceta: sql<string>`(${recetas.actualizadaEn} at time zone ${ZONA_HORARIA})::date::text`,
      })
      .from(recetas)
      .innerJoin(consultas, eq(consultas.id, recetas.consultaId))
      .innerJoin(usuarios, eq(usuarios.id, consultas.doctorId))
      .innerJoin(farmacias, eq(farmacias.id, recetas.farmaciaId))
      .where(and(eq(recetas.id, recetaId), eq(recetas.farmaciaId, farmaciaId)));
    return receta ?? null;
  }

  /** Un doctor de la farmacia con los datos que pide el libro de antibióticos. */
  private async doctorDeFarmacia(tx: Database | Tx, farmaciaId: string, doctorId: string) {
    const [doctor] = await tx
      .select({ nombre: usuarios.nombre, cedula: usuarios.cedula, domicilio: domicilioDoctor })
      .from(usuarios)
      .innerJoin(farmacias, eq(farmacias.id, usuarios.farmaciaId))
      .where(and(eq(usuarios.id, doctorId), eq(usuarios.farmaciaId, farmaciaId), eq(usuarios.rol, 'DOCTOR')));
    return doctor ?? null;
  }

  /**
   * Médicos para elegir en la caja al vender un antibiótico: los doctores de la farmacia
   * y los de fuera que ya se anotaron en el libro durante el último año.
   */
  async medicos(user: SessionUser) {
    const farmaciaId = farmaciaDe(user);
    const deLaFarmacia = await this.db
      .select({ id: usuarios.id, nombre: usuarios.nombre, cedula: usuarios.cedula, domicilio: domicilioDoctor })
      .from(usuarios)
      .innerJoin(farmacias, eq(farmacias.id, usuarios.farmaciaId))
      .where(
        and(
          eq(usuarios.farmaciaId, farmaciaId),
          eq(usuarios.rol, 'DOCTOR'),
          eq(usuarios.activo, true),
          isNotNull(usuarios.cedula),
        ),
      )
      .orderBy(asc(usuarios.nombre));

    const r = registroAntibioticos;
    const usados = await this.db
      .select({
        cedula: r.medicoCedula,
        // Si el nombre o el domicilio se escribieron distinto, vale lo más reciente.
        nombre: sql<string>`(array_agg(${r.medicoNombre} order by ${r.creadoEn} desc))[1]`,
        domicilio: sql<string | null>`(array_agg(${r.medicoDomicilio} order by ${r.creadoEn} desc) filter (where ${r.medicoDomicilio} is not null))[1]`,
      })
      .from(r)
      .where(and(eq(r.farmaciaId, farmaciaId), sql`${r.creadoEn} > now() - interval '1 year'`))
      .groupBy(r.medicoCedula)
      .orderBy(desc(sql`max(${r.creadoEn})`))
      .limit(80);

    const propias = new Set(deLaFarmacia.map((d) => d.cedula));
    const sinTitulo = (n: string) => n.replace(/^(dra?|doctora?)\.?\s+/i, '');
    return {
      deLaFarmacia: deLaFarmacia.map((d) => ({ ...d, cedula: d.cedula! })),
      otros: usados
        .filter((m) => !propias.has(m.cedula))
        .sort((a, b) => sinTitulo(a.nombre).localeCompare(sinTitulo(b.nombre), 'es')),
    };
  }

  /**
   * Receta que el doctor hizo en esta farmacia, buscada por su folio (el código de barras impreso),
   * con lo que hay hoy de cada medicamento para pasarlo al carrito.
   */
  async recetaPorFolio(user: SessionUser, folio: number) {
    const farmaciaId = farmaciaDe(user);
    const [fila] = await this.db
      .select({ id: recetas.id })
      .from(recetas)
      .where(and(eq(recetas.farmaciaId, farmaciaId), eq(recetas.folio, folio)));
    if (!fila) throw new NotFoundException(`No existe la receta con folio ${folio} en tu farmacia`);
    const receta = (await this.recetaDeFarmacia(this.db, farmaciaId, fila.id))!;

    const [datos] = await this.db
      .select({ paciente: pacientes.nombre, items: recetaVersiones.items })
      .from(recetas)
      .innerJoin(consultas, eq(consultas.id, recetas.consultaId))
      .innerJoin(pacientes, eq(pacientes.id, consultas.pacienteId))
      .innerJoin(
        recetaVersiones,
        and(eq(recetaVersiones.recetaId, recetas.id), eq(recetaVersiones.version, recetas.version)),
      )
      .where(eq(recetas.id, receta.id));

    const ids = [...new Set(datos.items.map((i) => i.productoId).filter((x): x is string => !!x))];
    const actuales = ids.length
      ? await this.db
          .select({ ...columnasCaja(), activo: productos.activo })
          .from(productos)
          .where(and(eq(productos.farmaciaId, farmaciaId), inArray(productos.id, ids)))
      : [];
    const surtida = await this.db
      .select({ folio: ventas.folio, creadoEn: ventas.creadoEn })
      .from(ventas)
      .where(and(eq(ventas.recetaId, receta.id), eq(ventas.estado, 'PAGADA')))
      .orderBy(asc(ventas.creadoEn));

    return {
      id: receta.id,
      folio: receta.folio,
      version: receta.version,
      fecha: receta.fechaReceta,
      paciente: datos.paciente,
      medicoNombre: receta.medicoNombre,
      medicoCedula: receta.medicoCedula,
      surtida,
      items: datos.items.map((i) => {
        const p = actuales.find((a) => a.id === i.productoId);
        const { activo, ...producto } = p ?? { activo: false };
        return {
          medicamento: i.medicamento,
          cantidad: i.cantidad,
          // null: no está en el inventario (o ya se desactivó) y no se puede cobrar aquí.
          producto: p && activo ? producto : null,
        };
      }),
    };
  }

  /** Ventas de un día. El cajero ve las suyas; el gerente, las de toda la farmacia. */
  private ventasDelDia(user: SessionUser, dia?: string) {
    const fecha = dia && /^\d{4}-\d{2}-\d{2}$/.test(dia) ? dia : hoy();
    const condiciones = [
      eq(ventas.farmaciaId, farmaciaDe(user)),
      sql`(${ventas.creadoEn} at time zone ${ZONA_HORARIA})::date = ${fecha}::date`,
    ];
    if (user.rol !== 'GERENTE') condiciones.push(eq(ventas.usuarioId, user.id));
    return condiciones;
  }

  listarVentas(user: SessionUser, dia?: string) {
    const condiciones = this.ventasDelDia(user, dia);
    return this.db
      .select({
        id: ventas.id,
        folio: ventas.folio,
        creadoEn: ventas.creadoEn,
        total: ventas.total,
        formaPago: ventas.formaPago,
        referenciaPago: ventas.referenciaPago,
        estado: ventas.estado,
        motivoCancelacion: ventas.motivoCancelacion,
        cajero: usuarios.nombre,
        piezas: sql<number>`(select coalesce(sum(${detalleVenta.cantidad}), 0)::int from ${detalleVenta} where ${detalleVenta.ventaId} = ${ventas.id})`,
      })
      .from(ventas)
      .innerJoin(usuarios, eq(usuarios.id, ventas.usuarioId))
      .where(and(...condiciones))
      .orderBy(desc(ventas.folio));
  }

  /** Lo que más se vendió en el día (en piezas), sin contar ventas canceladas. */
  masVendidos(user: SessionUser, dia?: string) {
    const piezas = sql<number>`sum(${detalleVenta.cantidad})::int`;
    return this.db
      .select({ productoId: detalleVenta.productoId, nombre: sql<string>`min(${detalleVenta.descripcion})`, piezas })
      .from(detalleVenta)
      .innerJoin(ventas, eq(ventas.id, detalleVenta.ventaId))
      .where(and(...this.ventasDelDia(user, dia), eq(ventas.estado, 'PAGADA')))
      .groupBy(detalleVenta.productoId)
      .orderBy(desc(piezas), sql`min(${detalleVenta.descripcion})`)
      .limit(5);
  }

  /**
   * Lo que se quitó de una venta antes de cobrarla (o una venta que se vació sin cobrar).
   * Los nombres y precios se toman de la base, no de lo que mande la pantalla.
   */
  async anotarQuitados(user: SessionUser, dto: QuitadosDto) {
    const farmaciaId = farmaciaDe(user);
    const ids = [...new Set(dto.items.map((i) => i.productoId))];
    const filas = await this.db
      .select({ id: productos.id, nombre: productos.nombre, concentracion: productos.concentracion, presentacion: productos.presentacion, precio: productos.precio })
      .from(productos)
      .where(and(eq(productos.farmaciaId, farmaciaId), inArray(productos.id, ids)));
    const renglones = dto.items
      .map((i) => ({ ...i, p: filas.find((f) => f.id === i.productoId) }))
      .filter((r): r is typeof r & { p: (typeof filas)[number] } => !!r.p);
    if (renglones.length === 0) return { ok: true };
    const centavos = renglones.reduce((s, r) => s + aCentavos(r.p.precio) * r.cantidad, 0);
    const lista = renglones.map((r) => `${r.cantidad} de ${nombreProducto(r.p)}`).join(', ');
    await anotar(this.db, { id: user.id, farmaciaId }, dto.motivo === 'VACIADA'
      ? {
          tipo: 'VENTA_VACIADA',
          descripcion: `Vació una venta sin cobrarla (${pesos(aPesos(centavos))}): ${lista}`,
          monto: aPesos(centavos),
        }
      : {
          tipo: 'PRODUCTO_QUITADO',
          descripcion: `Quitó ${lista} (${pesos(aPesos(centavos))}) de una venta antes de cobrarla`,
          monto: aPesos(centavos),
          productoId: renglones.length === 1 ? renglones[0].p.id : null,
        });
    return { ok: true };
  }

  /** Solo el gerente cancela: la venta queda marcada y los productos regresan al inventario. */
  async cancelarVenta(user: SessionUser, ventaId: string, dto: CancelarVentaDto) {
    if (user.rol !== 'GERENTE') throw new ForbiddenException('Solo el gerente puede cancelar ventas');
    const farmaciaId = farmaciaDe(user);
    await this.db.transaction(async (tx) => {
      const [venta] = await tx
        .select()
        .from(ventas)
        .where(and(eq(ventas.id, ventaId), eq(ventas.farmaciaId, farmaciaId)))
        .for('update');
      if (!venta) throw new NotFoundException('No existe esa venta en tu farmacia');
      if (venta.estado === 'CANCELADA') throw new ConflictException('Esa venta ya estaba cancelada');

      await tx
        .update(ventas)
        .set({ estado: 'CANCELADA', canceladaEn: sql`now()`, canceladaPor: user.id, motivoCancelacion: dto.motivo })
        .where(eq(ventas.id, venta.id));

      await regresarVenta(tx, venta.id);
      await anotar(tx, { id: user.id, farmaciaId }, {
        tipo: 'VENTA_CANCELADA',
        descripcion: `Canceló la venta ${venta.folio} de ${pesos(venta.total)}. Motivo: ${dto.motivo}`,
        monto: venta.total,
        ventaId: venta.id,
      });
      const items = await tx.select().from(detalleVenta).where(eq(detalleVenta.ventaId, venta.id));
      for (const item of items) {
        const [actualizado] = await tx
          .update(productos)
          .set({ existencia: sql`${productos.existencia} + ${item.cantidad}` })
          .where(eq(productos.id, item.productoId))
          .returning({ existencia: productos.existencia });
        await tx.insert(movimientosInventario).values({
          farmaciaId,
          productoId: item.productoId,
          tipo: 'CANCELACION',
          cantidad: item.cantidad,
          existenciaDespues: actualizado.existencia,
          motivo: `Cancelación folio ${venta.folio}: ${dto.motivo}`,
          ventaId: venta.id,
          usuarioId: user.id,
        });
      }
    });
    return this.detalle(user, ventaId);
  }
}
