import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { SessionUser } from '../auth/session.js';
import { DB, type Database } from '../db/db.module.js';
import { farmacias, pagos, usuarios } from '../db/schema.js';
import { estadoSuscripcion, vencimientoTrasPago } from './fechas.js';
import type { AjusteDto, CancelarPagoDto, PagoDto } from './suscripcion.schemas.js';

const quienCancelo = alias(usuarios, 'quien_cancelo');

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

@Injectable()
export class SuscripcionService {
  constructor(@Inject(DB) private readonly db: Database) {}

  /** Historial de pagos y ajustes, del más reciente al más viejo. */
  historial(farmaciaId: string) {
    return this.db
      .select({
        id: pagos.id,
        tipo: pagos.tipo,
        meses: pagos.meses,
        venceAntes: pagos.venceAntes,
        venceDespues: pagos.venceDespues,
        monto: pagos.monto,
        nota: pagos.nota,
        registradoPor: usuarios.nombre,
        creadoEn: pagos.creadoEn,
        canceladoEn: pagos.canceladoEn,
        canceladoPor: quienCancelo.nombre,
        motivoCancelacion: pagos.motivoCancelacion,
      })
      .from(pagos)
      .leftJoin(usuarios, eq(usuarios.id, pagos.registradoPor))
      .leftJoin(quienCancelo, eq(quienCancelo.id, pagos.canceladoPor))
      .where(eq(pagos.farmaciaId, farmaciaId))
      .orderBy(desc(pagos.creadoEn));
  }

  /** Registra que la farmacia pagó y alarga su vigencia (o la deja ilimitada si meses es null). */
  registrarPago(farmaciaId: string, admin: SessionUser, dto: PagoDto) {
    return this.db.transaction(async (tx) => {
      const antes = await this.venceActual(tx, farmaciaId);
      const despues = dto.meses ? vencimientoTrasPago(antes, dto.meses) : null;
      await this.guardar(tx, farmaciaId, despues);
      await tx.insert(pagos).values({
        farmaciaId,
        tipo: 'PAGO',
        meses: dto.meses,
        venceAntes: antes,
        venceDespues: despues,
        monto: dto.monto != null ? dto.monto.toFixed(2) : null,
        nota: dto.nota,
        registradoPor: admin.id,
      });
      return estadoSuscripcion(despues);
    });
  }

  /** El admin pone la fecha a mano (para corregir, regalar días o quitar el vencimiento). */
  ajustar(farmaciaId: string, admin: SessionUser, dto: AjusteDto) {
    return this.db.transaction(async (tx) => {
      const antes = await this.venceActual(tx, farmaciaId);
      await this.guardar(tx, farmaciaId, dto.venceEl);
      await tx.insert(pagos).values({
        farmaciaId,
        tipo: 'AJUSTE',
        venceAntes: antes,
        venceDespues: dto.venceEl,
        nota: dto.nota,
        registradoPor: admin.id,
      });
      return estadoSuscripcion(dto.venceEl);
    });
  }

  /**
   * Cancela un pago (por ejemplo, una devolución). El registro se queda en el historial,
   * deja de contar como dinero cobrado y la fecha de vencimiento regresa a como estaba antes.
   * Solo se puede con el último movimiento, para que las fechas no se revuelvan.
   */
  cancelarPago(farmaciaId: string, pagoId: string, admin: SessionUser, dto: CancelarPagoDto) {
    return this.db.transaction(async (tx) => {
      await this.venceActual(tx, farmaciaId); // bloquea la farmacia mientras se cancela

      const [pago] = await tx
        .select()
        .from(pagos)
        .where(and(eq(pagos.id, pagoId), eq(pagos.farmaciaId, farmaciaId)))
        .limit(1);
      if (!pago) throw new NotFoundException('No existe ese pago en esta farmacia');
      if (pago.canceladoEn) throw new ConflictException('Ese pago ya estaba cancelado');
      if (pago.tipo !== 'PAGO') {
        throw new BadRequestException('Los cambios a mano no se cancelan: usa Cambiar fecha a mano');
      }

      const [ultimo] = await tx
        .select({ id: pagos.id })
        .from(pagos)
        .where(and(eq(pagos.farmaciaId, farmaciaId), isNull(pagos.canceladoEn)))
        .orderBy(desc(pagos.creadoEn))
        .limit(1);
      if (ultimo?.id !== pago.id) {
        throw new ConflictException(
          'Solo se puede cancelar el último movimiento. Si después hubo otro, ajusta la fecha a mano.',
        );
      }

      await this.guardar(tx, farmaciaId, pago.venceAntes);
      await tx
        .update(pagos)
        .set({ canceladoEn: sql`now()`, canceladoPor: admin.id, motivoCancelacion: dto.motivo })
        .where(eq(pagos.id, pago.id));
      return estadoSuscripcion(pago.venceAntes);
    });
  }

  /** Lee la fecha actual bloqueando la fila, para que dos pagos al mismo tiempo no se pisen. */
  private async venceActual(tx: Tx, farmaciaId: string) {
    const [fila] = await tx
      .select({ venceEl: farmacias.venceEl })
      .from(farmacias)
      .where(eq(farmacias.id, farmaciaId))
      .for('update');
    if (!fila) throw new NotFoundException('No existe esa farmacia');
    return fila.venceEl;
  }

  private async guardar(tx: Tx, farmaciaId: string, venceEl: string | null) {
    await tx.update(farmacias).set({ venceEl }).where(eq(farmacias.id, farmaciaId));
  }
}
