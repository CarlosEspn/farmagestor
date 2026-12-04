import { Module } from '@nestjs/common';
import { SuscripcionService } from '../suscripcion/suscripcion.service.js';
import { UsuariosModule } from '../usuarios/usuarios.module.js';
import { FarmaciasController } from './farmacias.controller.js';
import { FarmaciasService } from './farmacias.service.js';

@Module({
  imports: [UsuariosModule],
  controllers: [FarmaciasController],
  providers: [FarmaciasService, SuscripcionService],
})
export class FarmaciasModule {}
