import type { FormaPago } from "./dinero";

/** Producto como lo regresa la búsqueda de la caja. */
export interface ArticuloCaja {
  id: string;
  nombre: string;
  sustanciaActiva: string | null;
  concentracion: string | null;
  presentacion: string | null;
  codigoBarras: string | null;
  precio: string;
  existencia: number;
  requiereReceta: boolean;
  esAntibiotico: boolean;
}

export interface Turno {
  id: string;
  abiertoEn: string;
  cerradoEn: string | null;
  fondoInicial: string;
  ventas: number;
  efectivo: string;
  tarjeta: string;
  transferencia: string;
  totalVendido: string;
  efectivoEsperado: string;
}

export interface Corte extends Turno {
  efectivoContado: string;
  diferencia: string;
  nota: string | null;
}

export interface Ticket {
  id: string;
  folio: number;
  creadoEn: string;
  total: string;
  formaPago: FormaPago;
  efectivoRecibido: string | null;
  cambio: string | null;
  estado: "PAGADA" | "CANCELADA";
  motivoCancelacion: string | null;
  cajero: string;
  /** Folio de la receta del consultorio que se surtió, si hubo. */
  recetaFolio: number | null;
  farmacia: { id: string; nombre: string; direccion: string | null; telefono: string | null; logoVersion: string | null };
  items: { descripcion: string; cantidad: number; precioUnitario: string; subtotal: string }[];
}

export interface VentaResumen {
  id: string;
  folio: number;
  creadoEn: string;
  total: string;
  formaPago: FormaPago;
  estado: "PAGADA" | "CANCELADA";
  motivoCancelacion: string | null;
  cajero: string;
  piezas: number;
}

/** Abre el ticket en otra pestaña; esa pestaña manda a imprimir sola. */
export const imprimirTicket = (ventaId: string) => window.open(`/ticket/${ventaId}`, "_blank", "noopener");
