import type { Producto } from "./productos";

/** Producto de la lista Por reabastecer, con las piezas vendidas en los últimos 30 y 7 días. */
export interface ProductoReabastecer extends Producto {
  vendidos30: number;
  vendidos7: number;
  /** Si ya está en un pedido que no ha llegado. */
  pedido: { id: string; folio: number; cantidad: number; proveedor: string } | null;
}

export const COBERTURAS = [
  { dias: 7, nombre: "1 semana" },
  { dias: 15, nombre: "2 semanas" },
  { dias: 30, nombre: "1 mes" },
] as const;

export interface Recomendacion {
  /** Lo que falta para llegar al mínimo. */
  paraMinimo: number;
  /** Lo que se vende en los días elegidos, más el mínimo, menos lo que hay. */
  recomendado: number;
  /** Por qué se recomienda esa cantidad, en palabras. */
  nota: string;
}

const piezas = (n: number) => `${n} ${n === 1 ? "pieza" : "piezas"}`;

/**
 * Recomendación de compra para que alcance `dias` de venta y quede el mínimo de reserva.
 * Se usa el ritmo más alto entre el último mes y la última semana, para no quedarse corto
 * si algo se empezó a vender más.
 */
export function recomendar(p: ProductoReabastecer, dias: number): Recomendacion {
  const paraMinimo = Math.max(p.stockMinimo - p.existencia, 0);
  const ventaEsperada = Math.max((p.vendidos30 * dias) / 30, (p.vendidos7 * dias) / 7);
  // Se redondea a centésimos antes de subir al entero, para que 12.000001 no se vuelva 13.
  const necesario = Math.round((ventaEsperada + p.stockMinimo - p.existencia) * 100) / 100;
  // El mínimo es la señal para volver a pedir: si ya llegó a él, se recomienda al menos 1.
  const recomendado = Math.max(Math.ceil(necesario), 1);
  return { paraMinimo, recomendado, nota: nota(p, recomendado) };
}

function nota(p: ProductoReabastecer, recomendado: number): string {
  const { vendidos30: mes, vendidos7: semana } = p;
  if (mes === 0) {
    return p.existencia >= p.stockMinimo
      ? `No se vendió en el último mes y está justo en su mínimo: con ${piezas(recomendado)} queda arriba.`
      : "No se vendió en el último mes. Solo se completa el mínimo.";
  }
  const porSemana = Math.round((mes / 30) * 7);
  if (semana >= 3 && semana / 7 > (mes / 30) * 1.5) {
    return `Se está vendiendo más: ${piezas(semana)} en la última semana (${mes} en el mes). Se calculó con el ritmo de la semana.`;
  }
  if (porSemana >= 5) return `Se vendió bien: ${piezas(mes)} en el último mes, unas ${porSemana} por semana.`;
  if (porSemana >= 1) return `Venta regular: ${piezas(mes)} en el último mes, unas ${porSemana} por semana.`;
  return `Se vende poco: ${piezas(mes)} en el último mes.`;
}
