/**
 * Fechas de la suscripción. Todas son texto AAAA-MM-DD (sin hora) y se calculan
 * con la zona horaria de las farmacias, para que "hoy" sea el mismo día que ven en Colima
 * aunque el servidor esté en otro país.
 */

export const ZONA_HORARIA = process.env.APP_ZONA_HORARIA ?? 'America/Mexico_City';

/** Días antes del vencimiento en que se avisa al gerente. */
export const DIAS_AVISO = 15;

export const PERIODOS_MESES = [1, 3, 6, 12] as const;
export type PeriodoMeses = (typeof PERIODOS_MESES)[number];

export function hoy(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ZONA_HORARIA,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Suma meses respetando fin de mes: 31 de enero + 1 mes = 28 (o 29) de febrero. */
export function sumarMeses(fecha: string, meses: number): string {
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const total = mes - 1 + meses;
  const nuevoAnio = anio + Math.floor(total / 12);
  const nuevoMes = ((total % 12) + 12) % 12;
  const ultimoDia = new Date(Date.UTC(nuevoAnio, nuevoMes + 1, 0)).getUTCDate();
  const d = Math.min(dia, ultimoDia);
  return `${nuevoAnio}-${String(nuevoMes + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

/** "3 de diciembre de 2027" */
export function fechaLarga(fecha: string): string {
  return new Intl.DateTimeFormat('es-MX', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${fecha}T00:00:00Z`));
}

export type EstadoSuscripcion = 'SIN_VENCIMIENTO' | 'VIGENTE' | 'POR_VENCER' | 'VENCIDA';

export interface Suscripcion {
  estado: EstadoSuscripcion;
  /** Primer día en que la farmacia ya no puede entrar. null = nunca se suspende sola. */
  venceEl: string | null;
  diasRestantes: number | null;
}

export function estadoSuscripcion(venceEl: string | null, hoyStr = hoy()): Suscripcion {
  if (!venceEl) return { estado: 'SIN_VENCIMIENTO', venceEl: null, diasRestantes: null };
  const dias = diasEntre(hoyStr, venceEl);
  const estado = dias <= 0 ? 'VENCIDA' : dias <= DIAS_AVISO ? 'POR_VENCER' : 'VIGENTE';
  return { estado, venceEl, diasRestantes: Math.max(dias, 0) };
}

/**
 * Nueva fecha de vencimiento al pagar: si todavía estaba vigente se suma a lo que le quedaba;
 * si ya venció (o no tenía fecha), cuenta desde hoy.
 */
export function vencimientoTrasPago(venceEl: string | null, meses: number, hoyStr = hoy()): string {
  const base = venceEl && venceEl > hoyStr ? venceEl : hoyStr;
  return sumarMeses(base, meses);
}

/** true si la farmacia ya no puede entrar porque no renovó. */
export const estaVencida = (venceEl: string | null) => estadoSuscripcion(venceEl).estado === 'VENCIDA';

export const mensajeVencida = (venceEl: string) =>
  `La suscripción de tu farmacia venció el ${fechaLarga(venceEl)}. Pide al administrador que la renueve.`;
