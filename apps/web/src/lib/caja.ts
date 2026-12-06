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
  estante: string | null;
  nivel: number | null;
  espacio: number | null;
  /** Piezas caducadas: no se venden. */
  caducadas: number;
}

/** Piezas que sí se pueden vender (sin las caducadas). */
export const vendibles = (p: Pick<ArticuloCaja, "existencia" | "caducadas">) => p.existencia - (p.caducadas ?? 0);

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
  /** Número del libro de antibióticos y si la farmacia se quedó con la receta. */
  antibioticos: { numero: number; retenida: boolean } | null;
}

/** Médicos para elegir al vender un antibiótico. */
export interface MedicosCaja {
  /** Doctores de la farmacia: su nombre, cédula y domicilio salen de su cuenta. */
  deLaFarmacia: { id: string; nombre: string; cedula: string; domicilio: string | null }[];
  /** Médicos de fuera que ya se anotaron en el libro durante el último año. */
  otros: { nombre: string; cedula: string; domicilio: string | null }[];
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
