"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { NumeroAnimado, usePildora, type Bordes } from "@/components/movimiento";
import { claseOpcion, Entrada, GrupoOpciones, Selector } from "@/components/ui";
import { api, NOMBRE_ROL, type Rol } from "@/lib/api";
import { aCentavos, hora, pesos, type FormaPago } from "@/lib/dinero";
import type { Sexo } from "@/lib/consultorio";
import { hoy } from "@/lib/suscripcion";

// ---------- Lo que manda el servidor ----------

export interface Empleado {
  id: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
}

export interface TurnoResumen {
  id: string;
  abiertoEn: string;
  cerradoEn: string | null;
  diferencia: string | null;
}

export interface ResumenCajero {
  id: string;
  nombre: string;
  rol: Rol;
  ventas: number;
  vendido: string;
  efectivo: string;
  tarjeta: string;
  transferencia: string;
  canceladas: number;
  montoCancelado: string;
  quitados: number;
  montoQuitado: string;
  primera: string | null;
  ultima: string | null;
  turnos: TurnoResumen[];
}

export interface ResumenDoctor {
  id: string;
  nombre: string;
  consultas: number;
  pacientes: number;
  recetas: number;
  surtidas: number;
  primera: string;
  ultima: string;
}

export interface Resumen {
  desde: string;
  hasta: string;
  totales: {
    vendido: string;
    ventas: number;
    canceladas: number;
    montoCancelado: string;
    quitados: number;
    montoQuitado: string;
    consultas: number;
  };
  cajeros: ResumenCajero[];
  doctores: ResumenDoctor[];
}

export interface VentaSupervision {
  id: string;
  folio: number;
  creadoEn: string;
  total: string;
  formaPago: FormaPago;
  /** Número de autorización (tarjeta) o referencia (transferencia), si se anotó. */
  referenciaPago: string | null;
  estado: "PAGADA" | "CANCELADA";
  cajero: string;
  cajeroId: string;
  piezas: number;
  motivoCancelacion: string | null;
  canceladaEn: string | null;
  canceladaPor: string | null;
  recetaFolio: number | null;
}

export interface TurnoSupervision {
  id: string;
  usuarioId: string;
  cajero: string;
  abiertoEn: string;
  cerradoEn: string | null;
  fondoInicial: string;
  ventas: number;
  efectivo: string;
  tarjeta: string;
  transferencia: string;
  totalVendido: string;
  efectivoEsperado: string;
  efectivoContado: string | null;
  diferencia: string | null;
  /** Lo que dijo el reporte de la terminal en el corte, y contra lo cobrado con tarjeta. */
  tarjetaTerminal: string | null;
  diferenciaTarjeta: string | null;
  nota: string | null;
}

export interface ConsultaSupervision {
  id: string;
  creadoEn: string;
  motivo: string;
  diagnostico: string | null;
  doctor: { id: string; nombre: string };
  paciente: { id: string; nombre: string; sexo: Sexo | null; fechaNacimiento: string | null };
  recetaFolio: number | null;
  surtida: boolean;
}

export interface Evento {
  id: string;
  creadoEn: string;
  tipo: string;
  descripcion: string;
  monto: string | null;
  ventaId: string | null;
  consultaId: string | null;
  productoId: string | null;
  usuarioId: string | null;
  usuario: string | null;
  rol: Rol | null;
  cursor: string;
}

// ---------- Fechas ----------

/** "2026-12-05" + 1 → "2026-12-06" */
export function sumarDias(fecha: string, dias: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Lunes de la semana de esa fecha. */
const lunesDe = (fecha: string) => {
  const dia = new Date(`${fecha}T12:00:00Z`).getUTCDay(); // 0 = domingo
  return sumarDias(fecha, dia === 0 ? -6 : 1 - dia);
};

export type Periodo = "hoy" | "ayer" | "semana" | "mes" | "dias";

export const PERIODOS: { valor: Periodo; nombre: string }[] = [
  { valor: "hoy", nombre: "Hoy" },
  { valor: "ayer", nombre: "Ayer" },
  { valor: "semana", nombre: "Esta semana" },
  { valor: "mes", nombre: "Este mes" },
  { valor: "dias", nombre: "Elegir días" },
];

function rangoDe(p: Exclude<Periodo, "dias">) {
  const h = hoy();
  if (p === "ayer") return { desde: sumarDias(h, -1), hasta: sumarDias(h, -1) };
  if (p === "semana") return { desde: lunesDe(h), hasta: h };
  if (p === "mes") return { desde: `${h.slice(0, 8)}01`, hasta: h };
  return { desde: h, hasta: h };
}

function periodoDe(desde: string, hasta: string): Periodo {
  for (const p of ["hoy", "ayer", "semana", "mes"] as const) {
    const r = rangoDe(p);
    if (r.desde === desde && r.hasta === hasta) return p;
  }
  return "dias";
}

const fmtDia = (fecha: string, opciones: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("es-MX", { ...opciones, timeZone: "UTC" }).format(new Date(`${fecha}T12:00:00Z`));

/** "hoy, sábado 5 de diciembre" / "del 1 al 5 de diciembre" */
export function textoRango(desde: string, hasta: string) {
  const h = hoy();
  if (desde === hasta) {
    const dia = fmtDia(desde, { weekday: "long", day: "numeric", month: "long" });
    if (desde === h) return `hoy, ${dia}`;
    if (desde === sumarDias(h, -1)) return `ayer, ${dia}`;
    return fmtDia(desde, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  }
  const mismoMes = desde.slice(0, 7) === hasta.slice(0, 7);
  return mismoMes
    ? `del ${Number(desde.slice(8))} al ${fmtDia(hasta, { day: "numeric", month: "long", year: "numeric" })}`
    : `del ${fmtDia(desde, { day: "numeric", month: "short" })} al ${fmtDia(hasta, { day: "numeric", month: "short", year: "numeric" })}`;
}

/** Día (AAAA-MM-DD) de un momento, en hora de México. */
export const fechaLocal = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(iso),
  );

/** Hora corta y, si el rango es de varios días, también el día: "sáb 5 dic, 8:05 p.m." */
export function momento(iso: string, variosDias: boolean) {
  if (!variosDias) return hora(iso);
  const dia = new Intl.DateTimeFormat("es-MX", { weekday: "short", day: "numeric", month: "short", timeZone: "America/Mexico_City" })
    .format(new Date(iso))
    .replace(/\./g, "");
  return `${dia}, ${hora(iso)}`;
}

// ---------- Filtros (se guardan en la dirección, así se pueden compartir y regresar) ----------

export interface Filtros {
  desde: string;
  hasta: string;
  usuario: string;
  /** estado (ventas) o grupo (historial). */
  extra: string;
}

export function useFiltros(claveExtra: "estado" | "grupo" | "tipo" | null = null) {
  const [filtros, setFiltros] = useState<Filtros | null>(null);

  // Se leen de la dirección al entrar (?desde=…&usuario=…).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const fecha = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
    const desde = fecha(q.get("desde")) ?? hoy();
    setFiltros({
      desde,
      hasta: fecha(q.get("hasta")) ?? desde,
      usuario: q.get("usuario") ?? "",
      extra: (claveExtra && q.get(claveExtra)) || "",
    });
  }, [claveExtra]);

  const cambiar = useCallback(
    (parcial: Partial<Filtros>) => {
      setFiltros((f) => {
        if (!f) return f;
        const nuevo = { ...f, ...parcial };
        if (nuevo.hasta < nuevo.desde) nuevo.hasta = nuevo.desde;
        window.history.replaceState(null, "", `?${consultaDe(nuevo, claveExtra)}`);
        return nuevo;
      });
    },
    [claveExtra],
  );

  return { filtros, cambiar, consulta: filtros ? consultaDe(filtros, claveExtra) : null };
}

function consultaDe(f: Filtros, claveExtra: "estado" | "grupo" | "tipo" | null) {
  const q = new URLSearchParams({ desde: f.desde, hasta: f.hasta });
  if (f.usuario) q.set("usuario", f.usuario);
  if (claveExtra && f.extra) q.set(claveExtra, f.extra);
  return q.toString();
}

/** Liga a otra pantalla de supervisión con las mismas fechas (y, si se da, un empleado). */
export const ligaSupervision = (ruta: string, f: Pick<Filtros, "desde" | "hasta">, usuario?: string) =>
  `${ruta}?${new URLSearchParams({ desde: f.desde, hasta: f.hasta, ...(usuario ? { usuario } : {}) })}`;

export function useEmpleados() {
  const [lista, setLista] = useState<Empleado[]>([]);
  useEffect(() => {
    api<Empleado[]>("/supervision/empleados")
      .then(setLista)
      .catch(() => {});
  }, []);
  return lista;
}

/** Carga datos cada que cambia la consulta. */
export function useDatosSupervision<T>(ruta: string, consulta: string | null) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);
  const cargar = useCallback(async () => {
    if (consulta === null) return;
    setCargando(true);
    try {
      setDatos(await api<T>(`${ruta}?${consulta}`));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar");
    } finally {
      setCargando(false);
    }
  }, [ruta, consulta]);
  useEffect(() => {
    void cargar();
  }, [cargar]);
  return { datos, error, cargando, recargar: cargar };
}

// ---------- Piezas de pantalla ----------

const PESTANAS = [
  { href: "/supervision", nombre: "Resumen" },
  { href: "/supervision/ganancias", nombre: "Ganancias" },
  { href: "/supervision/ventas", nombre: "Ventas" },
  { href: "/supervision/consultas", nombre: "Consultas" },
  { href: "/supervision/cortes", nombre: "Cortes de caja" },
  { href: "/supervision/historial", nombre: "Historial" },
];

export function EncabezadoSupervision({
  actual,
  titulo,
  descripcion,
  filtros,
}: {
  actual: string;
  titulo: string;
  descripcion: string;
  filtros: Filtros | null;
}) {
  // En el celular las pestañas se recorren de lado: la de esta pantalla se acomoda a la vista.
  const pestanas = useRef<HTMLElement>(null);
  useEffect(() => {
    pestanas.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [actual]);

  // El subrayado se desliza desde la pestaña anterior (se recuerda aunque cambie la pantalla).
  const fila = useRef<HTMLDivElement>(null);
  const subrayado = useRef<HTMLSpanElement>(null);
  const pintar = useCallback((b: Bordes | null) => {
    const s = subrayado.current;
    if (!s) return;
    if (!b) {
      s.style.opacity = "0";
      return;
    }
    Object.assign(s.style, { left: `${b.l}px`, right: `${b.r}px`, opacity: "1" });
  }, []);
  usePildora(fila, "[data-pestana-activa]", pintar, { eje: "horizontal", clave: "supervision", deps: [actual] });

  return (
    <>
      <header className="mb-5">
        <h1 className="text-[30px] leading-tight font-bold text-tinta">{titulo}</h1>
        <p className="mt-1.5 max-w-[70ch] text-[15px] text-grafito">{descripcion}</p>
      </header>
      {/* Pestañas subrayadas para cambiar de pantalla; los botones redondos de abajo son filtros. Se conservan los días elegidos. */}
      <nav ref={pestanas} aria-label="Secciones de supervisión" className="mb-5 overflow-x-auto">
        <div ref={fila} className="relative flex w-max min-w-full gap-1 border-b border-linea">
          {PESTANAS.map((p) => (
            <Link
              key={p.href}
              href={filtros ? ligaSupervision(p.href, filtros) : p.href}
              aria-current={actual === p.href ? "page" : undefined}
              data-pestana-activa={actual === p.href ? "" : undefined}
              className={`shrink-0 px-3 pt-1 pb-2.5 text-[15px] font-semibold whitespace-nowrap transition-colors ${
                actual === p.href ? "text-tinta" : "text-grafito hover:text-tinta"
              }`}
            >
              {p.nombre}
            </Link>
          ))}
          <span
            ref={subrayado}
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-px h-[2px] rounded-full bg-acento opacity-0"
          />
        </div>
      </nav>
    </>
  );
}

export function BarraFiltros({
  filtros,
  cambiar,
  empleados,
  roles,
  etiquetaEmpleado = "Empleado",
  children,
}: {
  filtros: Filtros;
  cambiar: (f: Partial<Filtros>) => void;
  empleados?: Empleado[];
  /** Qué roles salen en la lista de empleados. */
  roles?: Rol[];
  etiquetaEmpleado?: string;
  children?: ReactNode;
}) {
  const periodo = periodoDe(filtros.desde, filtros.hasta);
  const [eligiendo, setEligiendo] = useState(false);
  const mostrarFechas = eligiendo || periodo === "dias";
  const lista = (empleados ?? []).filter((e) => !roles || roles.includes(e.rol));

  return (
    <div className="mb-5 flex flex-col gap-3 print:hidden">
      <div className="flex flex-wrap items-center gap-2">
        <GrupoOpciones etiqueta="Qué días ver" rol="radiogroup">
          {PERIODOS.map((p) => {
            const elegido = p.valor === "dias" ? mostrarFechas : !mostrarFechas && periodo === p.valor;
            return (
              <button
                key={p.valor}
                type="button"
                role="radio"
                aria-checked={elegido}
                onClick={() => {
                  if (p.valor === "dias") {
                    setEligiendo(true);
                  } else {
                    setEligiendo(false);
                    cambiar(rangoDe(p.valor));
                  }
                }}
                className={claseOpcion(elegido)}
              >
                {p.nombre}
              </button>
            );
          })}
        </GrupoOpciones>
        {empleados && (
          <Selector
            value={filtros.usuario}
            onChange={(e) => cambiar({ usuario: e.target.value })}
            aria-label={etiquetaEmpleado}
            className="w-60"
          >
            <option value="">{roles?.length === 1 && roles[0] === "DOCTOR" ? "Todos los doctores" : "Todo el equipo"}</option>
            {lista.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nombre} ({NOMBRE_ROL[e.rol].toLowerCase()}
                {e.activo ? "" : ", desactivado"})
              </option>
            ))}
          </Selector>
        )}
        {children}
      </div>
      {mostrarFechas && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-[14px] font-semibold text-tinta">
            Desde
            <Entrada type="date" value={filtros.desde} max={hoy()} onChange={(e) => e.target.value && cambiar({ desde: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[14px] font-semibold text-tinta">
            Hasta
            <Entrada
              type="date"
              value={filtros.hasta}
              min={filtros.desde}
              max={hoy()}
              onChange={(e) => e.target.value && cambiar({ hasta: e.target.value })}
            />
          </label>
        </div>
      )}
    </div>
  );
}

/** Número grande con su etiqueta. */
export function Cifra({
  titulo,
  valor,
  dinero,
  detalle,
  tono = "neutro",
}: {
  titulo: string;
  /** Si es un número, sube desde cero al aparecer. */
  valor?: ReactNode;
  /** El valor es dinero (en pesos): sube igual, con su formato. */
  dinero?: number | string;
  detalle?: ReactNode;
  tono?: "neutro" | "peligro" | "alerta";
}) {
  const color = { neutro: "text-tinta", peligro: "text-agotado", alerta: "text-alerta" }[tono];
  return (
    <div className="vidrio flex flex-col gap-1 rounded-2xl px-5 py-4">
      <span className="text-[14px] font-semibold text-grafito">{titulo}</span>
      <span className={`font-titulo text-[28px] leading-tight font-bold tracking-[-0.02em] ${color}`}>
        {dinero !== undefined ? (
          <NumeroAnimado valor={Number(dinero)} formato={pesos} />
        ) : typeof valor === "number" ? (
          <NumeroAnimado valor={valor} />
        ) : (
          valor
        )}
      </span>
      {detalle && <span className="text-[13px] text-grafito">{detalle}</span>}
    </div>
  );
}

/** Aviso de que se muestran solo los primeros renglones. */
export function AvisoLimite({ mas }: { mas: boolean }) {
  if (!mas) return null;
  return (
    <p className="mt-3 text-[14px] text-grafito">
      Se muestran los 500 más recientes. Elige menos días o un solo empleado para ver el resto.
    </p>
  );
}

/** "Cuadró", "Faltaron $10.00" o "Sobraron $5.00". */
export function Diferencia({ valor }: { valor: string }) {
  const c = aCentavos(valor);
  if (c === 0) return <span className="rounded-full bg-existe/12 px-2 py-0.5 text-[13px] font-semibold text-existe">cuadró</span>;
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[13px] font-semibold ${c < 0 ? "bg-agotado/12 text-agotado" : "bg-minimo/14 text-alerta"}`}
    >
      {c < 0 ? `faltaron ${pesos(-c / 100)}` : `sobraron ${pesos(c / 100)}`}
    </span>
  );
}
