import { Body, Controller, Get, Inject, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { CurrentUser, Roles, type SessionUser } from '../auth/session.js';
import {
  actualizarConsultaSchema,
  actualizarPacienteSchema,
  crearConsultaSchema,
  crearPacienteSchema,
  recetaSchema,
  type ActualizarConsultaDto,
  type ActualizarPacienteDto,
  type CrearConsultaDto,
  type CrearPacienteDto,
  type RecetaDto,
} from './consultorio.schemas.js';
import { ConsultorioService } from './consultorio.service.js';

/** El consultorio es solo del doctor: ni el gerente ni el cajero ven el expediente de los pacientes. */
@Roles('DOCTOR')
@Controller('consultorio')
export class ConsultorioController {
  constructor(@Inject(ConsultorioService) private readonly consultorio: ConsultorioService) {}

  // ---------- Pacientes ----------

  @Get('pacientes')
  buscarPacientes(@CurrentUser() user: SessionUser, @Query('buscar') buscar?: string) {
    return this.consultorio.buscarPacientes(user, buscar);
  }

  @Post('pacientes')
  crearPaciente(@CurrentUser() user: SessionUser, @Body({ schema: crearPacienteSchema }) dto: CrearPacienteDto) {
    return this.consultorio.crearPaciente(user, dto);
  }

  @Get('pacientes/:id')
  detallePaciente(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.consultorio.detallePaciente(user, id);
  }

  @Patch('pacientes/:id')
  actualizarPaciente(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarPacienteSchema }) dto: ActualizarPacienteDto,
  ) {
    return this.consultorio.actualizarPaciente(user, id, dto);
  }

  // ---------- Consultas ----------

  @Get('consultas')
  registroDiario(@CurrentUser() user: SessionUser, @Query('dia') dia?: string) {
    return this.consultorio.registroDiario(user, dia);
  }

  @Post('consultas')
  crearConsulta(@CurrentUser() user: SessionUser, @Body({ schema: crearConsultaSchema }) dto: CrearConsultaDto) {
    return this.consultorio.crearConsulta(user, dto);
  }

  @Get('consultas/:id')
  detalleConsulta(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.consultorio.detalleConsulta(user, id);
  }

  @Patch('consultas/:id')
  actualizarConsulta(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: actualizarConsultaSchema }) dto: ActualizarConsultaDto,
  ) {
    return this.consultorio.actualizarConsulta(user, id, dto);
  }

  /** Crea la receta o guarda una versión nueva si ya existía. */
  @Put('consultas/:id/receta')
  guardarReceta(
    @CurrentUser() user: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: recetaSchema }) dto: RecetaDto,
  ) {
    return this.consultorio.guardarReceta(user, id, dto);
  }

  // ---------- Inventario (solo para ver) ----------

  @Get('inventario')
  inventario(@CurrentUser() user: SessionUser, @Query('buscar') buscar?: string, @Query('ver') ver?: string) {
    return this.consultorio.inventario(user, buscar, ver);
  }

  // ---------- Medicamentos ----------

  @Get('medicamentos')
  buscarMedicamentos(@CurrentUser() user: SessionUser, @Query('buscar') buscar?: string) {
    return this.consultorio.buscarMedicamentos(user, buscar);
  }

  @Get('medicamentos/:id/similares')
  similares(@CurrentUser() user: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.consultorio.similares(user, id);
  }
}
