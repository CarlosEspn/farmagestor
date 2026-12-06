import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  actualizarUsuarioSchema,
  cambiarPasswordSchema,
  crearUsuarioSchema,
  type ActualizarUsuarioDto,
  type CambiarPasswordDto,
  type CrearUsuarioDto,
} from './usuarios.schemas.js';
import { UsuariosService, type Alcance } from './usuarios.service.js';

/** El gerente arma y administra a los cajeros y doctores de su farmacia. */
@Roles('GERENTE')
@Controller('usuarios')
export class UsuariosController {
  constructor(@Inject(UsuariosService) private readonly usuarios: UsuariosService) {}

  private alcance(gerente: SessionUser): Alcance {
    if (!gerente.farmaciaId) throw new BadRequestException('Tu cuenta no tiene farmacia');
    return { farmaciaId: gerente.farmaciaId, roles: ['CAJERO', 'DOCTOR'], autor: gerente.id };
  }

  @Get()
  listar(@CurrentUser() gerente: SessionUser) {
    return this.usuarios.listar(this.alcance(gerente));
  }

  @Post()
  crear(
    @CurrentUser() gerente: SessionUser,
    @Body({ schema: crearUsuarioSchema }) dto: CrearUsuarioDto,
  ) {
    return this.usuarios.crear(this.alcance(gerente), dto);
  }

  @Patch(':id')
  actualizar(
    @CurrentUser() gerente: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarUsuarioSchema }) dto: ActualizarUsuarioDto,
  ) {
    return this.usuarios.actualizar(this.alcance(gerente), id, dto);
  }

  @Post(':id/password')
  cambiarPassword(
    @CurrentUser() gerente: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: cambiarPasswordSchema }) dto: CambiarPasswordDto,
  ) {
    return this.usuarios.cambiarPassword(this.alcance(gerente), id, dto.password);
  }
}
