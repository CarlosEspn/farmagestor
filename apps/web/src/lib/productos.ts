export interface Producto {
  id: string;
  nombre: string;
  sustanciaActiva: string | null;
  concentracion: string | null;
  presentacion: string | null;
  categoria: string | null;
  codigoBarras: string | null;
  precio: string;
  /** Lo que le cuesta a la farmacia cada pieza (promedio). Solo llega al gerente. */
  costo: string | null;
  existencia: number;
  stockMinimo: number;
  requiereReceta: boolean;
  esAntibiotico: boolean;
  activo: boolean;
  estante: string | null;
  nivel: number | null;
  espacio: number | null;
  /** Fecha del lote que caduca primero de lo que queda (null si no hay caducidades anotadas). */
  proximaCaducidad?: string | null;
  /** Piezas que ya caducaron. */
  caducadas?: number;
}

export interface Ubicacion {
  estante: string | null;
  nivel: number | null;
  espacio: number | null;
}

/** "Estante 3, nivel 2, espacio 4" o "Refri, nivel 1". Vacío si no tiene ubicación. */
export function ubicacion(u: Ubicacion): string {
  const partes: string[] = [];
  if (u.estante) partes.push(/^\d+$/.test(u.estante) ? `estante ${u.estante}` : u.estante);
  if (u.nivel != null) partes.push(`nivel ${u.nivel}`);
  if (u.espacio != null) partes.push(`espacio ${u.espacio}`);
  const t = partes.join(", ");
  return t ? `${t.charAt(0).toUpperCase()}${t.slice(1)}` : "";
}

/** "2027-03-31" → "mar 2027" (como viene impreso: mes y año). */
export function mesCaducidad(fecha: string): string {
  return new Intl.DateTimeFormat("es-MX", { month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${fecha}T00:00:00Z`))
    .replace(".", "");
}

/** Rojo si ya caducó, ámbar si caduca en los próximos 3 meses, gris si falta más. */
export function estadoCaducidad(fecha: string, hoyStr: string, limite3Meses: string) {
  if (fecha < hoyStr) return { tono: "peligro" as const, texto: `Caducó ${mesCaducidad(fecha)}` };
  if (fecha <= limite3Meses) return { tono: "alerta" as const, texto: `Caduca ${mesCaducidad(fecha)}` };
  return { tono: "neutro" as const, texto: `Caduca ${mesCaducidad(fecha)}` };
}

/** Último día del mes dentro de `meses` meses ("3 meses" incluye todo el tercer mes). */
export function limiteMeses(hoyStr: string, meses: number): string {
  const [a, m] = hoyStr.split("-").map(Number);
  const fin = new Date(Date.UTC(a, m - 1 + meses + 1, 0));
  return fin.toISOString().slice(0, 10);
}

/** "Paracetamol 500 mg tabletas" */
export const descripcion = (p: Pick<Producto, "nombre" | "concentracion" | "presentacion">) =>
  [p.nombre, p.concentracion, p.presentacion].filter(Boolean).join(" ");

/** Color y texto del estado de existencia: verde hay, ámbar en el mínimo, rojo agotado. */
export function estadoExistencia(existencia: number, minimo: number) {
  if (existencia <= 0) return { tono: "peligro" as const, texto: "Agotado" };
  if (existencia <= minimo) return { tono: "alerta" as const, texto: "Por reabastecer" };
  return { tono: "ok" as const, texto: "Hay existencia" };
}

/** Cuántos productos hay en cada pestaña del inventario y cuántos lotes caducados o por caducar. */
export interface Contadores {
  activos: number;
  reabastecer: number;
  inactivos: number;
  caducados: number;
  piezasCaducadas: number;
  porCaducar: number;
  /** Productos activos sin costo anotado. */
  sinCosto: number;
  /** Pedidos a proveedores que todavía no llegan. */
  pedidosPorLlegar: number;
  /** Con cuántos meses de anticipación avisa la farmacia lo que va a caducar. */
  mesesCaducidad: number;
}

/** Cuánto se gana por pieza y qué parte del precio es. null si falta el costo o el precio. */
export function gananciaPieza(costo: string | number | null | undefined, precio: string | number | null | undefined) {
  if (costo === null || costo === undefined || costo === "" || precio === null || precio === undefined || precio === "") return null;
  const c = Math.round(Number(costo) * 100);
  const p = Math.round(Number(precio) * 100);
  if (!Number.isFinite(c) || !Number.isFinite(p) || p <= 0) return null;
  return { ganancia: (p - c) / 100, margen: Math.round(((p - c) / p) * 1000) / 10 };
}

/** Igual que en el servidor: lo que valía lo que había más lo que llegó, entre todas las piezas. */
export function costoPromedio(costoActual: string | null, existencia: number, cantidad: number, costoCompra: number) {
  if (costoActual === null || existencia <= 0) return costoCompra;
  const centavos = Math.round(Number(costoActual) * 100) * existencia + Math.round(costoCompra * 100) * cantidad;
  return Math.round(centavos / (existencia + cantidad)) / 100;
}
