import { Module } from '@nestjs/common';
import { ConsultorioModule } from '../consultorio/consultorio.module.js';
import { SupervisionController } from './supervision.controller.js';
import { SupervisionService } from './supervision.service.js';

@Module({
  imports: [ConsultorioModule],
  controllers: [SupervisionController],
  providers: [SupervisionService],
})
export class SupervisionModule {}
