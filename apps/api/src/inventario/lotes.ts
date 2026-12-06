import { and, asc, eq, gt, inArray, sql } from 'drizzle-orm';
import type { Database } from '../db/db.module.js';
import { consumosLote, lotes, productos } from '../db/schema.js';
import { hoy } from '../suscripcion/fechas.js';

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
type Conexion = Database | Tx;

/** "2027-03" (mes impreso en la caja) → "2027-03-31": la medicina sirve hasta el último día de ese mes. */
export function finDeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

/** Mes actual en México, "2026-12". */
export const mesActual = () => hoy().slice(0, 7);

/** Por producto: piezas caducadas (no se pueden vender). */
export async function caducadasPorProducto(db: Conexion, productoIds: string[]) {
  if (productoIds.length === 0) return new Map<string, number>();
  const filas = await db
    .select({ productoId: lotes.productoId, piezas: sql<number>`coalesce(sum(${lotes.existencia}), 0)::int` })
    .from(lotes)
    .where(and(inArray(lotes.productoId, productoIds), gt(lotes.existencia, 0), sql`${lotes.caduca} < ${hoy()}::date`))
    .groupBy(lotes.productoId);
  return new Map(filas.map((f) => [f.productoId, f.piezas]));
}

/** Suma de piezas con caducidad anotada de un producto (bloquea los lotes para cambiarlos). */
async function lotesDe(tx: Tx, productoId: string) {
  return tx
    .select()
    .from(lotes)
    .where(and(eq(lotes.productoId, productoId), gt(lotes.existencia, 0)))
    .orderBy(asc(lotes.caduca), asc(lotes.creadoEn))
    .for('update');
}

/**
 * Descuenta una venta de los lotes: primero las piezas sin caducidad anotada (son las que ya estaban
 * antes de anotar lotes), luego "lo que caduca primero sale primero", sin tocar lo caducado.
 * `existenciaAntes` es la existencia del producto antes de la venta.
 */
export async function descontarVenta(tx: Tx, productoId: string, existenciaAntes: number, cantidad: number, ventaId: string) {
  const lista = await lotesDe(tx, productoId);
  const conLote = lista.reduce((s, l) => s + l.existencia, 0);
  let falta = cantidad - Math.max(existenciaAntes - conLote, 0);
  const hoyStr = hoy();
  for (const lote of lista) {
    if (falta <= 0) break;
    if (lote.caduca < hoyStr) continue;
    const toma = Math.min(lote.existencia, falta);
    await tx.update(lotes).set({ existencia: lote.existencia - toma }).where(eq(lotes.id, lote.id));
    await tx.insert(consumosLote).values({ ventaId, loteId: lote.id, cantidad: toma });
    falta -= toma;
  }
}

/** Al cancelar una venta, las piezas regresan a los lotes de donde salieron. */
export async function regresarVenta(tx: Tx, ventaId: string) {
  const consumos = await tx.select().from(consumosLote).where(eq(consumosLote.ventaId, ventaId));
  for (const c of consumos) {
    await tx
      .update(lotes)
      .set({ existencia: sql`${lotes.existencia} + ${c.cantidad}` })
      .where(eq(lotes.id, c.loteId));
  }
}

/**
 * Después de bajar la existencia de un producto (ajuste), los lotes no pueden sumar más que la existencia:
 * se quita lo que sobre empezando por lo que caduca primero.
 */
export async function recortarLotes(tx: Tx, productoId: string) {
  const [producto] = await tx.select({ existencia: productos.existencia }).from(productos).where(eq(productos.id, productoId));
  const lista = await lotesDe(tx, productoId);
  let sobra = lista.reduce((s, l) => s + l.existencia, 0) - producto.existencia;
  for (const lote of lista) {
    if (sobra <= 0) break;
    const quita = Math.min(lote.existencia, sobra);
    await tx.update(lotes).set({ existencia: lote.existencia - quita }).where(eq(lotes.id, lote.id));
    sobra -= quita;
  }
}

/** Piezas del producto que todavía no tienen caducidad anotada. */
export async function sinCaducidad(db: Conexion, productoId: string, existencia: number) {
  const [{ conLote }] = await db
    .select({ conLote: sql<number>`coalesce(sum(${lotes.existencia}), 0)::int` })
    .from(lotes)
    .where(eq(lotes.productoId, productoId));
  return Math.max(existencia - conLote, 0);
}
