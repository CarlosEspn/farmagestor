import { Module } from '@nestjs/common';
import { ConsultorioController } from './consultorio.controller.js';
import { ConsultorioService } from './consultorio.service.js';

@Module({
  controllers: [ConsultorioController],
  providers: [ConsultorioService],
  exports: [ConsultorioService],
})
export class ConsultorioModule {}
