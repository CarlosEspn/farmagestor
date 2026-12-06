import { Module } from '@nestjs/common';
import { InventarioModule } from '../inventario/inventario.module.js';
import { PedidosController, ProveedoresController } from './pedidos.controller.js';
import { PedidosService } from './pedidos.service.js';

@Module({
  imports: [InventarioModule],
  controllers: [ProveedoresController, PedidosController],
  providers: [PedidosService],
})
export class PedidosModule {}
