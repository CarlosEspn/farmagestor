export interface Producto {
  id: string;
  nombre: string;
  sustanciaActiva: string | null;
  concentracion: string | null;
  presentacion: string | null;
  categoria: string | null;
  codigoBarras: string | null;
  precio: string;
  existencia: number;
  stockMinimo: number;
  requiereReceta: boolean;
  esAntibiotico: boolean;
  activo: boolean;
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
