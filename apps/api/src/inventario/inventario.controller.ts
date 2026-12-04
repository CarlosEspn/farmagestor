import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  actualizarProductoSchema,
  ajusteInventarioSchema,
  crearProductoSchema,
  entradaSchema,
  FILTROS,
  type ActualizarProductoDto,
  type AjusteInventarioDto,
  type CrearProductoDto,
  type EntradaDto,
  type Filtro,
} from './inventario.schemas.js';
import { InventarioService } from './inventario.service.js';

/** El gerente maneja el inventario de su farmacia. */
@Roles('GERENTE')
@Controller('productos')
export class InventarioController {
  constructor(@Inject(InventarioService) private readonly inventario: InventarioService) {}

  @Get()
  listar(@CurrentUser() user: SessionUser, @Query('filtro') filtro?: string, @Query('buscar') buscar?: string) {
    const f: Filtro = (FILTROS as readonly string[]).includes(filtro ?? '') ? (filtro as Filtro) : 'activos';
    return this.inventario.listar(user, f, buscar);
  }

  @Get('reabastecer')
  reabastecer(@CurrentUser() user: SessionUser) {
    return this.inventario.reabastecer(user);
  }

  @Post()
  crear(@CurrentUser() user: SessionUser, @Body({ schema: crearProductoSchema }) dto: CrearProductoDto) {
    return this.inventario.crear(user, dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarProductoSchema }) dto: ActualizarProductoDto,
  ) {
    return this.inventario.actualizar(user, id, dto);
  }

  @Post(':id/entradas')
  entrada(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: entradaSchema }) dto: EntradaDto,
  ) {
    return this.inventario.entrada(user, id, dto);
  }

  @Post(':id/ajustes')
  ajustar(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: ajusteInventarioSchema }) dto: AjusteInventarioDto,
  ) {
    return this.inventario.ajustar(user, id, dto);
  }

  @Get(':id/movimientos')
  movimientos(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventario.movimientos(user, id);
  }
}
