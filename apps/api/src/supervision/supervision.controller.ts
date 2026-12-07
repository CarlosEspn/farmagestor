import { Controller, Get, Inject, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import { SupervisionService } from './supervision.service.js';

/** Lo que el gerente (normalmente el dueño) ve de todo su equipo. Solo para ver: aquí no se cambia nada. */
@Roles('GERENTE')
@Controller('supervision')
export class SupervisionController {
  constructor(@Inject(SupervisionService) private readonly supervision: SupervisionService) {}

  @Get('empleados')
  empleados(@CurrentUser() user: SessionUser) {
    return this.supervision.empleados(user);
  }

  /** Cómo le fue a cada cajero y a cada doctor en esos días. */
  @Get('resumen')
  resumen(@CurrentUser() user: SessionUser, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    return this.supervision.resumen(user, { desde, hasta });
  }

  /** Vendido, costo y ganancia en esos días, por producto y por cajero; y lo que vale el inventario. */
  @Get('ganancias')
  ganancias(@CurrentUser() user: SessionUser, @Query('desde') desde?: string, @Query('hasta') hasta?: string) {
    return this.supervision.ganancias(user, { desde, hasta });
  }

  @Get('ventas')
  ventas(
    @CurrentUser() user: SessionUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('usuario') usuario?: string,
    @Query('estado') estado?: string,
    @Query('buscar') buscar?: string,
  ) {
    return this.supervision.ventas(user, { desde, hasta, usuario, estado, buscar });
  }

  @Get('cortes')
  cortes(
    @CurrentUser() user: SessionUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('usuario') usuario?: string,
  ) {
    return this.supervision.cortes(user, { desde, hasta, usuario });
  }

  @Get('consultas')
  consultas(
    @CurrentUser() user: SessionUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('usuario') usuario?: string,
  ) {
    return this.supervision.consultas(user, { desde, hasta, usuario });
  }

  /** La consulta completa, solo para leer. Queda anotado en el historial que el gerente la vio. */
  @Get('consultas/:id')
  consulta(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.supervision.consulta(user, id);
  }

  @Get('historial')
  historial(
    @CurrentUser() user: SessionUser,
    @Query('desde') desde?: string,
    @Query('hasta') hasta?: string,
    @Query('usuario') usuario?: string,
    @Query('grupo') grupo?: string,
    @Query('antes') antes?: string,
  ) {
    return this.supervision.historial(user, { desde, hasta, usuario, grupo, antes });
  }
}
