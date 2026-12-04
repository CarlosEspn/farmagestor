import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, gte, ilike, inArray, lte, or, sql, type SQL } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { farmaciaDe } from '../common/dinero.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import { detalleVenta, movimientosInventario, productos, usuarios, ventas } from '../db/schema.js';
import type {
  ActualizarProductoDto,
  AjusteInventarioDto,
  CrearProductoDto,
  EntradaDto,
  Filtro,
} from './inventario.schemas.js';

const ERROR_CODIGO = 'Ese código de barras ya lo tiene otro producto de esta farmacia';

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
      .select()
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
    return lista.map((p) => ({
      ...p,
      vendidos30: porProducto.get(p.id)?.vendidos30 ?? 0,
      vendidos7: porProducto.get(p.id)?.vendidos7 ?? 0,
    }));
  }

  async crear(user: SessionUser, dto: CrearProductoDto) {
    const farmaciaId = farmaciaDe(user);
    try {
      return await this.db.transaction(async (tx) => {
        const [producto] = await tx
          .insert(productos)
          .values({ ...dto, farmaciaId, precio: dto.precio.toFixed(2) })
          .returning();
        if (producto.existencia > 0) {
          await tx.insert(movimientosInventario).values({
            farmaciaId,
            productoId: producto.id,
            tipo: 'ALTA',
            cantidad: producto.existencia,
            existenciaDespues: producto.existencia,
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
    const { precio, ...resto } = dto;
    try {
      const [producto] = await this.db
        .update(productos)
        .set({ ...resto, ...(precio !== undefined ? { precio: precio.toFixed(2) } : {}) })
        .where(this.deSuFarmacia(user, id))
        .returning();
      if (!producto) throw new NotFoundException('No existe ese producto en tu farmacia');
      return producto;
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ERROR_CODIGO);
      throw error;
    }
  }

  /** Llegó mercancía: suma a la existencia. */
  entrada(user: SessionUser, id: string, dto: EntradaDto) {
    return this.db.transaction(async (tx) => {
      const [producto] = await tx
        .update(productos)
        .set({ existencia: sql`${productos.existencia} + ${dto.cantidad}` })
        .where(this.deSuFarmacia(user, id))
        .returning();
      if (!producto) throw new NotFoundException('No existe ese producto en tu farmacia');
      await tx.insert(movimientosInventario).values({
        farmaciaId: producto.farmaciaId,
        productoId: producto.id,
        tipo: 'ENTRADA',
        cantidad: dto.cantidad,
        existenciaDespues: producto.existencia,
        motivo: dto.motivo,
        usuarioId: user.id,
      });
      return producto;
    });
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
        motivo: movimientosInventario.motivo,
        usuario: usuarios.nombre,
        creadoEn: movimientosInventario.creadoEn,
      })
      .from(movimientosInventario)
      .leftJoin(usuarios, eq(usuarios.id, movimientosInventario.usuarioId))
      .where(eq(movimientosInventario.productoId, id))
      .orderBy(desc(movimientosInventario.creadoEn))
      .limit(50);
  }

  private deSuFarmacia(user: SessionUser, id: string) {
    return and(eq(productos.id, id), eq(productos.farmaciaId, farmaciaDe(user)));
  }
}
