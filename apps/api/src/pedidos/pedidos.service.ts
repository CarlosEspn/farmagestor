import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, desc, eq, inArray, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { SessionUser } from '../auth/session.js';
import { anotar, pesos, piezasTexto } from '../bitacora/bitacora.js';
import { aCentavos, aPesos, farmaciaDe } from '../common/dinero.js';
import { DB, isUniqueViolation, type Database } from '../db/db.module.js';
import { farmacias, pedidoDetalle, pedidos, productos, proveedores, usuarios } from '../db/schema.js';
import { InventarioService, proveedorDe, validarCaducidad } from '../inventario/inventario.service.js';
import type { Tx } from '../inventario/lotes.js';
import type {
  ActualizarPedidoDto,
  ActualizarProveedorDto,
  CrearPedidoDto,
  CrearProveedorDto,
  RecibirPedidoDto,
} from './pedidos.schemas.js';
import { ESTADOS_PEDIDO } from './pedidos.schemas.js';

const ERROR_NOMBRE = 'Ya tienes un proveedor con ese nombre';
const productosTexto = (n: number) => `${n} ${n === 1 ? 'producto' : 'productos'}`;

@Injectable()
export class PedidosService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(InventarioService) private readonly inventario: InventarioService,
  ) {}

  // ---------- Proveedores ----------

  /** Los activos primero; con `todos`, también los dados de baja. */
  listarProveedores(user: SessionUser, todos: boolean) {
    const farmaciaId = farmaciaDe(user);
    return this.db
      .select({
        id: proveedores.id,
        nombre: proveedores.nombre,
        telefono: proveedores.telefono,
        agente: proveedores.agente,
        diasVisita: proveedores.diasVisita,
        rfc: proveedores.rfc,
        direccion: proveedores.direccion,
        activo: proveedores.activo,
        pendientes: sql<number>`(select count(*)::int from pedidos p where p.proveedor_id = "proveedores"."id" and p.estado = 'PENDIENTE')`,
      })
      .from(proveedores)
      .where(todos ? eq(proveedores.farmaciaId, farmaciaId) : and(eq(proveedores.farmaciaId, farmaciaId), eq(proveedores.activo, true)))
      .orderBy(desc(proveedores.activo), asc(proveedores.nombre));
  }

  async crearProveedor(user: SessionUser, dto: CrearProveedorDto) {
    const farmaciaId = farmaciaDe(user);
    try {
      return await this.db.transaction(async (tx) => {
        const [proveedor] = await tx
          .insert(proveedores)
          .values({ ...dto, farmaciaId })
          .returning();
        await anotar(tx, { id: user.id, farmaciaId }, { tipo: 'PROVEEDOR_NUEVO', descripcion: `Agregó al proveedor ${proveedor.nombre}` });
        return proveedor;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ERROR_NOMBRE);
      throw error;
    }
  }

  async actualizarProveedor(user: SessionUser, id: string, dto: ActualizarProveedorDto) {
    const farmaciaId = farmaciaDe(user);
    try {
      return await this.db.transaction(async (tx) => {
        const [antes] = await tx
          .select()
          .from(proveedores)
          .where(and(eq(proveedores.id, id), eq(proveedores.farmaciaId, farmaciaId)))
          .for('update');
        if (!antes) throw new NotFoundException('No existe ese proveedor en tu farmacia');
        const [proveedor] = await tx.update(proveedores).set(dto).where(eq(proveedores.id, id)).returning();
        const accion =
          antes.activo !== proveedor.activo
            ? proveedor.activo
              ? `Volvió a activar al proveedor ${proveedor.nombre}`
              : `Dio de baja al proveedor ${proveedor.nombre}`
            : `Editó los datos del proveedor ${antes.nombre}${antes.nombre !== proveedor.nombre ? ` (ahora ${proveedor.nombre})` : ''}`;
        await anotar(tx, { id: user.id, farmaciaId }, { tipo: 'PROVEEDOR_EDITADO', descripcion: accion });
        return proveedor;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException(ERROR_NOMBRE);
      throw error;
    }
  }

  // ---------- Pedidos ----------

  /** Los pedidos de un estado, del más nuevo al más viejo, con cuántos productos y piezas llevan. */
  listarPedidos(user: SessionUser, estado?: string) {
    const farmaciaId = farmaciaDe(user);
    const e = (ESTADOS_PEDIDO as readonly string[]).includes(estado ?? '') ? (estado as (typeof ESTADOS_PEDIDO)[number]) : 'PENDIENTE';
    return this.db
      .select({
        id: pedidos.id,
        folio: pedidos.folio,
        estado: pedidos.estado,
        nota: pedidos.nota,
        creadoEn: pedidos.creadoEn,
        recibidoEn: pedidos.recibidoEn,
        canceladoEn: pedidos.canceladoEn,
        proveedorId: proveedores.id,
        proveedor: proveedores.nombre,
        productos: sql<number>`count(${pedidoDetalle.id})::int`,
        piezas: sql<number>`coalesce(sum(${pedidoDetalle.cantidad}), 0)::int`,
        piezasRecibidas: sql<number>`coalesce(sum(${pedidoDetalle.cantidadRecibida}), 0)::int`,
        total: sql<string>`coalesce(sum(${pedidoDetalle.cantidadRecibida} * ${pedidoDetalle.costoUnitario}), 0)::numeric(14, 2)`,
      })
      .from(pedidos)
      .innerJoin(proveedores, eq(proveedores.id, pedidos.proveedorId))
      .leftJoin(pedidoDetalle, eq(pedidoDetalle.pedidoId, pedidos.id))
      .where(and(eq(pedidos.farmaciaId, farmaciaId), eq(pedidos.estado, e)))
      .groupBy(pedidos.id, proveedores.id)
      .orderBy(desc(pedidos.creadoEn))
      .limit(200);
  }

  /** Todo el pedido: proveedor, quién lo hizo y lo recibió, y cada producto con lo que hay hoy. */
  async detallePedido(user: SessionUser, id: string) {
    const farmaciaId = farmaciaDe(user);
    const creador = alias(usuarios, 'creador');
    const receptor = alias(usuarios, 'receptor');
    const cancelador = alias(usuarios, 'cancelador');
    const [pedido] = await this.db
      .select({
        id: pedidos.id,
        folio: pedidos.folio,
        estado: pedidos.estado,
        nota: pedidos.nota,
        creadoEn: pedidos.creadoEn,
        creadoPor: creador.nombre,
        recibidoEn: pedidos.recibidoEn,
        recibidoPor: receptor.nombre,
        canceladoEn: pedidos.canceladoEn,
        canceladoPor: cancelador.nombre,
        farmacia: farmacias.nombre,
        proveedor: {
          id: proveedores.id,
          nombre: proveedores.nombre,
          telefono: proveedores.telefono,
          agente: proveedores.agente,
          diasVisita: proveedores.diasVisita,
        },
      })
      .from(pedidos)
      .innerJoin(proveedores, eq(proveedores.id, pedidos.proveedorId))
      .innerJoin(farmacias, eq(farmacias.id, pedidos.farmaciaId))
      .innerJoin(creador, eq(creador.id, pedidos.creadoPor))
      .leftJoin(receptor, eq(receptor.id, pedidos.recibidoPor))
      .leftJoin(cancelador, eq(cancelador.id, pedidos.canceladoPor))
      .where(and(eq(pedidos.id, id), eq(pedidos.farmaciaId, farmaciaId)));
    if (!pedido) throw new NotFoundException('No existe ese pedido en tu farmacia');

    const items = await this.db
      .select({
        productoId: productos.id,
        nombre: productos.nombre,
        concentracion: productos.concentracion,
        presentacion: productos.presentacion,
        codigoBarras: productos.codigoBarras,
        existencia: productos.existencia,
        stockMinimo: productos.stockMinimo,
        costoActual: productos.costo,
        cantidad: pedidoDetalle.cantidad,
        cantidadRecibida: pedidoDetalle.cantidadRecibida,
        costoUnitario: pedidoDetalle.costoUnitario,
      })
      .from(pedidoDetalle)
      .innerJoin(productos, eq(productos.id, pedidoDetalle.productoId))
      .where(eq(pedidoDetalle.pedidoId, pedido.id))
      .orderBy(asc(productos.nombre), asc(productos.concentracion));
    return { ...pedido, items };
  }

  crearPedido(user: SessionUser, dto: CrearPedidoDto) {
    const farmaciaId = farmaciaDe(user);
    return this.db
      .transaction(async (tx) => {
        const proveedor = await proveedorDe(tx, farmaciaId, dto.proveedorId);
        await this.revisarProductos(tx, farmaciaId, dto.items);
        const [{ folio }] = await tx
          .update(farmacias)
          .set({ ultimoPedido: sql`${farmacias.ultimoPedido} + 1` })
          .where(eq(farmacias.id, farmaciaId))
          .returning({ folio: farmacias.ultimoPedido });
        const [pedido] = await tx
          .insert(pedidos)
          .values({ farmaciaId, folio, proveedorId: proveedor.id, nota: dto.nota, creadoPor: user.id })
          .returning({ id: pedidos.id });
        await tx.insert(pedidoDetalle).values(dto.items.map((i) => ({ pedidoId: pedido.id, ...i })));
        const piezas = dto.items.reduce((s, i) => s + i.cantidad, 0);
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'PEDIDO_NUEVO',
          descripcion: `Hizo el pedido ${folio} a ${proveedor.nombre}: ${productosTexto(dto.items.length)}, ${piezasTexto(piezas)}`,
        });
        return pedido.id;
      })
      .then((id) => this.detallePedido(user, id));
  }

  actualizarPedido(user: SessionUser, id: string, dto: ActualizarPedidoDto) {
    const farmaciaId = farmaciaDe(user);
    return this.db
      .transaction(async (tx) => {
        const pedido = await this.pendiente(tx, farmaciaId, id);
        const proveedor = dto.proveedorId ? await proveedorDe(tx, farmaciaId, dto.proveedorId) : null;
        await tx
          .update(pedidos)
          .set({ ...(proveedor ? { proveedorId: proveedor.id } : {}), ...(dto.nota !== undefined ? { nota: dto.nota } : {}) })
          .where(eq(pedidos.id, pedido.id));
        if (dto.items) {
          await this.revisarProductos(tx, farmaciaId, dto.items);
          await tx.delete(pedidoDetalle).where(eq(pedidoDetalle.pedidoId, pedido.id));
          await tx.insert(pedidoDetalle).values(dto.items.map((i) => ({ pedidoId: pedido.id, ...i })));
        }
        const cambios = [
          proveedor && proveedor.id !== pedido.proveedorId && `ahora va a ${proveedor.nombre}`,
          dto.items && `ahora lleva ${productosTexto(dto.items.length)}, ${piezasTexto(dto.items.reduce((s, i) => s + i.cantidad, 0))}`,
          dto.nota !== undefined && 'cambió la nota',
        ].filter(Boolean);
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'PEDIDO_EDITADO',
          descripcion: `Cambió el pedido ${pedido.folio}${cambios.length ? `: ${cambios.join('; ')}` : ''}`,
        });
        return pedido.id;
      })
      .then((pid) => this.detallePedido(user, pid));
  }

  cancelarPedido(user: SessionUser, id: string) {
    const farmaciaId = farmaciaDe(user);
    return this.db
      .transaction(async (tx) => {
        const pedido = await this.pendiente(tx, farmaciaId, id);
        await tx
          .update(pedidos)
          .set({ estado: 'CANCELADO', canceladoEn: sql`now()`, canceladoPor: user.id })
          .where(eq(pedidos.id, pedido.id));
        const [proveedor] = await tx.select({ nombre: proveedores.nombre }).from(proveedores).where(eq(proveedores.id, pedido.proveedorId));
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'PEDIDO_CANCELADO',
          descripcion: `Canceló el pedido ${pedido.folio} a ${proveedor.nombre}`,
        });
        return pedido.id;
      })
      .then((pid) => this.detallePedido(user, pid));
  }

  /**
   * Llegó el pedido: a cada producto se le da entrada con lo que llegó, su costo (para el promedio) y su caducidad.
   * Todo o nada: si un renglón falla, no se guarda ninguno.
   */
  recibirPedido(user: SessionUser, id: string, dto: RecibirPedidoDto) {
    for (const i of dto.items) if (i.cantidad > 0) validarCaducidad(i.caducidad, i.sinCaducidad);
    const farmaciaId = farmaciaDe(user);
    return this.db
      .transaction(async (tx) => {
        const pedido = await this.pendiente(tx, farmaciaId, id);
        const [proveedor] = await tx.select({ nombre: proveedores.nombre }).from(proveedores).where(eq(proveedores.id, pedido.proveedorId));
        const renglones = await tx.select().from(pedidoDetalle).where(eq(pedidoDetalle.pedidoId, pedido.id));
        const porProducto = new Map(dto.items.map((i) => [i.productoId, i]));
        if (dto.items.some((i) => !renglones.some((r) => r.productoId === i.productoId))) {
          throw new BadRequestException('Uno de los productos no viene en este pedido');
        }

        let totalCentavos = 0;
        let piezas = 0;
        for (const r of renglones) {
          // Lo que no se mandó en la lista cuenta como que no llegó.
          const i = porProducto.get(r.productoId);
          const cantidad = i?.cantidad ?? 0;
          const costo = i?.costo ?? null;
          if (cantidad > 0) {
            await this.inventario.registrarEntrada(tx, user, r.productoId, {
              cantidad,
              costo,
              caducidad: i!.caducidad,
              sinCaducidad: i!.sinCaducidad,
              lote: i!.lote,
              motivo: `Pedido ${pedido.folio}`,
              proveedorId: pedido.proveedorId,
              pedidoId: pedido.id,
              historial: null, // un solo renglón por todo el pedido, abajo
            });
            piezas += cantidad;
            if (costo !== null) totalCentavos += aCentavos(costo) * cantidad;
          }
          await tx
            .update(pedidoDetalle)
            .set({ cantidadRecibida: cantidad, costoUnitario: costo === null ? null : costo.toFixed(2) })
            .where(eq(pedidoDetalle.id, r.id));
        }
        await tx
          .update(pedidos)
          .set({ estado: 'RECIBIDO', recibidoEn: sql`now()`, recibidoPor: user.id })
          .where(eq(pedidos.id, pedido.id));
        const pedidas = renglones.reduce((s, r) => s + r.cantidad, 0);
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'PEDIDO_RECIBIDO',
          descripcion: `Recibió el pedido ${pedido.folio} de ${proveedor.nombre}: ${piezas === pedidas ? piezasTexto(piezas) : `llegaron ${piezas} de ${pedidas} piezas`}${totalCentavos > 0 ? `, ${pesos(aPesos(totalCentavos))}` : ''}`,
          monto: totalCentavos > 0 ? aPesos(totalCentavos) : null,
        });
        return pedido.id;
      })
      .then((pid) => this.detallePedido(user, pid));
  }

  /** El pedido, bloqueado para cambiarlo; solo si todavía no llega. */
  private async pendiente(tx: Tx, farmaciaId: string, id: string) {
    const [pedido] = await tx
      .select()
      .from(pedidos)
      .where(and(eq(pedidos.id, id), eq(pedidos.farmaciaId, farmaciaId)))
      .for('update');
    if (!pedido) throw new NotFoundException('No existe ese pedido en tu farmacia');
    if (pedido.estado === 'RECIBIDO') throw new ConflictException('Ese pedido ya se recibió');
    if (pedido.estado === 'CANCELADO') throw new ConflictException('Ese pedido está cancelado');
    return pedido;
  }

  /** Todos los productos deben ser de la farmacia y estar activos. */
  private async revisarProductos(tx: Tx, farmaciaId: string, items: { productoId: string }[]) {
    const ids = items.map((i) => i.productoId);
    const encontrados = await tx
      .select({ id: productos.id })
      .from(productos)
      .where(and(eq(productos.farmaciaId, farmaciaId), eq(productos.activo, true), inArray(productos.id, ids)));
    if (encontrados.length !== ids.length) throw new BadRequestException('Uno de los productos no es de tu farmacia o está desactivado');
  }
}
