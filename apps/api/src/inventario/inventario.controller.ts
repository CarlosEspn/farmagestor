import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  actualizarProductoSchema,
  ajusteInventarioSchema,
  anotarLoteSchema,
  bajaLoteSchema,
  corregirLoteSchema,
  crearProductoSchema,
  entradaSchema,
  FILTROS,
  type ActualizarProductoDto,
  type AjusteInventarioDto,
  type AnotarLoteDto,
  type BajaLoteDto,
  type CorregirLoteDto,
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

  /** Lotes que ya caducaron o caducan dentro de 1, 3 o 6 meses. */
  @Get('caducidades')
  caducidades(@CurrentUser() user: SessionUser, @Query('meses') meses?: string) {
    const m = [1, 3, 6, 12].includes(Number(meses)) ? Number(meses) : 3;
    return this.inventario.caducidades(user, m);
  }

  /** Para avisar si ese lugar ya lo ocupa otro producto. */
  @Get('ubicacion')
  enUbicacion(
    @CurrentUser() user: SessionUser,
    @Query('estante') estante?: string,
    @Query('nivel') nivel?: string,
    @Query('espacio') espacio?: string,
    @Query('excluir') excluir?: string,
  ) {
    return this.inventario.enUbicacion(user, estante, nivel, espacio, excluir);
  }

  /** Cuántos hay por reabastecer, por caducar, activos y desactivados (para el menú). */
  /** Libro de control de antibióticos (entradas, ventas con receta, cancelaciones, ajustes y bajas). */
  @Get('antibioticos/libro')
  libroAntibioticos(
    @CurrentUser() user: SessionUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('producto') productoId?: string,
    @Query('tipo') tipo?: string,
  ) {
    return this.inventario.libroAntibioticos(user, { desde, hasta, productoId, tipo });
  }

  @Get('contadores')
  contadores(@CurrentUser() user: SessionUser) {
    return this.inventario.contadores(user);
  }

  @Get('caducidades/resumen')
  resumenCaducidades(@CurrentUser() user: SessionUser) {
    return this.inventario.resumenCaducidades(user);
  }

  @Patch('lotes/:loteId')
  corregirLote(
    @CurrentUser() user: SessionUser,
    @Param('loteId', ParseUUIDPipe) loteId: string,
    @Body({ schema: corregirLoteSchema }) dto: CorregirLoteDto,
  ) {
    return this.inventario.corregirLote(user, loteId, dto);
  }

  @Post('lotes/:loteId/baja')
  bajaLote(
    @CurrentUser() user: SessionUser,
    @Param('loteId', ParseUUIDPipe) loteId: string,
    @Body({ schema: bajaLoteSchema }) dto: BajaLoteDto,
  ) {
    return this.inventario.bajaLote(user, loteId, dto);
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

  @Get(':id/lotes')
  lotes(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventario.lotesDeProducto(user, id);
  }

  @Post(':id/lotes')
  anotarLote(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: anotarLoteSchema }) dto: AnotarLoteDto,
  ) {
    return this.inventario.anotarLote(user, id, dto);
  }

  @Get(':id/movimientos')
  movimientos(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.inventario.movimientos(user, id);
  }
}
