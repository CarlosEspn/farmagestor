import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import { ROLES_FARMACIA } from '../db/schema.js';
import {
  actualizarUsuarioSchema,
  cambiarPasswordSchema,
  crearUsuarioSchema,
  type ActualizarUsuarioDto,
  type CambiarPasswordDto,
  type CrearUsuarioDto,
} from '../usuarios/usuarios.schemas.js';
import { UsuariosService, type Alcance } from '../usuarios/usuarios.service.js';
import {
  ajusteSchema,
  cancelarPagoSchema,
  pagoSchema,
  type AjusteDto,
  type CancelarPagoDto,
  type PagoDto,
} from '../suscripcion/suscripcion.schemas.js';
import { SuscripcionService } from '../suscripcion/suscripcion.service.js';
import {
  actualizarFarmaciaSchema,
  crearFarmaciaSchema,
  logoSchema,
  type ActualizarFarmaciaDto,
  type CrearFarmaciaDto,
  type LogoDto,
} from './farmacias.schemas.js';
import { FarmaciasService } from './farmacias.service.js';

/** El admin de la plataforma maneja todo: farmacias, sus datos y todo su equipo. */
@Roles('ADMIN')
@Controller('farmacias')
export class FarmaciasController {
  constructor(
    @Inject(FarmaciasService) private readonly farmacias: FarmaciasService,
    @Inject(UsuariosService) private readonly usuarios: UsuariosService,
    @Inject(SuscripcionService) private readonly suscripcion: SuscripcionService,
  ) {}

  /** El admin puede tocar a cualquier persona de la farmacia, incluidos los gerentes. */
  private async alcance(farmaciaId: string, admin?: SessionUser): Promise<Alcance> {
    await this.farmacias.detalle(farmaciaId); // 404 si no existe
    return { farmaciaId, roles: ROLES_FARMACIA, autor: admin?.id ?? null };
  }

  @Get()
  listar() {
    return this.farmacias.listar();
  }

  @Post()
  crear(@Body({ schema: crearFarmaciaSchema }) dto: CrearFarmaciaDto, @CurrentUser() admin: SessionUser) {
    return this.farmacias.crear(dto, admin);
  }

  @Get(':id')
  detalle(@Param('id', ParseUUIDPipe) id: string) {
    return this.farmacias.detalle(id);
  }

  @Patch(':id')
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarFarmaciaSchema }) dto: ActualizarFarmaciaDto,
  ) {
    return this.farmacias.actualizar(id, dto);
  }

  // ---- Suscripción ----

  @Get(':id/pagos')
  async pagos(@Param('id', ParseUUIDPipe) id: string) {
    await this.farmacias.detalle(id);
    return this.suscripcion.historial(id);
  }

  @Post(':id/pagos')
  registrarPago(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: pagoSchema }) dto: PagoDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.suscripcion.registrarPago(id, admin, dto);
  }

  @Post(':id/pagos/:pagoId/cancelar')
  cancelarPago(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pagoId', ParseUUIDPipe) pagoId: string,
    @Body({ schema: cancelarPagoSchema }) dto: CancelarPagoDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.suscripcion.cancelarPago(id, pagoId, admin, dto);
  }

  @Put(':id/vencimiento')
  ajustarVencimiento(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: ajusteSchema }) dto: AjusteDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.suscripcion.ajustar(id, admin, dto);
  }

  // ---- Logo ----

  @Put(':id/logo')
  guardarLogo(@Param('id', ParseUUIDPipe) id: string, @Body({ schema: logoSchema }) dto: LogoDto) {
    return this.farmacias.guardarLogo(id, dto.imagen);
  }

  @Delete(':id/logo')
  quitarLogo(@Param('id', ParseUUIDPipe) id: string) {
    return this.farmacias.quitarLogo(id);
  }

  /** El logo lo ven el admin y la gente de esa misma farmacia (sale en su menú, tickets y recetas). */
  @Roles('ADMIN', 'GERENTE', 'CAJERO', 'DOCTOR')
  @Get(':id/logo')
  async verLogo(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: SessionUser,
    @Res() res: Response,
  ) {
    if (user.rol !== 'ADMIN' && user.farmaciaId !== id) {
      throw new ForbiddenException('Ese logo es de otra farmacia');
    }
    const { datos, tipo } = await this.farmacias.leerLogo(id);
    res.set({
      'Content-Type': tipo,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(datos);
  }

  // ---- Equipo de la farmacia ----

  @Get(':id/usuarios')
  async equipo(@Param('id', ParseUUIDPipe) id: string) {
    return this.usuarios.listar(await this.alcance(id));
  }

  @Post(':id/usuarios')
  async crearUsuario(
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: crearUsuarioSchema }) dto: CrearUsuarioDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usuarios.crear(await this.alcance(id, admin), dto);
  }

  @Patch(':id/usuarios/:usuarioId')
  async actualizarUsuario(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body({ schema: actualizarUsuarioSchema }) dto: ActualizarUsuarioDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usuarios.actualizar(await this.alcance(id, admin), usuarioId, dto);
  }

  @Post(':id/usuarios/:usuarioId/password')
  async cambiarPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body({ schema: cambiarPasswordSchema }) dto: CambiarPasswordDto,
    @CurrentUser() admin: SessionUser,
  ) {
    return this.usuarios.cambiarPassword(await this.alcance(id, admin), usuarioId, dto.password);
  }
}
