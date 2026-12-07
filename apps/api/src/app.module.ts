import { Controller, Get, Module } from '@nestjs/common';
import { AuthModule } from './auth/auth.module.js';
import { CajaModule } from './caja/caja.module.js';
import { ConsultorioModule } from './consultorio/consultorio.module.js';
import { Public } from './auth/session.js';
import { DbModule } from './db/db.module.js';
import { FarmaciasModule } from './farmacias/farmacias.module.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { PedidosModule } from './pedidos/pedidos.module.js';
import { ConfiguracionModule } from './configuracion/configuracion.module.js';
import { SupervisionModule } from './supervision/supervision.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

@Controller()
class SaludController {
  @Public()
  @Get('salud')
  salud() {
    return { ok: true };
  }
}

@Module({
  imports: [DbModule, AuthModule, FarmaciasModule, UsuariosModule, InventarioModule, PedidosModule, ConfiguracionModule, CajaModule, ConsultorioModule, SupervisionModule],
  controllers: [SaludController],
})
export class AppModule {}
