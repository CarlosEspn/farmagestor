import { BadRequestException } from '@nestjs/common';
import type { SessionUser } from '../auth/session.js';

/**
 * El dinero se suma en centavos (números enteros) para que no aparezcan errores
 * como 0.1 + 0.2 = 0.30000000000000004. En la base se guarda como "123.45".
 */
export const aCentavos = (valor: string | number) => Math.round(Number(valor) * 100);
export const aPesos = (centavos: number) => (centavos / 100).toFixed(2);

/** Farmacia de quien hace la petición (cajero, gerente o doctor). */
export function farmaciaDe(user: SessionUser): string {
  if (!user.farmaciaId) throw new BadRequestException('Tu cuenta no pertenece a una farmacia');
  return user.farmaciaId;
}
