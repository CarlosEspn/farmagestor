const formato = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

/** "$1,234.50" */
export const pesos = (valor: number | string) => formato.format(Number(valor));

/** Sumar en centavos evita errores de decimales (0.1 + 0.2). */
export const aCentavos = (valor: number | string) => Math.round(Number(valor) * 100);

/** Hora corta en México: "8:05 p.m." */
export const hora = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { hour: "numeric", minute: "2-digit", timeZone: "America/Mexico_City" }).format(
    new Date(iso),
  );

/** Fecha y hora para tickets: "3 dic 2026, 8:05 p.m." */
export const fechaHora = (iso: string) =>
  `${new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "America/Mexico_City" })
    .format(new Date(iso))
    .replace(".", "")}, ${hora(iso)}`;

export const FORMAS_PAGO = [
  { valor: "EFECTIVO", nombre: "Efectivo" },
  { valor: "TARJETA", nombre: "Tarjeta" },
  { valor: "TRANSFERENCIA", nombre: "Transferencia" },
] as const;
export type FormaPago = (typeof FORMAS_PAGO)[number]["valor"];
export const nombreFormaPago = (f: string) => FORMAS_PAGO.find((x) => x.valor === f)?.nombre ?? f;
