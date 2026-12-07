import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { SessionUser } from '../auth/session.js';
import { anotar, pesos } from '../bitacora/bitacora.js';
import { farmaciaDe } from '../common/dinero.js';
import { DB, type Database } from '../db/db.module.js';
import { farmacias } from '../db/schema.js';
import { ajustesDe, completar, soloGuardados, type Ajustes, type CambioAjustesDto } from './ajustes.js';

const PEDIR_TEXTO = { NO: 'no se pide', OPCIONAL: 'opcional', OBLIGATORIO: 'obligatorio' } as const;

/** Para el historial: qué cambió, en palabras. */
function cambios(antes: Ajustes, despues: Ajustes): string[] {
  const formas = (f: Ajustes['formasPago']) =>
    [f.efectivo && 'efectivo', f.tarjeta && 'tarjeta', f.transferencia && 'transferencia'].filter(Boolean).join(', ');
  return [
    formas(antes.formasPago) !== formas(despues.formasPago) && `formas de pago: ${formas(despues.formasPago)}`,
    antes.autorizacionTarjeta !== despues.autorizacionTarjeta &&
      `número de autorización con tarjeta: ${PEDIR_TEXTO[despues.autorizacionTarjeta]}`,
    antes.referenciaTransferencia !== despues.referenciaTransferencia &&
      `referencia de transferencia: ${PEDIR_TEXTO[despues.referenciaTransferencia]}`,
    antes.cuadrarTerminal !== despues.cuadrarTerminal &&
      (despues.cuadrarTerminal ? 'en el corte se cuadra la terminal' : 'en el corte ya no se cuadra la terminal'),
    antes.fondoSugerido !== despues.fondoSugerido &&
      `fondo sugerido: ${despues.fondoSugerido === null ? 'ninguno' : pesos(despues.fondoSugerido)}`,
    antes.pieTicket !== despues.pieTicket && 'mensaje del ticket',
    antes.mesesCaducidad !== despues.mesesCaducidad &&
      `aviso de caducidad: ${despues.mesesCaducidad} ${despues.mesesCaducidad === 1 ? 'mes' : 'meses'} antes`,
  ].filter((x): x is string => !!x);
}

@Injectable()
export class ConfiguracionService {
  constructor(@Inject(DB) private readonly db: Database) {}

  leer(user: SessionUser) {
    return ajustesDe(this.db, farmaciaDe(user));
  }

  cambiar(user: SessionUser, dto: CambioAjustesDto) {
    const farmaciaId = farmaciaDe(user);
    return this.db.transaction(async (tx) => {
      const [f] = await tx.select({ ajustes: farmacias.ajustes }).from(farmacias).where(eq(farmacias.id, farmaciaId)).for('update');
      const antes = completar(f?.ajustes);
      // Se guarda solo lo que el gerente ha elegido; lo demás sigue el valor de siempre.
      const elegidos = Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined));
      const guardar = soloGuardados({ ...soloGuardados(f?.ajustes), ...elegidos });
      const despues = completar(guardar);
      await tx.update(farmacias).set({ ajustes: guardar }).where(eq(farmacias.id, farmaciaId));
      const lista = cambios(antes, despues);
      if (lista.length) {
        await anotar(tx, { id: user.id, farmaciaId }, {
          tipo: 'CONFIGURACION_CAMBIADA',
          descripcion: `Cambió la configuración: ${lista.join('; ')}`,
        });
      }
      return despues;
    });
  }
}
