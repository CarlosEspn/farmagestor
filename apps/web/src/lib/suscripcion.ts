// Mismas reglas de fechas que el servidor, para mostrar avisos y la fecha que quedará antes de guardar.

export type EstadoSuscripcion = "SIN_VENCIMIENTO" | "VIGENTE" | "POR_VENCER" | "VENCIDA";

export interface Suscripcion {
  estado: EstadoSuscripcion;
  /** Primer día en que la farmacia ya no puede entrar. null = nunca se suspende sola. */
  venceEl: string | null;
  diasRestantes: number | null;
}

export type Tono = "ok" | "alerta" | "peligro" | "neutro";

export const PERIODOS = [
  { meses: 1, nombre: "1 mes" },
  { meses: 3, nombre: "3 meses" },
  { meses: 6, nombre: "6 meses" },
  { meses: 12, nombre: "1 año" },
] as const;

export const nombrePeriodo = (meses: number | null) =>
  meses === null ? "Ilimitada" : (PERIODOS.find((p) => p.meses === meses)?.nombre ?? `${meses} meses`);

const ZONA = "America/Mexico_City";

export function hoy(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

export function sumarMeses(fecha: string, meses: number): string {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const total = mes - 1 + meses;
  const nuevoAnio = anio + Math.floor(total / 12);
  const nuevoMes = ((total % 12) + 12) % 12;
  const ultimoDia = new Date(Date.UTC(nuevoAnio, nuevoMes + 1, 0)).getUTCDate();
  return `${nuevoAnio}-${String(nuevoMes + 1).padStart(2, "0")}-${String(Math.min(dia, ultimoDia)).padStart(2, "0")}`;
}

/** Si sigue vigente se suma a lo que le quedaba; si ya venció, cuenta desde hoy. */
export function vencimientoTrasPago(venceEl: string | null, meses: number): string {
  const h = hoy();
  return sumarMeses(venceEl && venceEl > h ? venceEl : h, meses);
}

/** "3 de diciembre de 2027" */
export function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${fecha}T00:00:00Z`),
  );
}

/** "3 dic 2027" */
export function fechaCorta(fecha: string): string {
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })
    .format(new Date(`${fecha}T00:00:00Z`))
    .replace(".", "");
}

/** Fecha corta de un momento guardado por el servidor (con hora), en hora de México. */
export function fechaDeMomento(iso: string): string {
  return new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short", year: "numeric", timeZone: ZONA })
    .format(new Date(iso))
    .replace(".", "");
}

const cuandoVence = (dias: number) => (dias === 1 ? "mañana" : `en ${dias} días`);

/** Frase corta y color para mostrar cómo va la suscripción. */
export function resumenSuscripcion(s: Suscripcion): { texto: string; tono: Tono } {
  switch (s.estado) {
    case "SIN_VENCIMIENTO":
      return { texto: "Ilimitada", tono: "ok" };
    case "VENCIDA":
      return { texto: `Venció el ${fechaLarga(s.venceEl!)}`, tono: "peligro" };
    case "POR_VENCER":
      return { texto: `Vence ${cuandoVence(s.diasRestantes!)}, el ${fechaLarga(s.venceEl!)}`, tono: "alerta" };
    default:
      return { texto: `Vence el ${fechaLarga(s.venceEl!)}`, tono: "ok" };
  }
}

/** Estado general de la farmacia: la suspensión manual manda sobre el vencimiento. */
export function estadoFarmacia(f: { activa: boolean; suscripcion: Suscripcion }): { texto: string; tono: Tono } {
  if (!f.activa) return { texto: "Suspendida", tono: "neutro" };
  if (f.suscripcion.estado === "VENCIDA") return { texto: "Suscripción vencida", tono: "peligro" };
  return { texto: "Activa", tono: "ok" };
}

export { cuandoVence };
