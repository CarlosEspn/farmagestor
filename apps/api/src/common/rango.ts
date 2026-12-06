import { BadRequestException } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PgColumn } from 'drizzle-orm/pg-core';
import { diasEntre, hoy, ZONA_HORARIA } from '../suscripcion/fechas.js';

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export interface Rango {
  desde: string;
  hasta: string;
}

/** Días a revisar (hora de México). Sin fechas, hoy. Hasta un año. */
export function rango(desde?: string, hasta?: string): Rango {
  const d = desde && FECHA.test(desde) ? desde : hoy();
  const h = hasta && FECHA.test(hasta) ? hasta : d;
  if (h < d) throw new BadRequestException('La fecha final va antes que la inicial');
  if (diasEntre(d, h) > 366) throw new BadRequestException('Elige a lo mucho un año');
  return { desde: d, hasta: h };
}

/** La fecha (hora de México) de esa columna cae dentro del rango. */
export const enRango = (col: PgColumn, r: Rango) =>
  sql`(${col} at time zone ${ZONA_HORARIA})::date between ${r.desde}::date and ${r.hasta}::date`;
