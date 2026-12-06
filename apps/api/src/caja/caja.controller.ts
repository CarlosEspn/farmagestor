import { Body, Controller, Get, Inject, Param, ParseIntPipe, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  abrirTurnoSchema,
  cancelarVentaSchema,
  cerrarTurnoSchema,
  quitadosSchema,
  ventaSchema,
  type AbrirTurnoDto,
  type CancelarVentaDto,
  type CerrarTurnoDto,
  type QuitadosDto,
  type VentaDto,
} from './caja.schemas.js';
import { CajaService } from './caja.service.js';

/** Cobrar es del cajero y del gerente. */
@Roles('GERENTE', 'CAJERO')
@Controller('caja')
export class CajaController {
  constructor(@Inject(CajaService) private readonly caja: CajaService) {}

  @Get('productos')
  buscar(@CurrentUser() user: SessionUser, @Query('buscar') buscar = '') {
    return this.caja.buscarProductos(user, buscar);
  }

  @Get('turno')
  turno(@CurrentUser() user: SessionUser) {
    return this.caja.turnoActual(user);
  }

  @Post('turno')
  abrirTurno(@CurrentUser() user: SessionUser, @Body({ schema: abrirTurnoSchema }) dto: AbrirTurnoDto) {
    return this.caja.abrirTurno(user, dto);
  }

  @Post('turno/cerrar')
  cerrarTurno(@CurrentUser() user: SessionUser, @Body({ schema: cerrarTurnoSchema }) dto: CerrarTurnoDto) {
    return this.caja.cerrarTurno(user, dto);
  }

  @Post('ventas')
  cobrar(@CurrentUser() user: SessionUser, @Body({ schema: ventaSchema }) dto: VentaDto) {
    return this.caja.cobrar(user, dto);
  }

  @Get('ventas')
  ventas(@CurrentUser() user: SessionUser, @Query('dia') dia?: string) {
    return this.caja.listarVentas(user, dia);
  }

  /** Productos que se quitaron de una venta antes de cobrar (queda en el historial del gerente). */
  @Post('quitados')
  quitados(@CurrentUser() user: SessionUser, @Body({ schema: quitadosSchema }) dto: QuitadosDto) {
    return this.caja.anotarQuitados(user, dto);
  }

  @Get('mas-vendidos')
  masVendidos(@CurrentUser() user: SessionUser, @Query('dia') dia?: string) {
    return this.caja.masVendidos(user, dia);
  }

  /** Médicos para elegir al vender un antibiótico (los de la farmacia y los que ya se anotaron). */
  @Get('medicos')
  medicos(@CurrentUser() user: SessionUser) {
    return this.caja.medicos(user);
  }

  /** Receta del consultorio por folio (lo que trae el código de barras impreso). */
  @Get('recetas/:folio')
  receta(@CurrentUser() user: SessionUser, @Param('folio', ParseIntPipe) folio: number) {
    return this.caja.recetaPorFolio(user, folio);
  }

  @Get('ventas/:id')
  detalle(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.caja.detalle(user, id);
  }

  @Roles('GERENTE')
  @Post('ventas/:id/cancelar')
  cancelar(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: cancelarVentaSchema }) dto: CancelarVentaDto,
  ) {
    return this.caja.cancelarVenta(user, id, dto);
  }
}
