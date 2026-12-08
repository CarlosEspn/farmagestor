"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Icono, type NombreIcono } from "@/components/iconos";
import { escalonado, NumeroAnimado } from "@/components/movimiento";
import type { Evento, Resumen } from "@/components/supervision";
import { api } from "@/lib/api";
import type { Turno, VentaResumen } from "@/lib/caja";
import type { ConsultaDelDia } from "@/lib/consultorio";
import { aCentavos, hora, pesos } from "@/lib/dinero";
import { pantallaInicial } from "@/lib/navegacion";
import type { Contadores } from "@/lib/productos";
import { useSesion } from "@/lib/sesion";

const ZONA = "America/Mexico_City";

export default function InicioPage() {
  const { perfil } = useSesion();
  const router = useRouter();
  const destino = pantallaInicial(perfil.rol);

  // El admin no tiene Inicio: su primera pantalla es Farmacias.
  useEffect(() => {
    if (destino !== "/inicio") router.replace(destino);
  }, [destino, router]);
  if (destino !== "/inicio") return null;

  const primerNombre = perfil.nombre.split(" ")[0];
  return (
    <div className="flex flex-col gap-6">
      <header>
        <h1 className="text-[30px] leading-tight font-bold text-tinta md:text-[34px]">
          {saludo()}, {primerNombre}
        </h1>
        <p className="mt-1.5 text-[16px] text-grafito">
          {fechaDeHoy()}.{" "}
          {perfil.rol === "DOCTOR" ? "Así va tu consultorio hoy." : `Así va ${perfil.farmacia?.nombre ?? "tu farmacia"} hoy.`}
        </p>
      </header>
      {perfil.rol === "GERENTE" && <InicioGerente />}
      {perfil.rol === "CAJERO" && <InicioCajero />}
      {perfil.rol === "DOCTOR" && <InicioDoctor />}
    </div>
  );
}

// ---------- Por rol ----------

interface MasVendido {
  productoId: string;
  nombre: string;
  piezas: number;
}

function useDatos<T>(ruta: string) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api<T>(ruta)
      .then(setDatos)
      .catch(() => setError(true));
  }, [ruta]);
  return { datos, error };
}

function InicioGerente() {
  const turno = useDatos<Turno | null>("/caja/turno");
  const ventas = useDatos<VentaResumen[]>("/caja/ventas");
  const top = useDatos<MasVendido[]>("/caja/mas-vendidos");
  const c = useDatos<Contadores>("/productos/contadores").datos;
  const ganancia = useDatos<GananciaHoy>("/supervision/ganancias").datos?.totales;
  const caducidades = c ? c.caducados + c.porCaducar : null;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <TarjetaVender turno={turno.datos} cargando={turno.datos === null && !turno.error} />
      <VentasDeHoy ventas={ventas.datos} titulo="Ventas de hoy" />

      <TarjetaNumero
        href="/inventario/reabastecer"
        tono={c && c.reabastecer > 0 ? "alerta" : "ok"}
        titulo="Por reabastecer"
        numero={c?.reabastecer}
        texto={c?.reabastecer === 1 ? "producto llegó a su mínimo" : "productos llegaron a su mínimo"}
        accion="Ver la lista para pedir"
      />
      <TarjetaNumero
        href="/inventario/caducidades"
        tono={c && c.caducados > 0 ? "peligro" : caducidades ? "alerta" : "ok"}
        titulo="Caducidades"
        numero={caducidades ?? undefined}
        texto={c ? textoCaducidades(c) : ""}
        accion="Revisar caducidades"
      />

      <MasVendidos lista={top.datos} titulo="Lo más vendido hoy" />
      <ComoPagaron ventas={ventas.datos} />
      <TarjetaNumero
        href="/supervision/ganancias"
        tono={ganancia && aCentavos(ganancia.ganancia) < 0 ? "peligro" : ganancia?.piezasSinCosto ? "alerta" : "ok"}
        titulo="Ganancia de hoy"
        numero={ganancia ? pesos(ganancia.ganancia) : undefined}
        texto={ganancia ? textoGanancia(ganancia) : ""}
        accion="Ver ganancias"
      />

      <EquipoHoy />
      <LoUltimo />
    </div>
  );
}

/** Cómo va cada quien hoy, para que el dueño no tenga que preguntar. */
function EquipoHoy() {
  const { datos } = useDatos<Resumen>("/supervision/resumen");
  const personas = [
    ...(datos?.cajeros ?? []).map((c) => ({
      id: c.id,
      nombre: c.nombre,
      cifra: pesos(c.vendido),
      detalle: `${c.ventas} ${c.ventas === 1 ? "venta" : "ventas"}${c.turnos.some((t) => !t.cerradoEn) ? ", en caja ahora" : ""}`,
      alerta:
        [
          c.canceladas > 0 && `${c.canceladas} ${c.canceladas === 1 ? "cancelada" : "canceladas"}`,
          c.quitados > 0 && `quitó productos ${c.quitados} ${c.quitados === 1 ? "vez" : "veces"}`,
        ]
          .filter(Boolean)
          .join(", ") || null,
    })),
    ...(datos?.doctores ?? []).map((d) => ({
      id: d.id,
      nombre: d.nombre,
      cifra: `${d.consultas} ${d.consultas === 1 ? "consulta" : "consultas"}`,
      detalle: `${d.pacientes} ${d.pacientes === 1 ? "paciente" : "pacientes"}`,
      alerta: null,
    })),
  ];
  return (
    <Tarjeta className="sm:col-span-2" titulo="Tu equipo hoy">
      {datos === null ? (
        <p className="text-[15px] text-grafito">Cargando…</p>
      ) : personas.length === 0 ? (
        <p className="text-[15px] text-grafito">Nadie ha vendido ni dado consultas hoy.</p>
      ) : (
        <ul className="divide-y divide-linea">
          {personas.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-tinta">{p.nombre}</span>
                <span className="block text-[13px] text-grafito">
                  {p.detalle}
                  {p.alerta && <span className="font-semibold text-agotado"> · {p.alerta}</span>}
                </span>
              </span>
              <span className="shrink-0 text-[16px] font-bold text-tinta">{p.cifra}</span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/supervision" className="mt-auto text-[15px] font-bold text-acento hover:underline">
        Ver todo en Supervisión
      </Link>
    </Tarjeta>
  );
}

function LoUltimo() {
  const { datos } = useDatos<{ eventos: Evento[] }>("/supervision/historial");
  const eventos = datos?.eventos.filter((e) => e.tipo !== "SESION").slice(0, 5);
  return (
    <Tarjeta className="sm:col-span-2" titulo="Lo último que pasó">
      {!eventos ? (
        <p className="text-[15px] text-grafito">Cargando…</p>
      ) : eventos.length === 0 ? (
        <p className="text-[15px] text-grafito">Todavía no pasa nada hoy.</p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {eventos.map((e) => (
            <li key={e.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 text-[14px]">
              <span className="text-grafito">{hora(e.creadoEn)}</span>
              <span className="min-w-0">
                <b className="text-tinta">{e.usuario ?? "Alguien"}</b>: {e.descripcion}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Link href="/supervision/historial" className="mt-auto text-[15px] font-bold text-acento hover:underline">
        Ver el historial completo
      </Link>
    </Tarjeta>
  );
}

function InicioCajero() {
  const turno = useDatos<Turno | null>("/caja/turno");
  const ventas = useDatos<VentaResumen[]>("/caja/ventas");
  const top = useDatos<MasVendido[]>("/caja/mas-vendidos");

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <TarjetaVender turno={turno.datos} cargando={turno.datos === null && !turno.error} />
      <VentasDeHoy ventas={ventas.datos} titulo="Tus ventas de hoy" />
      <TarjetaAccion
        href="/caja/ventas"
        icono="receta"
        titulo="Ventas de hoy"
        texto="Vuelve a imprimir un ticket o revisa lo que cobraste."
      />
      <TarjetaAccion
        href="/caja/corte"
        icono="efectivo"
        titulo="Corte de caja"
        texto="Al terminar tu turno, cuenta el efectivo y cierra la caja."
      />
      <MasVendidos lista={top.datos} titulo="Lo que más vendiste hoy" />
      <ComoPagaron ventas={ventas.datos} className="sm:col-span-2" />
    </div>
  );
}

function InicioDoctor() {
  const { datos: consultas } = useDatos<ConsultaDelDia[]>("/consultorio/consultas");
  const recetas = consultas?.filter((c) => c.recetaFolio !== null).length ?? 0;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <TarjetaPrincipal
        href="/consultas/nueva"
        icono="consultas"
        titulo="Nueva consulta"
        texto="Busca al paciente o regístralo, anota los signos vitales y haz la receta."
        boton="Empezar consulta"
        pie="La receta lleva un código que la caja escanea para surtirla."
      />

      <Tarjeta className="sm:col-span-2" titulo="Consultas de hoy" extra={consultas ? `${recetas} con receta` : undefined}>
        <p className="font-titulo text-[44px] leading-none font-bold tracking-[-0.03em] text-tinta">
          {consultas ? consultas.length : "…"}
        </p>
        {consultas && consultas.length > 0 ? (
          <ul className="divide-y divide-linea">
            {consultas
              .slice(-4)
              .reverse()
              .map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/consultas/${c.id}`}
                    className="flex items-center justify-between gap-3 py-2.5 text-[15px] hover:text-acento"
                  >
                    <span className="min-w-0 truncate font-semibold text-tinta">{c.paciente.nombre}</span>
                    <span className="shrink-0 text-[14px] text-grafito">{hora(c.creadoEn)}</span>
                  </Link>
                </li>
              ))}
          </ul>
        ) : (
          consultas && <p className="text-[15px] text-grafito">Todavía no hay consultas hoy.</p>
        )}
        <Link href="/consultas" className="mt-auto text-[15px] font-bold text-acento hover:underline">
          Ver el registro del día
        </Link>
      </Tarjeta>

      <TarjetaAccion
        href="/consultas/pacientes"
        icono="pacientes"
        titulo="Pacientes"
        texto="Busca a un paciente para ver sus consultas, alergias y recetas."
      />
      <TarjetaAccion
        href="/inventario"
        icono="inventario"
        titulo="Inventario"
        texto="Revisa qué medicamentos hay y cuántos quedan antes de recetar."
      />
    </div>
  );
}

// ---------- Tarjetas ----------

function Tarjeta({
  titulo,
  extra,
  className = "",
  children,
}: {
  titulo: string;
  extra?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`vidrio flex flex-col gap-3.5 rounded-3xl p-6 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[16px] font-bold text-grafito">{titulo}</h2>
        {extra && <span className="text-[14px] text-grafito">{extra}</span>}
      </div>
      {children}
    </section>
  );
}

/** La tarjeta grande y azul: lo principal que hace cada quien. */
function TarjetaPrincipal({
  href,
  icono,
  titulo,
  texto,
  boton,
  pie,
}: {
  href: string;
  icono: NombreIcono;
  titulo: string;
  texto: string;
  boton: string;
  pie?: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group brillo relative flex min-h-[320px] flex-col justify-between gap-7 overflow-hidden rounded-[28px] bg-acento p-7 text-sobre-color sm:col-span-2 xl:row-span-2 md:p-8"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full border-[40px] border-white/10"
      />
      <span className="grid size-16 place-items-center rounded-[20px] bg-white/16">
        <Icono nombre={icono} tamano={34} />
      </span>
      <span className="flex flex-col gap-2.5">
        <span className="font-titulo text-[40px] leading-none font-bold tracking-[-0.03em] md:text-[48px]">{titulo}</span>
        <span className="max-w-[38ch] text-[17px] leading-normal opacity-90">{texto}</span>
      </span>
      <span className="flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex h-12 items-center gap-2 rounded-2xl bg-white px-5 text-[16px] font-bold text-[#14274e] transition-transform group-hover:translate-x-0.5">
          {boton}
          <Icono nombre="flecha" tamano={18} />
        </span>
        {pie && <span className="text-[14px] opacity-90">{pie}</span>}
      </span>
    </Link>
  );
}

function TarjetaVender({ turno, cargando }: { turno: Turno | null; cargando: boolean }) {
  const pie = cargando
    ? null
    : turno
      ? `Tu turno está abierto desde las ${hora(turno.abiertoEn)}, con ${pesos(turno.fondoInicial)} de fondo.`
      : "Al entrar te pide el fondo para abrir tu turno.";
  return (
    <TarjetaPrincipal
      href="/caja"
      icono="vender"
      titulo="Vender"
      texto="Escanea el código o escribe el nombre del medicamento. En la caja, F2 te regresa al buscador y F9 cobra."
      boton={turno ? "Ir a la caja" : "Abrir la caja"}
      pie={pie}
    />
  );
}

const TONOS = {
  ok: { texto: "text-existe", punto: "bg-existe" },
  alerta: { texto: "text-alerta", punto: "bg-minimo" },
  peligro: { texto: "text-agotado", punto: "bg-agotado" },
  neutro: { texto: "text-grafito", punto: "bg-acento" },
} as const;

interface GananciaHoy {
  totales: { ganancia: string; margen: number | null; piezasSinCosto: number };
}

function textoGanancia(g: GananciaHoy["totales"]) {
  if (g.piezasSinCosto > 0) {
    return `${g.piezasSinCosto} ${g.piezasSinCosto === 1 ? "pieza vendida no tiene" : "piezas vendidas no tienen"} costo; no cuentan aquí`;
  }
  if (g.margen === null) return "Todavía no hay ventas hoy";
  return `Te quedan ${pesos(g.margen)} de cada $100 que vendes`;
}

function TarjetaNumero({
  href,
  tono,
  titulo,
  numero,
  texto,
  accion,
}: {
  href: string;
  tono: keyof typeof TONOS;
  titulo: string;
  numero?: number | string;
  texto: string;
  accion: string;
}) {
  const t = TONOS[tono];
  return (
    <Link href={href} className="vidrio group flex flex-col gap-2.5 rounded-3xl p-6 transition-transform hover:-translate-y-0.5">
      <span className={`flex items-center gap-2 text-[15px] font-bold ${t.texto}`}>
        <span aria-hidden className={`size-2.5 rounded-full ${t.punto} shadow-[0_0_12px_currentColor]`} />
        {titulo}
      </span>
      <span className="font-titulo text-[40px] leading-none font-bold tracking-[-0.03em] text-tinta">
        {typeof numero === "number" ? <NumeroAnimado valor={numero} /> : (numero ?? "…")}
      </span>
      <span className="text-[15px] leading-snug text-grafito">{texto}</span>
      <span className="mt-auto pt-2 text-[15px] font-bold text-acento group-hover:underline">{accion}</span>
    </Link>
  );
}

function TarjetaAccion({ href, icono, titulo, texto }: { href: string; icono: NombreIcono; titulo: string; texto: string }) {
  return (
    <Link href={href} className="vidrio group flex flex-col gap-3 rounded-3xl p-6 transition-transform hover:-translate-y-0.5">
      <span className="grid size-12 place-items-center rounded-2xl bg-tinta-suave text-acento">
        <Icono nombre={icono} tamano={24} />
      </span>
      <span className="text-[18px] font-bold text-tinta">{titulo}</span>
      <span className="text-[15px] leading-snug text-grafito">{texto}</span>
      <span className="mt-auto flex items-center gap-1 pt-1 text-[15px] font-bold text-acento group-hover:underline">
        Abrir
        <Icono nombre="flecha" tamano={16} />
      </span>
    </Link>
  );
}

/** Total del día con una barra por hora. */
function VentasDeHoy({ ventas, titulo }: { ventas: VentaResumen[] | null; titulo: string }) {
  const pagadas = (ventas ?? []).filter((v) => v.estado === "PAGADA");
  const total = pagadas.reduce((s, v) => s + aCentavos(v.total), 0);
  const horas = porHora(pagadas);
  const max = Math.max(1, ...horas.map((h) => h.centavos));
  const mejor = horas.reduce((a, b) => (b.centavos > a.centavos ? b : a), horas[0]);

  return (
    <Tarjeta
      className="sm:col-span-2"
      titulo={titulo}
      extra={
        ventas && pagadas.length > 0
          ? `${pagadas.length} ${pagadas.length === 1 ? "venta" : "ventas"}, promedio ${pesos(total / pagadas.length / 100)}`
          : undefined
      }
    >
      <p className="font-titulo text-[40px] leading-none font-bold tracking-[-0.03em] text-tinta md:text-[44px]">
        {ventas ? <NumeroAnimado valor={total / 100} formato={pesos} /> : "…"}
      </p>
      {ventas && pagadas.length === 0 ? (
        <p className="text-[15px] text-grafito">Todavía no hay ventas hoy. Aquí vas a ver cómo se reparten por hora.</p>
      ) : (
        <>
          <div
            role="img"
            aria-label={
              mejor && mejor.centavos > 0
                ? `Ventas por hora. La hora con más ventas fue la de las ${etiquetaHora(mejor.hora)}.`
                : "Ventas por hora"
            }
            className="flex h-24 items-end gap-1.5"
          >
            {horas.map((h, i) => (
              <span
                key={h.hora}
                title={`${etiquetaHora(h.hora)}: ${pesos(h.centavos / 100)}`}
                className="crece-alto flex-1 origin-bottom rounded-md bg-acento transition-[height,opacity] duration-500 ease-out"
                style={{
                  height: `${Math.max(6, (h.centavos / max) * 100)}%`,
                  opacity: h.centavos === 0 ? 0.18 : 0.35 + 0.65 * (h.centavos / max),
                  ...escalonado(i, horas.length),
                }}
              />
            ))}
          </div>
          {horas.length > 0 && (
            <div className="flex justify-between text-[12px] text-grafito">
              <span>{etiquetaHora(horas[0].hora)}</span>
              <span>{etiquetaHora(horas[Math.floor(horas.length / 2)].hora)}</span>
              <span>{etiquetaHora(horas[horas.length - 1].hora)}</span>
            </div>
          )}
        </>
      )}
    </Tarjeta>
  );
}

function MasVendidos({ lista, titulo }: { lista: MasVendido[] | null; titulo: string }) {
  const max = Math.max(1, ...(lista ?? []).map((p) => p.piezas));
  return (
    <Tarjeta className="sm:col-span-2" titulo={titulo}>
      {lista === null ? (
        <p className="text-[15px] text-grafito">Cargando…</p>
      ) : lista.length === 0 ? (
        <p className="text-[15px] text-grafito">Cuando haya ventas, aquí salen los productos que más salieron.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {lista.map((p, i) => (
            <li key={p.productoId} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
              <span className="truncate text-[15px] font-semibold">{p.nombre}</span>
              <span className="text-[15px] font-bold text-tinta">
                {p.piezas} {p.piezas === 1 ? "pza" : "pzas"}
              </span>
              <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-linea/70">
                <span
                  className="crece-ancho block h-full origin-left rounded-full bg-acento"
                  style={{ width: `${(p.piezas / max) * 100}%`, ...escalonado(i, lista.length) }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

function ComoPagaron({ ventas, className = "" }: { ventas: VentaResumen[] | null; className?: string }) {
  const pagadas = (ventas ?? []).filter((v) => v.estado === "PAGADA");
  const total = pagadas.reduce((s, v) => s + aCentavos(v.total), 0);
  const formas = [
    { valor: "EFECTIVO", nombre: "Efectivo", color: "bg-acento" },
    { valor: "TARJETA", nombre: "Tarjeta", color: "bg-tinta/55" },
    { valor: "TRANSFERENCIA", nombre: "Transferencia", color: "bg-grafito/45" },
  ].map((f) => {
    const centavos = pagadas.filter((v) => v.formaPago === f.valor).reduce((s, v) => s + aCentavos(v.total), 0);
    return { ...f, centavos, porciento: total ? Math.round((centavos / total) * 100) : 0 };
  });

  return (
    <Tarjeta titulo="Cómo pagaron" className={className}>
      {ventas && total === 0 ? (
        <p className="text-[15px] text-grafito">Sin ventas todavía.</p>
      ) : (
        <>
          <div aria-hidden className="crece-ancho flex h-3 origin-left gap-[3px] overflow-hidden rounded-full">
            {formas
              .filter((f) => f.centavos > 0)
              .map((f) => (
                <span key={f.valor} className={f.color} style={{ flex: f.centavos }} />
              ))}
          </div>
          <ul className="flex flex-col gap-2 text-[15px]">
            {formas.map((f) => (
              <li key={f.valor} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span aria-hidden className={`size-2.5 rounded-full ${f.color}`} />
                  {f.nombre}
                </span>
                <span className="text-right">
                  <b className="text-tinta">{f.porciento}%</b>
                  <span className="block text-[13px] text-grafito">{pesos(f.centavos / 100)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Tarjeta>
  );
}

// ---------- Ayudas ----------

const horaDe = (iso: string) =>
  Number(new Intl.DateTimeFormat("es-MX", { hour: "numeric", hourCycle: "h23", timeZone: ZONA }).format(new Date(iso)));

/** Una barra por hora, de las 8 a las 21 (o más, si hubo ventas antes o después). */
function porHora(ventas: VentaResumen[]) {
  const horas = ventas.map((v) => horaDe(v.creadoEn));
  const desde = Math.min(8, ...horas);
  const hasta = Math.max(21, ...horas);
  return Array.from({ length: hasta - desde + 1 }, (_, i) => {
    const h = desde + i;
    const centavos = ventas.filter((v, j) => horas[j] === h).reduce((s, v) => s + aCentavos(v.total), 0);
    return { hora: h, centavos };
  });
}

const etiquetaHora = (h: number) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "a. m." : "p. m."}`;

function textoCaducidades(c: Contadores) {
  // Los meses de aviso los elige la farmacia en Configuración.
  const plazo = c.mesesCaducidad === 1 ? "el próximo mes" : `los próximos ${c.mesesCaducidad ?? 3} meses`;
  if (c.caducados === 0 && c.porCaducar === 0) return `Nada caducado ni por caducar en ${plazo}`;
  const partes = [];
  if (c.caducados > 0) partes.push(`${c.caducados} ${c.caducados === 1 ? "lote ya caducó" : "lotes ya caducaron"}`);
  if (c.porCaducar > 0) partes.push(`${c.porCaducar} ${c.porCaducar === 1 ? "caduca" : "caducan"} en ${plazo}`);
  return partes.join(" y ");
}

function saludo() {
  const h = horaDe(new Date().toISOString());
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
}

function fechaDeHoy() {
  const texto = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: ZONA }).format(
    new Date(),
  );
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}
