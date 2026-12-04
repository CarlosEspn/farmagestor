import type { Cell, Row } from "write-excel-file/browser";
import { descripcion } from "./productos";
import type { ProductoReabastecer, Recomendacion } from "./recomendacion";
import { fechaLarga, hoy } from "./suscripcion";

export interface RenglonPedido {
  producto: ProductoReabastecer;
  recomendacion: Recomendacion;
  /** Lo que el gerente decidió pedir (puede ser distinto de lo recomendado). */
  cantidad: number;
}

const encabezado = {
  fontWeight: "bold",
  backgroundColor: "#e6ebf5",
  textColor: "#1b2f5e",
  bottomBorderStyle: "thin",
  bottomBorderColor: "#1b2f5e",
  wrap: true,
  alignVertical: "center",
} as const;

const COLUMNAS = 10;

/**
 * Arma y descarga el Excel del pedido con los productos marcados: lo que falta para el mínimo,
 * lo recomendado según las ventas, lo que se va a pedir y la nota que explica la recomendación.
 */
export async function descargarPedidoExcel(farmacia: string, cobertura: string, renglones: RenglonPedido[]) {
  // La librería solo se carga cuando se usa, para no hacer más pesada la página.
  const { default: writeExcelFile } = await import("write-excel-file/browser");

  const primeraFila = 7;
  const ultimaFila = primeraFila + renglones.length - 1;
  const vacio = (n: number): Cell[] => Array.from({ length: n }, () => null);
  const titulo = (value: string, extra: object = {}): Row => [{ value, columnSpan: COLUMNAS, ...extra }, ...vacio(COLUMNAS - 1)];
  const derecha = (value: string) => ({ value, ...encabezado, align: "right" as const });

  const filas: Row[] = [
    titulo("Pedido de reabastecimiento", { fontWeight: "bold", fontSize: 14 }),
    titulo(farmacia),
    titulo(`Fecha: ${fechaLarga(hoy())}`),
    titulo(
      `Recomendado: venta esperada en ${cobertura} (ritmo más alto entre el mes y la semana) + mínimo − existencia.`,
      { textColor: "#566070" },
    ),
    [],
    [
      { value: "Producto", ...encabezado },
      { value: "Código de barras", ...encabezado },
      derecha("Existencia"),
      derecha("Mínimo"),
      derecha("Para llegar al mínimo"),
      derecha("Vendidos 30 días"),
      derecha("Vendidos 7 días"),
      derecha("Recomendado"),
      derecha("A pedir"),
      { value: "Por qué se recomienda", ...encabezado, indent: 1 },
    ],
    ...renglones.map(({ producto: p, recomendacion: r, cantidad }): Row => [
      { value: descripcion(p), wrap: true, alignVertical: "top" },
      // Como texto, para que Excel no lo convierta en número raro (7.5E+12).
      { value: p.codigoBarras ?? "", type: String, format: "@", alignVertical: "top" },
      { value: p.existencia, type: Number, alignVertical: "top" },
      { value: p.stockMinimo, type: Number, alignVertical: "top" },
      { value: r.paraMinimo, type: Number, alignVertical: "top" },
      { value: p.vendidos30, type: Number, alignVertical: "top" },
      { value: p.vendidos7, type: Number, alignVertical: "top" },
      { value: r.recomendado, type: Number, alignVertical: "top" },
      { value: cantidad, type: Number, fontWeight: "bold", alignVertical: "top" },
      { value: r.nota, wrap: true, alignVertical: "top", textColor: "#566070", indent: 1 },
    ]),
    [
      { value: "Total de piezas a pedir", fontWeight: "bold", topBorderStyle: "thin", columnSpan: 8 },
      ...vacio(7),
      // Fórmula: si cambian una cantidad en Excel, el total se actualiza solo.
      { value: `SUM(I${primeraFila}:I${ultimaFila})`, type: "Formula", fontWeight: "bold", topBorderStyle: "thin" },
      { value: "", topBorderStyle: "thin" },
    ],
  ];

  await writeExcelFile(
    filas,
    {
      sheet: "Pedido",
      // Medidas pensadas para que quepa en una hoja horizontal.
      columns: [
        { width: 24 },
        { width: 14 },
        { width: 10 },
        { width: 8 },
        { width: 8 },
        { width: 9 },
        { width: 9 },
        { width: 13 },
        { width: 8 },
        { width: 26 },
      ],
      stickyRowsCount: 6,
      // Horizontal para que quepa a lo ancho de la hoja al imprimir.
      orientation: "landscape",
    },
    { fontFamily: "Calibri", fontSize: 11 },
  ).toFile(`pedido-reabastecer-${hoy()}.xlsx`);
}
