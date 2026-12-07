import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, getTableColumns, gt, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { anotar, nombreProducto, pesos } from '../bitacora/bitacora.js';
import { aCentavos, aPesos, farmaciaDe } from '../common/dinero.js';
import { ajustesDe } from '../configuracion/ajustes.js';
import { enRango, rango } from '../common/rango.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import {
  detalleVenta,
  lotes,
  movimientosInventario,
  pedidoDetalle,
  pedidos,
  proveedores,
  productos,
  registroAntibioticos,
  usuarios,
  ventas,
} from '../db/schema.js';
import { hoy, sumarMeses } from '../suscripcion/fechas.js';
import type {
  ActualizarProductoDto,
  AjusteInventarioDto,
  AnotarLoteDto,
  BajaLoteDto,
  CorregirLoteDto,
  CrearProductoDto,
  EntradaDto,
  Filtro,
} from './inventario.schemas.js';
import { finDeMes, mesActual, recortarLotes, sinCaducidad, type Tx } from './lotes.js';

/** "2027-03-31" → "03/2027", como viene impreso en la caja. */
const mesImpreso = (fecha: string) => `${fecha.slice(5, 7)}/${fecha.slice(0, 4)}`;

const ERROR_CODIGO = 'Ese código de barras ya lo tiene otro producto de esta farmacia';

/**
 * Costo promedio por pieza al llegar mercancía con otro costo: lo que valía lo que había más lo que llegó,
 * entre todas las piezas. Si no había costo o no quedaba nada, vale el de la compra.
 */
export function costoPromedio(costoActual: string | null, existencia: number, cantidad: number, costoCompra: number) {
  if (costoActual === null || existencia <= 0) return costoCompra.toFixed(2);
  const totalCentavos = aCentavos(costoActual) * existencia + aCentavos(costoCompra) * cantidad;
  return aPesos(Math.round(totalCentavos / (existencia + cantidad)));
}

/**
 * La primera vez que un producto tiene costo, sus ventas anteriores (que no tenían) toman ese costo,
 * para que la ganancia de esos días no salga incompleta.
 */
async function completarCostosPasados(tx: Tx, productoId: string, costo: string) {
  await tx
    .update(detalleVenta)
    .set({ costoUnitario: costo })
    .where(and(eq(detalleVenta.productoId, productoId), isNull(detalleVenta.costoUnitario)));
}

/** Lo que hace falta para sumar mercancía a un producto. */
export interface DatosEntrada {
  cantidad: number;
  costo: number | null;
  caducidad?: string | null;
  sinCaducidad: boolean;
  lote: string | null;
  motivo: string | null;
  proveedorId?: string | null;
  pedidoId?: string | null;
  ubicacion?: { estante?: string | null; nivel?: number | null; espacio?: number | null };
  /** Lo que se agrega al renglón del historial (" de Nadro"); null = no se anota renglón para este producto. */
  historial: string | null;
}

/** La caducidad no puede haber pasado ni estar a más de 15 años. */
export function validarCaducidad(caducidad: string | null | undefined, sinCaducidad: boolean) {
  if (sinCaducidad || !caducidad) return;
  if (caducidad < mesActual()) throw new BadRequestException('Esa caducidad ya pasó; revisa el mes y el año');
  if (caducidad > sumarMeses(hoy(), 12 * 15).slice(0, 7)) {
    throw new BadRequestException('Revisa el año de caducidad: es demasiado lejano');
  }
}

/** Un proveedor activo de la farmacia, o error. */
export async function proveedorDe(tx: Database | Tx, farmaciaId: string, id: string) {
  const [proveedor] = await tx
    .select({ id: proveedores.id, nombre: proveedores.nombre })
    .from(proveedores)
    .where(and(eq(proveedores.id, id), eq(proveedores.farmaciaId, farmaciaId), eq(proveedores.activo, true)));
  if (!proveedor) throw new BadRequestException('Ese proveedor no es de tu farmacia');
  return proveedor;
}

/** Texto de búsqueda seguro para ILIKE (los % y _ del usuario se toman literal). */
export const patronBusqueda = (texto: string) => `%${texto.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

@Injectable()
export class InventarioService {
  constructor(@Inject(DB) private readonly db: Database) {}

  listar(user: SessionUser, filtro: Filtro, buscar?: string) {
    const condiciones: SQL[] = [eq(productos.farmaciaId, farmaciaDe(user))];
    if (filtro === 'inactivos') condiciones.push(eq(productos.activo, false));
    else condiciones.push(eq(productos.activo, true));
    if (filtro === 'reabastecer') condiciones.push(lte(productos.existencia, productos.stockMinimo));
    if (filtro === 'sincosto') condiciones.push(isNull(productos.costo));
    if (buscar?.trim()) {
      const patron = patronBusqueda(buscar.trim());
      condiciones.push(
        or(
          ilike(productos.nombre, patron),
          ilike(productos.sustanciaActiva, patron),
          ilike(productos.codigoBarras, patron),
          ilike(productos.categoria, patron),
        )!,
      );
    }
    const orden =
      filtro === 'reabastecer'
        ? [asc(sql`${productos.existencia} - ${productos.stockMinimo}`), asc(productos.nombre)]
        : [asc(productos.nombre)];
    return this.db
      .select({
        ...getTableColumns(productos),
        // Lo que caduca primero de lo que queda, y cuántas piezas ya caducaron.
        // "productos"."id" va escrito completo: dentro de la subconsulta, "id" solo sería el del lote.
        proximaCaducidad: sql<string | null>`(select min(l.caduca)::text from lotes l where l.producto_id = "productos"."id" and l.existencia > 0)`,
        caducadas: sql<number>`(select coalesce(sum(l.existencia), 0)::int from lotes l where l.producto_id = "productos"."id" and l.existencia > 0 and l.caduca < ${hoy()}::date)`,
      })
      .from(productos)
      .where(and(...condiciones))
      .orderBy(...orden);
  }

  /**
   * Lo que está en su mínimo o abajo, con las piezas vendidas en los últimos 30 y 7 días
   * (solo ventas cobradas; las canceladas no cuentan). Con eso la pantalla calcula la recomendación.
   */
  async reabastecer(user: SessionUser) {
    const farmaciaId = farmaciaDe(user);
    const lista = await this.listar(user, 'reabastecer');
    if (lista.length === 0) return [];
    const vendidos = await this.db
      .select({
        productoId: detalleVenta.productoId,
        vendidos30: sql<number>`coalesce(sum(${detalleVenta.cantidad}), 0)::int`,
        vendidos7: sql<number>`coalesce(sum(${detalleVenta.cantidad}) filter (where ${ventas.creadoEn} >= now() - interval '7 days'), 0)::int`,
      })
      .from(detalleVenta)
      .innerJoin(ventas, eq(ventas.id, detalleVenta.ventaId))
      .where(
        and(
          eq(ventas.farmaciaId, farmaciaId),
          eq(ventas.estado, 'PAGADA'),
          gte(ventas.creadoEn, sql`now() - interval '30 days'`),
          inArray(
            detalleVenta.productoId,
            lista.map((p) => p.id),
          ),
        ),
      )
      .groupBy(detalleVenta.productoId);
    const porProducto = new Map(vendidos.map((v) => [v.productoId, v]));

    // Lo que ya está pedido y no ha llegado, para no volverlo a pedir.
    const pedidosPendientes = await this.db
      .select({
        productoId: pedidoDetalle.productoId,
        id: pedidos.id,
        folio: pedidos.folio,
        cantidad: pedidoDetalle.cantidad,
        proveedor: proveedores.nombre,
      })
      .from(pedidoDetalle)
      .innerJoin(pedidos, eq(pedidos.id, pedidoDetalle.pedidoId))
      .innerJoin(proveedores, eq(proveedores.id, pedidos.proveedorId))
      .where(
        and(
          eq(pedidos.farmaciaId, farmaciaId),
          eq(pedidos.estado, 'PENDIENTE'),
          inArray(
            pedidoDetalle.productoId,
            lista.map((p) => p.id),
          ),
        ),
      )
      .orderBy(desc(pedidos.creadoEn));
    const pedido = new Map<string, { id: string; folio: number; cantidad: number; proveedor: string }>();
    for (const { productoId, ...p } of pedidosPendientes) if (!pedido.has(productoId)) pedido.set(productoId, p);

    return lista.map((p) => ({
      ...p,
      vendidos30: porProducto.get(p.id)?.vendidos30 ?? 0,
      vendidos7: porProducto.get(p.id)?.vendidos7 ?? 0,
      pedido: pedido.get(p.id) ?? null,
    }));
  }

  async crear(user: SessionUser, dto: CrearProductoDto) {
    const farmaciaId = farmaciaDe(user);
    try {
      return await this.db.transaction(async (tx) => {
        const { caducidad, lote, costo, ...datos } = dto;
        const [producto] = await tx
          .insert(productos)
          .values({ ...datos, farmaciaId, precio: dto.precio.toFixed(2), costo: costo === null ? null : costo.toFixed(2) })
          .returning();
        if (producto.existencia > 0 && caducidad) {
          await tx.insert(lotes).values({
            farmaciaId,
            productoId: producto.id,
            numero: lote,
            caduca: finDeMes(caducidad),
            existencia: producto.existencia,
            recibido: producto.existencia,
          });
        }
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'PRODUCTO_NUEVO',
          descripcion: `Dio de alta ${nombreProducto(producto)}${producto.existencia > 0 ? ` con ${producto.existencia} piezas` : ''}, a ${pesos(producto.precio)}${producto.costo !== null ? ` (le cuesta ${pesos(producto.costo)})` : ''}`,
          productoId: producto.id,
        });
        if (producto.existencia > 0) {
          await tx.insert(movimientosInventario).values({
            farmaciaId,
            productoId: producto.id,
            tipo: 'ALTA',
            cantidad: producto.existencia,
            existenciaDespues: producto.existencia,
            costoUnitario: producto.costo,
            motivo: 'Existencia inicial',
            usuarioId: user.id,
          });
        }
        return producto;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ERROR_CODIGO);
      throw error;
    }
  }

  async actualizar(user: SessionUser, id: string, dto: ActualizarProductoDto) {
    const { precio, costo, ...resto } = dto;
    try {
      return await this.db.transaction(async (tx) => {
        const [antes] = await tx.select().from(productos).where(this.deSuFarmacia(user, id)).for('update');
        if (!antes) throw new NotFoundException('No existe ese producto en tu farmacia');
        const [producto] = await tx
          .update(productos)
          .set({
            ...resto,
            ...(precio !== undefined ? { precio: precio.toFixed(2) } : {}),
            ...(costo !== undefined ? { costo: costo.toFixed(2) } : {}),
          })
          .where(eq(productos.id, id))
          .returning();
        if (antes.costo === null && producto.costo !== null) await completarCostosPasados(tx, producto.id, producto.costo);
        const quien = { id: user.id, farmaciaId: producto.farmaciaId };
        if (antes.activo !== producto.activo) {
          await anotar(tx, quien, {
            tipo: producto.activo ? 'PRODUCTO_ACTIVADO' : 'PRODUCTO_DESACTIVADO',
            descripcion: `${producto.activo ? 'Volvió a activar' : 'Desactivó'} ${nombreProducto(producto)}`,
            productoId: producto.id,
          });
        }
        const cambios = cambiosProducto(antes, producto);
        if (cambios.length > 0) {
          await anotar(tx, quien, {
            tipo: 'PRODUCTO_EDITADO',
            descripcion: `Cambió ${nombreProducto(antes)}: ${cambios.join('; ')}`,
            productoId: producto.id,
          });
        }
        return producto;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ERROR_CODIGO);
      throw error;
    }
  }

  /** Llegó mercancía: suma a la existencia, guarda su lote y caducidad, y dónde se acomodó. */
  entrada(user: SessionUser, id: string, dto: EntradaDto) {
    validarCaducidad(dto.caducidad, dto.sinCaducidad);
    return this.db.transaction(async (tx) => {
      const proveedor = dto.proveedorId ? await proveedorDe(tx, farmaciaDe(user), dto.proveedorId) : null;
      return this.registrarEntrada(tx, user, id, {
        ...dto,
        proveedorId: proveedor?.id ?? null,
        ubicacion: {
          ...(dto.estante !== undefined ? { estante: dto.estante } : {}),
          ...(dto.nivel !== undefined ? { nivel: dto.nivel } : {}),
          ...(dto.espacio !== undefined ? { espacio: dto.espacio } : {}),
        },
        historial: proveedor ? ` de ${proveedor.nombre}` : '',
      });
    });
  }

  /**
   * Suma mercancía a un producto: existencia, costo promedio, lote y caducidad, y su movimiento.
   * La usan la entrada suelta y la recepción de un pedido (que anota un solo renglón en el historial por todo
   * el pedido, por eso `historial` puede ser null).
   */
  async registrarEntrada(tx: Tx, user: SessionUser, id: string, d: DatosEntrada) {
    const [antes] = await tx.select().from(productos).where(this.deSuFarmacia(user, id)).for('update');
    if (!antes) throw new NotFoundException('No existe ese producto en tu farmacia');
    const costo = d.costo === null ? antes.costo : costoPromedio(antes.costo, antes.existencia, d.cantidad, d.costo);
    const [producto] = await tx
      .update(productos)
      .set({ existencia: sql`${productos.existencia} + ${d.cantidad}`, costo, ...d.ubicacion })
      .where(eq(productos.id, antes.id))
      .returning();
    if (antes.costo === null && producto.costo !== null) await completarCostosPasados(tx, producto.id, producto.costo);

    let nota = d.motivo;
    if (!d.sinCaducidad && d.caducidad) {
      await this.sumarALote(tx, producto, d.lote, finDeMes(d.caducidad), d.cantidad);
      const detalle = [d.lote && `lote ${d.lote}`, `caduca ${mesImpreso(finDeMes(d.caducidad))}`].filter(Boolean).join(', ');
      nota = [d.motivo, detalle].filter(Boolean).join('. ');
    }
    await tx.insert(movimientosInventario).values({
      farmaciaId: producto.farmaciaId,
      productoId: producto.id,
      tipo: 'ENTRADA',
      cantidad: d.cantidad,
      existenciaDespues: producto.existencia,
      costoUnitario: d.costo === null ? null : d.costo.toFixed(2),
      motivo: nota,
      proveedorId: d.proveedorId ?? null,
      pedidoId: d.pedidoId ?? null,
      usuarioId: user.id,
    });
    if (d.historial !== null) {
      await anotar(tx, { id: user.id, farmaciaId: producto.farmaciaId }, {
        tipo: 'ENTRADA',
        descripcion: `Dio entrada a ${d.cantidad} de ${nombreProducto(producto)}${d.historial}${d.costo !== null ? ` a ${pesos(d.costo)} cada una` : ''}${nota ? ` (${nota})` : ''}. Ahora hay ${producto.existencia}`,
        productoId: producto.id,
      });
    }
    return producto;
  }

  /** Si ya hay un lote con el mismo número y caducidad se suma ahí; si no, se crea. */
  private async sumarALote(
    tx: Tx,
    producto: { id: string; farmaciaId: string },
    numero: string | null,
    caduca: string,
    cantidad: number,
  ) {
    const [mismo] = await tx
      .select()
      .from(lotes)
      .where(
        and(
          eq(lotes.productoId, producto.id),
          eq(lotes.caduca, caduca),
          numero ? eq(lotes.numero, numero) : isNull(lotes.numero),
        ),
      )
      .limit(1)
      .for('update');
    if (mismo) {
      await tx
        .update(lotes)
        .set({ existencia: mismo.existencia + cantidad, recibido: mismo.recibido + cantidad })
        .where(eq(lotes.id, mismo.id));
    } else {
      await tx
        .insert(lotes)
        .values({ farmaciaId: producto.farmaciaId, productoId: producto.id, numero, caduca, existencia: cantidad, recibido: cantidad });
    }
  }

  /** El conteo físico no cuadra: se pone la existencia real y se guarda la diferencia. */
  ajustar(user: SessionUser, id: string, dto: AjusteInventarioDto) {
    return this.db.transaction(async (tx) => {
      const [actual] = await tx
        .select({ existencia: productos.existencia })
        .from(productos)
        .where(this.deSuFarmacia(user, id))
        .for('update');
      if (!actual) throw new NotFoundException('No existe ese producto en tu farmacia');
      const diferencia = dto.existencia - actual.existencia;
      if (diferencia === 0) throw new BadRequestException('La existencia ya es esa; no hay nada que ajustar');

      const [producto] = await tx
        .update(productos)
        .set({ existencia: dto.existencia })
        .where(eq(productos.id, id))
        .returning();
      await tx.insert(movimientosInventario).values({
        farmaciaId: producto.farmaciaId,
        productoId: producto.id,
        tipo: 'AJUSTE',
        cantidad: diferencia,
        existenciaDespues: producto.existencia,
        motivo: dto.motivo,
        usuarioId: user.id,
      });
      await anotar(tx, { id: user.id, farmaciaId: producto.farmaciaId }, {
        tipo: 'AJUSTE',
        descripcion: `Ajustó la existencia de ${nombreProducto(producto)} de ${actual.existencia} a ${producto.existencia}. Motivo: ${dto.motivo}`,
        productoId: producto.id,
      });
      // Si faltaron piezas, los lotes no pueden quedar con más de lo que hay.
      if (diferencia < 0) await recortarLotes(tx, producto.id);
      return producto;
    });
  }

  async movimientos(user: SessionUser, id: string) {
    const [producto] = await this.db
      .select({ id: productos.id })
      .from(productos)
      .where(this.deSuFarmacia(user, id))
      .limit(1);
    if (!producto) throw new NotFoundException('No existe ese producto en tu farmacia');
    return this.db
      .select({
        id: movimientosInventario.id,
        tipo: movimientosInventario.tipo,
        cantidad: movimientosInventario.cantidad,
        existenciaDespues: movimientosInventario.existenciaDespues,
        costoUnitario: movimientosInventario.costoUnitario,
        motivo: movimientosInventario.motivo,
        proveedor: proveedores.nombre,
        usuario: usuarios.nombre,
        creadoEn: movimientosInventario.creadoEn,
      })
      .from(movimientosInventario)
      .leftJoin(usuarios, eq(usuarios.id, movimientosInventario.usuarioId))
      .leftJoin(proveedores, eq(proveedores.id, movimientosInventario.proveedorId))
      .where(eq(movimientosInventario.productoId, id))
      .orderBy(desc(movimientosInventario.creadoEn))
      .limit(50);
  }

  /**
   * Qué productos activos ya están en ese lugar exacto (estante, nivel y espacio), para avisar.
   * No se bloquea: a veces dos productos comparten espacio.
   */
  async enUbicacion(user: SessionUser, estante?: string, nivel?: string, espacio?: string, excluir?: string) {
    const n = Number(nivel);
    const e = Number(espacio);
    if (!estante?.trim() || !Number.isInteger(n) || !Number.isInteger(e)) return [];
    return this.db
      .select({
        id: productos.id,
        nombre: productos.nombre,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
      })
      .from(productos)
      .where(
        and(
          eq(productos.farmaciaId, farmaciaDe(user)),
          eq(productos.activo, true),
          sql`lower(trim(${productos.estante})) = ${estante.trim().toLowerCase()}`,
          eq(productos.nivel, n),
          eq(productos.espacio, e),
          excluir && /^[0-9a-f-]{36}$/i.test(excluir) ? sql`${productos.id} <> ${excluir}` : undefined,
        ),
      )
      .orderBy(asc(productos.nombre))
      .limit(10);
  }

  // ---------- Lotes y caducidades ----------

  /** Los lotes que quedan de un producto y cuántas piezas no tienen caducidad anotada. */
  async lotesDeProducto(user: SessionUser, id: string) {
    const [producto] = await this.db.select().from(productos).where(this.deSuFarmacia(user, id));
    if (!producto) throw new NotFoundException('No existe ese producto en tu farmacia');
    const lista = await this.db
      .select({ id: lotes.id, numero: lotes.numero, caduca: lotes.caduca, existencia: lotes.existencia, recibido: lotes.recibido })
      .from(lotes)
      .where(and(eq(lotes.productoId, id), gt(lotes.existencia, 0)))
      .orderBy(asc(lotes.caduca), asc(lotes.creadoEn));
    return { existencia: producto.existencia, sinCaducidad: await sinCaducidad(this.db, id, producto.existencia), lotes: lista };
  }

  /** Anota la caducidad de piezas que ya estaban (no cambia la existencia). */
  anotarLote(user: SessionUser, id: string, dto: AnotarLoteDto) {
    return this.db.transaction(async (tx) => {
      const [producto] = await tx.select().from(productos).where(this.deSuFarmacia(user, id)).for('update');
      if (!producto) throw new NotFoundException('No existe ese producto en tu farmacia');
      const libres = await sinCaducidad(tx, id, producto.existencia);
      if (dto.cantidad > libres) {
        throw new BadRequestException(
          libres === 0
            ? 'Todas las piezas de este producto ya tienen caducidad anotada'
            : `Solo hay ${libres} ${libres === 1 ? 'pieza' : 'piezas'} sin caducidad anotada`,
        );
      }
      await this.sumarALote(tx, producto, dto.lote, finDeMes(dto.caducidad), dto.cantidad);
      await anotar(tx, { id: user.id, farmaciaId: producto.farmaciaId }, {
        tipo: 'CADUCIDAD_ANOTADA',
        descripcion: `Anotó que ${dto.cantidad} de ${nombreProducto(producto)} caducan en ${mesImpreso(finDeMes(dto.caducidad))}${dto.lote ? ` (lote ${dto.lote})` : ''}`,
        productoId: producto.id,
      });
      return { ok: true };
    });
  }

  private async loteDeSuFarmacia(tx: Tx, user: SessionUser, loteId: string) {
    const [lote] = await tx
      .select()
      .from(lotes)
      .where(and(eq(lotes.id, loteId), eq(lotes.farmaciaId, farmaciaDe(user))))
      .for('update');
    if (!lote) throw new NotFoundException('No existe ese lote en tu farmacia');
    return lote;
  }

  /** Corrige un lote mal capturado: número, caducidad o cuántas piezas son de ese lote. */
  corregirLote(user: SessionUser, loteId: string, dto: CorregirLoteDto) {
    return this.db.transaction(async (tx) => {
      const lote = await this.loteDeSuFarmacia(tx, user, loteId);
      if (dto.existencia !== undefined && dto.existencia > lote.existencia) {
        const [producto] = await tx.select().from(productos).where(eq(productos.id, lote.productoId)).for('update');
        const libres = await sinCaducidad(tx, lote.productoId, producto.existencia);
        if (dto.existencia > lote.existencia + libres) {
          throw new BadRequestException(
            `Ese lote puede tener a lo mucho ${lote.existencia + libres}: las demás piezas ya están en otros lotes`,
          );
        }
      }
      await tx
        .update(lotes)
        .set({
          ...(dto.caducidad !== undefined ? { caduca: finDeMes(dto.caducidad) } : {}),
          ...(dto.lote !== undefined ? { numero: dto.lote } : {}),
          ...(dto.existencia !== undefined ? { existencia: dto.existencia } : {}),
        })
        .where(eq(lotes.id, lote.id));
      const cambios = [
        dto.caducidad !== undefined && finDeMes(dto.caducidad) !== lote.caduca &&
          `caducidad de ${mesImpreso(lote.caduca)} a ${mesImpreso(finDeMes(dto.caducidad))}`,
        dto.lote !== undefined && (dto.lote ?? null) !== lote.numero && `número de lote de ${lote.numero ?? 'sin número'} a ${dto.lote ?? 'sin número'}`,
        dto.existencia !== undefined && dto.existencia !== lote.existencia && `piezas de ${lote.existencia} a ${dto.existencia}`,
      ].filter(Boolean);
      if (cambios.length > 0) {
        const [producto] = await tx.select().from(productos).where(eq(productos.id, lote.productoId));
        await anotar(tx, { id: user.id, farmaciaId: lote.farmaciaId }, {
          tipo: 'LOTE_CORREGIDO',
          descripcion: `Corrigió un lote de ${nombreProducto(producto)}: ${cambios.join('; ')}`,
          productoId: lote.productoId,
        });
      }
      return { ok: true };
    });
  }

  /** Saca piezas de un lote del inventario (caducaron o se dañaron). Queda en el historial como merma. */
  bajaLote(user: SessionUser, loteId: string, dto: BajaLoteDto) {
    return this.db.transaction(async (tx) => {
      const lote = await this.loteDeSuFarmacia(tx, user, loteId);
      if (dto.cantidad > lote.existencia) {
        throw new BadRequestException(`En ese lote solo quedan ${lote.existencia}`);
      }
      await tx.update(lotes).set({ existencia: lote.existencia - dto.cantidad }).where(eq(lotes.id, lote.id));
      const [producto] = await tx
        .update(productos)
        .set({ existencia: sql`${productos.existencia} - ${dto.cantidad}` })
        .where(eq(productos.id, lote.productoId))
        .returning();
      const detalle = [lote.numero && `lote ${lote.numero}`, `caduca ${mesImpreso(lote.caduca)}`].filter(Boolean).join(', ');
      await tx.insert(movimientosInventario).values({
        farmaciaId: producto.farmaciaId,
        productoId: producto.id,
        tipo: 'MERMA',
        cantidad: -dto.cantidad,
        existenciaDespues: producto.existencia,
        motivo: `${dto.motivo} (${detalle})`,
        usuarioId: user.id,
      });
      await anotar(tx, { id: user.id, farmaciaId: producto.farmaciaId }, {
        tipo: 'BAJA',
        descripcion: `Sacó ${dto.cantidad} de ${nombreProducto(producto)} del inventario (${detalle}). Motivo: ${dto.motivo}`,
        productoId: producto.id,
      });
      return producto;
    });
  }

  /** Lotes con piezas que ya caducaron o que caducan dentro de `meses` meses. */
  caducidades(user: SessionUser, meses: number) {
    // Hasta el fin de ese mes: "3 meses" incluye todo lo que caduca en el tercer mes.
    const limite = finDeMes(sumarMeses(hoy(), meses).slice(0, 7));
    return this.db
      .select({
        id: lotes.id,
        numero: lotes.numero,
        caduca: lotes.caduca,
        existencia: lotes.existencia,
        caducado: sql<boolean>`${lotes.caduca} < ${hoy()}::date`,
        producto: {
          id: productos.id,
          nombre: productos.nombre,
          concentracion: productos.concentracion,
          presentacion: productos.presentacion,
          estante: productos.estante,
          nivel: productos.nivel,
          espacio: productos.espacio,
          activo: productos.activo,
        },
      })
      .from(lotes)
      .innerJoin(productos, eq(productos.id, lotes.productoId))
      .where(and(eq(lotes.farmaciaId, farmaciaDe(user)), gt(lotes.existencia, 0), lte(lotes.caduca, limite)))
      .orderBy(asc(lotes.caduca), asc(productos.nombre));
  }

  /** Para el aviso del Inicio: cuántos lotes ya caducaron y cuántos caducan en los próximos 3 meses. */
  async resumenCaducidades(user: SessionUser) {
    // "Por caducar" = dentro de los meses de aviso que eligió la farmacia (3 si no ha elegido).
    const { mesesCaducidad } = await ajustesDe(this.db, farmaciaDe(user));
    const limite = finDeMes(sumarMeses(hoy(), mesesCaducidad).slice(0, 7));
    const [r] = await this.db
      .select({
        caducados: sql<number>`count(*) filter (where ${lotes.caduca} < ${hoy()}::date)::int`,
        piezasCaducadas: sql<number>`coalesce(sum(${lotes.existencia}) filter (where ${lotes.caduca} < ${hoy()}::date), 0)::int`,
        porCaducar: sql<number>`count(*) filter (where ${lotes.caduca} >= ${hoy()}::date and ${lotes.caduca} <= ${limite}::date)::int`,
      })
      .from(lotes)
      .where(and(eq(lotes.farmaciaId, farmaciaDe(user)), gt(lotes.existencia, 0)));
    return { ...r, mesesCaducidad };
  }

  /**
   * Libro de control de antibióticos: lo que entró, se vendió (con los datos de la receta), regresó por
   * cancelación, se ajustó o se dio de baja, con la existencia que quedó después de cada movimiento.
   */
  async libroAntibioticos(user: SessionUser, f: { desde?: string; hasta?: string; productoId?: string; tipo?: string }) {
    const farmaciaId = farmaciaDe(user);
    const r = rango(f.desde, f.hasta);
    const antibioticos = await this.db
      .select({
        id: productos.id,
        nombre: productos.nombre,
        sustanciaActiva: productos.sustanciaActiva,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
        existencia: productos.existencia,
        activo: productos.activo,
      })
      .from(productos)
      .where(and(eq(productos.farmaciaId, farmaciaId), eq(productos.esAntibiotico, true)))
      .orderBy(asc(productos.nombre));

    const condiciones: SQL[] = [
      eq(movimientosInventario.farmaciaId, farmaciaId),
      eq(productos.esAntibiotico, true),
      enRango(movimientosInventario.creadoEn, r),
    ];
    if (f.productoId && antibioticos.some((a) => a.id === f.productoId)) {
      condiciones.push(eq(movimientosInventario.productoId, f.productoId));
    }
    const TIPOS = {
      entradas: ['ALTA', 'ENTRADA'],
      ventas: ['VENTA', 'CANCELACION'],
      bajas: ['MERMA', 'AJUSTE'],
    } as const;
    const tipos = f.tipo && f.tipo in TIPOS ? TIPOS[f.tipo as keyof typeof TIPOS] : null;
    if (tipos) condiciones.push(inArray(movimientosInventario.tipo, [...tipos]));

    const LIMITE = 2000;
    const movimientos = await this.db
      .select({
        id: movimientosInventario.id,
        fecha: movimientosInventario.creadoEn,
        tipo: movimientosInventario.tipo,
        cantidad: movimientosInventario.cantidad,
        existenciaDespues: movimientosInventario.existenciaDespues,
        motivo: movimientosInventario.motivo,
        productoId: productos.id,
        nombre: productos.nombre,
        sustanciaActiva: productos.sustanciaActiva,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
        usuario: usuarios.nombre,
        ventaId: movimientosInventario.ventaId,
        ventaFolio: ventas.folio,
        numero: registroAntibioticos.numero,
        medicoNombre: registroAntibioticos.medicoNombre,
        medicoCedula: registroAntibioticos.medicoCedula,
        medicoDomicilio: registroAntibioticos.medicoDomicilio,
        fechaReceta: registroAntibioticos.fechaReceta,
        recetaRetenida: registroAntibioticos.recetaRetenida,
      })
      .from(movimientosInventario)
      .innerJoin(productos, eq(productos.id, movimientosInventario.productoId))
      .leftJoin(usuarios, eq(usuarios.id, movimientosInventario.usuarioId))
      .leftJoin(ventas, eq(ventas.id, movimientosInventario.ventaId))
      .leftJoin(
        registroAntibioticos,
        and(
          eq(registroAntibioticos.ventaId, movimientosInventario.ventaId),
          eq(registroAntibioticos.productoId, movimientosInventario.productoId),
        ),
      )
      .where(and(...condiciones))
      .orderBy(asc(movimientosInventario.creadoEn), asc(movimientosInventario.id))
      .limit(LIMITE + 1);

    return { ...r, antibioticos, movimientos: movimientos.slice(0, LIMITE), mas: movimientos.length > LIMITE };
  }

  /** Números para el menú y las pestañas del inventario. */
  async contadores(user: SessionUser) {
    const [p] = await this.db
      .select({
        activos: sql<number>`count(*) filter (where ${productos.activo})::int`,
        reabastecer: sql<number>`count(*) filter (where ${productos.activo} and ${productos.existencia} <= ${productos.stockMinimo})::int`,
        inactivos: sql<number>`count(*) filter (where not ${productos.activo})::int`,
        sinCosto: sql<number>`count(*) filter (where ${productos.activo} and ${productos.costo} is null)::int`,
      })
      .from(productos)
      .where(eq(productos.farmaciaId, farmaciaDe(user)));
    const [{ pedidosPorLlegar }] = await this.db
      .select({ pedidosPorLlegar: sql<number>`count(*)::int` })
      .from(pedidos)
      .where(and(eq(pedidos.farmaciaId, farmaciaDe(user)), eq(pedidos.estado, 'PENDIENTE')));
    return { ...p, pedidosPorLlegar, ...(await this.resumenCaducidades(user)) };
  }

  private deSuFarmacia(user: SessionUser, id: string) {
    return and(eq(productos.id, id), eq(productos.farmaciaId, farmaciaDe(user)));
  }
}

type FilaProducto = typeof productos.$inferSelect;

const lugar = (p: Pick<FilaProducto, 'estante' | 'nivel' | 'espacio'>) =>
  [p.estante && `estante ${p.estante}`, p.nivel && `nivel ${p.nivel}`, p.espacio && `espacio ${p.espacio}`]
    .filter(Boolean)
    .join(', ') || 'sin ubicación';

/** "precio de $45.00 a $48.00", "mínimo de 5 a 8"… para el historial. */
function cambiosProducto(antes: FilaProducto, despues: FilaProducto): string[] {
  const texto = (campo: string, a: string | null, d: string | null) =>
    (a ?? '') !== (d ?? '') ? `${campo} de "${a || 'vacío'}" a "${d || 'vacío'}"` : null;
  const cambios = [
    texto('nombre', antes.nombre, despues.nombre),
    texto('sustancia', antes.sustanciaActiva, despues.sustanciaActiva),
    texto('concentración', antes.concentracion, despues.concentracion),
    texto('presentación', antes.presentacion, despues.presentacion),
    texto('categoría', antes.categoria, despues.categoria),
    texto('código de barras', antes.codigoBarras, despues.codigoBarras),
    Number(antes.precio) !== Number(despues.precio) && `precio de ${pesos(antes.precio)} a ${pesos(despues.precio)}`,
    antes.costo !== despues.costo &&
      `costo de ${antes.costo === null ? 'sin anotar' : pesos(antes.costo)} a ${despues.costo === null ? 'sin anotar' : pesos(despues.costo)}`,
    antes.stockMinimo !== despues.stockMinimo && `mínimo de ${antes.stockMinimo} a ${despues.stockMinimo}`,
    antes.esAntibiotico !== despues.esAntibiotico && (despues.esAntibiotico ? 'ahora es antibiótico' : 'ya no es antibiótico'),
    antes.requiereReceta !== despues.requiereReceta && (despues.requiereReceta ? 'ahora pide receta' : 'ya no pide receta'),
    lugar(antes) !== lugar(despues) && `ubicación de ${lugar(antes)} a ${lugar(despues)}`,
  ];
  return cambios.filter((c): c is string => !!c);
}
