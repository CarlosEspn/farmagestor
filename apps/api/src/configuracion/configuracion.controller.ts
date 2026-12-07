import { Body, Controller, Get, Inject, Patch } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import { cambioAjustesSchema, type CambioAjustesDto } from './ajustes.js';
import { ConfiguracionService } from './configuracion.service.js';

/** Cómo trabaja la farmacia. Todo el equipo la lee (la caja la necesita); solo el gerente la cambia. */
@Controller('configuracion')
export class ConfiguracionController {
  constructor(@Inject(ConfiguracionService) private readonly configuracion: ConfiguracionService) {}

  @Roles('GERENTE', 'CAJERO', 'DOCTOR')
  @Get()
  leer(@CurrentUser() user: SessionUser) {
    return this.configuracion.leer(user);
  }

  @Roles('GERENTE')
  @Patch()
  cambiar(@CurrentUser() user: SessionUser, @Body({ schema: cambioAjustesSchema }) dto: CambioAjustesDto) {
    return this.configuracion.cambiar(user, dto);
  }
}
