import { descripcion } from "@/lib/productos";

export interface Proveedor {
  id: string;
  nombre: string;
  telefono: string | null;
  agente: string | null;
  /** 1 = lunes … 7 = domingo. */
  diasVisita: number[];
  rfc: string | null;
  direccion: string | null;
  activo: boolean;
  /** Pedidos que todavía no llegan. */
  pendientes: number;
}

export type EstadoPedido = "PENDIENTE" | "RECIBIDO" | "CANCELADO";

export interface PedidoResumen {
  id: string;
  folio: number;
  estado: EstadoPedido;
  nota: string | null;
  creadoEn: string;
  recibidoEn: string | null;
  canceladoEn: string | null;
  proveedorId: string;
  proveedor: string;
  productos: number;
  piezas: number;
  piezasRecibidas: number;
  total: string;
}

export interface RenglonPedido {
  productoId: string;
  nombre: string;
  concentracion: string | null;
  presentacion: string | null;
  codigoBarras: string | null;
  existencia: number;
  stockMinimo: number;
  costoActual: string | null;
  cantidad: number;
  cantidadRecibida: number | null;
  costoUnitario: string | null;
}

export interface Pedido {
  id: string;
  folio: number;
  estado: EstadoPedido;
  nota: string | null;
  creadoEn: string;
  creadoPor: string;
  recibidoEn: string | null;
  recibidoPor: string | null;
  canceladoEn: string | null;
  canceladoPor: string | null;
  farmacia: string;
  proveedor: Pick<Proveedor, "id" | "nombre" | "telefono" | "agente" | "diasVisita">;
  items: RenglonPedido[];
}

export const DIAS = [
  { valor: 1, corto: "Lun", nombre: "lunes" },
  { valor: 2, corto: "Mar", nombre: "martes" },
  { valor: 3, corto: "Mié", nombre: "miércoles" },
  { valor: 4, corto: "Jue", nombre: "jueves" },
  { valor: 5, corto: "Vie", nombre: "viernes" },
  { valor: 6, corto: "Sáb", nombre: "sábado" },
  { valor: 7, corto: "Dom", nombre: "domingo" },
] as const;

/** "lunes y jueves", "lunes, miércoles y viernes". */
export function textoDias(dias: number[]) {
  const nombres = DIAS.filter((d) => dias.includes(d.valor)).map((d) => d.nombre);
  if (nombres.length === 7) return "todos los días";
  return nombres.length <= 1 ? (nombres[0] ?? "") : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
}

/** Hoy (hora de México), de 1 = lunes a 7 = domingo. */
export function diaDeHoy() {
  const nombre = new Intl.DateTimeFormat("en-US", { weekday: "short", timeZone: "America/Mexico_City" }).format(new Date());
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(nombre) + 1;
}

export const pasaHoy = (p: Pick<Proveedor, "diasVisita">) => p.diasVisita.includes(diaDeHoy());

/** "Nadro (pasa hoy)" para las listas de proveedores. */
export const nombreParaElegir = (p: Pick<Proveedor, "nombre" | "diasVisita">) => `${p.nombre}${pasaHoy(p) ? " (pasa hoy)" : ""}`;

/** El mensaje que se le manda al proveedor por WhatsApp. */
export function mensajePedido(p: Pick<Pedido, "folio" | "farmacia" | "nota" | "proveedor" | "items">) {
  const piezas = p.items.reduce((s, i) => s + i.cantidad, 0);
  const lineas = [
    `Hola${p.proveedor.agente ? ` ${p.proveedor.agente}` : ""}, le mando el pedido ${p.folio} de ${p.farmacia}:`,
    "",
    ...p.items.map((i) => `• ${i.cantidad} ${descripcion(i)}${i.codigoBarras ? ` (${i.codigoBarras})` : ""}`),
    "",
    `Son ${p.items.length} ${p.items.length === 1 ? "producto" : "productos"}, ${piezas} ${piezas === 1 ? "pieza" : "piezas"}.`,
    ...(p.nota ? [`Nota: ${p.nota}`] : []),
    "Gracias.",
  ];
  return lineas.join("\n");
}

/** Abre WhatsApp con el mensaje listo; sin teléfono, WhatsApp pide elegir el contacto. */
export function ligaWhatsApp(telefono: string | null, texto: string) {
  let numero = (telefono ?? "").replace(/\D/g, "");
  if (numero.length === 10) numero = `52${numero}`;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export const NOMBRE_ESTADO: Record<EstadoPedido, string> = {
  PENDIENTE: "Por llegar",
  RECIBIDO: "Recibido",
  CANCELADO: "Cancelado",
};
