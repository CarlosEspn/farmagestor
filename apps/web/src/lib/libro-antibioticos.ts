import type { Row } from "write-excel-file/browser";
import { fechaCorta } from "./suscripcion";

export type TipoMovimiento = "ALTA" | "ENTRADA" | "VENTA" | "CANCELACION" | "AJUSTE" | "MERMA";

export interface Antibiotico {
  id: string;
  nombre: string;
  sustanciaActiva: string | null;
  concentracion: string | null;
  presentacion: string | null;
  existencia: number;
  activo: boolean;
}

/** Un renglón del libro: un movimiento de un antibiótico. */
export interface MovimientoLibro {
  id: string;
  fecha: string;
  tipo: TipoMovimiento;
  cantidad: number;
  existenciaDespues: number;
  motivo: string | null;
  productoId: string;
  nombre: string;
  sustanciaActiva: string | null;
  concentracion: string | null;
  presentacion: string | null;
  usuario: string | null;
  ventaId: string | null;
  ventaFolio: number | null;
  numero: number | null;
  medicoNombre: string | null;
  medicoCedula: string | null;
  medicoDomicilio: string | null;
  fechaReceta: string | null;
  recetaRetenida: boolean | null;
}

export interface Libro {
  desde: string;
  hasta: string;
  antibioticos: Antibiotico[];
  movimientos: MovimientoLibro[];
  mas: boolean;
}

export const NOMBRE_MOVIMIENTO: Record<TipoMovimiento, string> = {
  ALTA: "Alta del producto",
  ENTRADA: "Entrada (compra)",
  VENTA: "Venta con receta",
  CANCELACION: "Regresó (venta cancelada)",
  AJUSTE: "Ajuste de existencia",
  MERMA: "Baja (caducado o dañado)",
};

/** "Amoxil (Amoxicilina) 500 mg" */
export const nombreAntibiotico = (m: Pick<MovimientoLibro, "nombre" | "sustanciaActiva" | "concentracion">) =>
  [
    m.nombre,
    m.sustanciaActiva && m.sustanciaActiva.toLowerCase() !== m.nombre.toLowerCase() ? `(${m.sustanciaActiva})` : null,
    m.concentracion,
  ]
    .filter(Boolean)
    .join(" ");

/** Datos de la receta o el motivo del movimiento, en una frase. */
export function detalleMovimiento(m: MovimientoLibro) {
  if (m.tipo === "VENTA" || m.tipo === "CANCELACION") {
    const partes: string[] = [];
    if (m.ventaFolio) partes.push(`Venta ${m.ventaFolio}`);
    if (m.medicoNombre) partes.push(`${m.medicoNombre}, cédula ${m.medicoCedula}`);
    if (m.fechaReceta) partes.push(`Receta del ${fechaCorta(m.fechaReceta)}`);
    if (m.recetaRetenida === true) partes.push("Se quedó la receta");
    if (m.recetaRetenida === false) {
      partes.push(`Se selló y se regresó la receta${m.medicoDomicilio ? `. Domicilio del médico: ${m.medicoDomicilio}` : ""}`);
    }
    if (m.tipo === "CANCELACION") partes.push(m.motivo ?? "Venta cancelada");
    return partes.join(". ");
  }
  return m.motivo ?? "";
}

const signo = (n: number) => (n > 0 ? `+${n}` : String(n));

export async function descargarLibroExcel(
  farmacia: string,
  periodo: string,
  nombreArchivo: string,
  movimientos: MovimientoLibro[],
  momento: (iso: string) => string,
) {
  const { default: writeExcelFile } = await import("write-excel-file/browser");
  const encabezado = {
    fontWeight: "bold" as const,
    backgroundColor: "#e6ebf5",
    textColor: "#1b2f5e",
    bottomBorderStyle: "thin" as const,
    wrap: true,
  };
  const filas: Row[] = [
    [{ value: "Libro de control de antibióticos", fontWeight: "bold", fontSize: 14 }],
    [{ value: farmacia }],
    [{ value: periodo }],
    [],
    [
      { value: "Registro", ...encabezado },
      { value: "Fecha", ...encabezado },
      { value: "Movimiento", ...encabezado },
      { value: "Antibiótico", ...encabezado },
      { value: "Presentación", ...encabezado },
      { value: "Cantidad", ...encabezado, align: "right" },
      { value: "Existencia", ...encabezado, align: "right" },
      { value: "Receta / detalle", ...encabezado },
      { value: "Lo registró", ...encabezado },
    ],
    ...movimientos.map((m): Row => [
      m.numero ? { value: m.numero, type: Number } : null,
      { value: momento(m.fecha) },
      { value: NOMBRE_MOVIMIENTO[m.tipo] },
      { value: nombreAntibiotico(m), wrap: true },
      { value: m.presentacion ?? "" },
      { value: signo(m.cantidad), align: "right" },
      { value: m.existenciaDespues, type: Number },
      { value: detalleMovimiento(m), wrap: true },
      { value: m.usuario ?? "" },
    ]),
  ];
  await writeExcelFile(
    filas,
    {
      sheet: "Antibióticos",
      columns: [{ width: 9 }, { width: 18 }, { width: 20 }, { width: 28 }, { width: 16 }, { width: 9 }, { width: 10 }, { width: 50 }, { width: 18 }],
      stickyRowsCount: 5,
      orientation: "landscape",
    },
    { fontFamily: "Calibri", fontSize: 11 },
  ).toFile(`libro-antibioticos-${nombreArchivo}.xlsx`);
}
