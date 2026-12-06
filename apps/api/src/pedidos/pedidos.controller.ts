import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  actualizarPedidoSchema,
  actualizarProveedorSchema,
  crearPedidoSchema,
  crearProveedorSchema,
  recibirPedidoSchema,
  type ActualizarPedidoDto,
  type ActualizarProveedorDto,
  type CrearPedidoDto,
  type CrearProveedorDto,
  type RecibirPedidoDto,
} from './pedidos.schemas.js';
import { PedidosService } from './pedidos.service.js';

/** A quién le compra la farmacia. Solo el gerente. */
@Roles('GERENTE')
@Controller('proveedores')
export class ProveedoresController {
  constructor(@Inject(PedidosService) private readonly pedidos: PedidosService) {}

  /** Los activos; con ?todos=1 también los dados de baja. */
  @Get()
  listar(@CurrentUser() user: SessionUser, @Query('todos') todos?: string) {
    return this.pedidos.listarProveedores(user, todos === '1');
  }

  @Post()
  crear(@CurrentUser() user: SessionUser, @Body({ schema: crearProveedorSchema }) dto: CrearProveedorDto) {
    return this.pedidos.crearProveedor(user, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarProveedorSchema }) dto: ActualizarProveedorDto,
  ) {
    return this.pedidos.actualizarProveedor(user, id, dto);
  }
}

/** Pedidos a proveedores: se arman desde Por reabastecer y al llegar se reciben de un jalón. */
@Roles('GERENTE')
@Controller('pedidos')
export class PedidosController {
  constructor(@Inject(PedidosService) private readonly pedidos: PedidosService) {}

  /** ?estado=PENDIENTE (por llegar, el de siempre), RECIBIDO o CANCELADO. */
  @Get()
  listar(@CurrentUser() user: SessionUser, @Query('estado') estado?: string) {
    return this.pedidos.listarPedidos(user, estado);
  }

  @Get(':id')
  detalle(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.pedidos.detallePedido(user, id);
  }

  @Post()
  crear(@CurrentUser() user: SessionUser, @Body({ schema: crearPedidoSchema }) dto: CrearPedidoDto) {
    return this.pedidos.crearPedido(user, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarPedidoSchema }) dto: ActualizarPedidoDto,
  ) {
    return this.pedidos.actualizarPedido(user, id, dto);
  }

  @Post(':id/cancelar')
  cancelar(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.pedidos.cancelarPedido(user, id);
  }

  @Post(':id/recibir')
  recibir(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: recibirPedidoSchema }) dto: RecibirPedidoDto,
  ) {
    return this.pedidos.recibirPedido(user, id, dto);
  }
}
