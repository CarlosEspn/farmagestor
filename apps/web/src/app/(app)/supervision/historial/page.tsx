"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icono, type NombreIcono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import {
  BarraFiltros,
  EncabezadoSupervision,
  textoRango,
  useEmpleados,
  useFiltros,
  type Evento,
} from "@/components/supervision";
import { Aviso, Boton, Panel, Selector } from "@/components/ui";
import { api, NOMBRE_ROL } from "@/lib/api";
import { imprimirTicket } from "@/lib/caja";
import { hora } from "@/lib/dinero";
import { textoError } from "@/lib/use-mensaje";

interface Respuesta {
  desde: string;
  hasta: string;
  eventos: Evento[];
  mas: boolean;
}

const GRUPOS = [
  { valor: "", nombre: "Todo lo que pasó" },
  { valor: "ventas", nombre: "Ventas cobradas" },
  { valor: "cancelaciones", nombre: "Cancelaciones y productos quitados" },
  { valor: "caja", nombre: "Apertura y corte de caja" },
  { valor: "inventario", nombre: "Inventario y precios" },
  { valor: "consultorio", nombre: "Consultorio" },
  { valor: "equipo", nombre: "Equipo y entradas a la app" },
];

/** Icono y color de cada tipo de evento. */
function estilo(tipo: string): { icono: NombreIcono; color: string } {
  if (tipo === "VENTA") return { icono: "vender", color: "bg-existe/12 text-existe" };
  if (tipo === "VENTA_CANCELADA") return { icono: "alerta", color: "bg-agotado/12 text-agotado" };
  if (tipo === "PRODUCTO_QUITADO" || tipo === "VENTA_VACIADA") return { icono: "alerta", color: "bg-minimo/16 text-alerta" };
  if (tipo.startsWith("TURNO")) return { icono: "efectivo", color: "bg-tinta-suave text-acento" };
  if (["CONSULTA", "CONSULTA_EDITADA", "RECETA", "CONSULTA_VISTA"].includes(tipo)) return { icono: "consultas", color: "bg-tinta-suave text-acento" };
  if (tipo.startsWith("PACIENTE")) return { icono: "pacientes", color: "bg-tinta-suave text-acento" };
  if (tipo.startsWith("USUARIO") || tipo === "SESION") return { icono: "equipo", color: "bg-linea/70 text-grafito" };
  return { icono: "inventario", color: "bg-tinta-suave text-acento" };
}

const diaDe = (iso: string) =>
  new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Mexico_City" }).format(
    new Date(iso),
  );

export default function HistorialPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Historial />
    </SoloPara>
  );
}

function Historial() {
  const { filtros, cambiar, consulta } = useFiltros("grupo");
  const empleados = useEmpleados();
  const [eventos, setEventos] = useState<Evento[] | null>(null);
  const [rango, setRango] = useState<{ desde: string; hasta: string } | null>(null);
  const [mas, setMas] = useState(false);
  const [error, setError] = useState("");
  const [cargando, setCargando] = useState(false);

  useEffect(() => {
    if (consulta === null) return;
    let vigente = true;
    setCargando(true);
    api<Respuesta>(`/supervision/historial?${consulta}`)
      .then((r) => {
        if (!vigente) return;
        setEventos(r.eventos);
        setMas(r.mas);
        setRango({ desde: r.desde, hasta: r.hasta });
        setError("");
      })
      .catch((e) => vigente && setError(textoError(e, "No se pudo cargar el historial")))
      .finally(() => vigente && setCargando(false));
    return () => {
      vigente = false;
    };
  }, [consulta]);

  async function verMas() {
    if (!eventos?.length || consulta === null) return;
    setCargando(true);
    try {
      const r = await api<Respuesta>(`/supervision/historial?${consulta}&antes=${encodeURIComponent(eventos[eventos.length - 1].cursor)}`);
      setEventos([...eventos, ...r.eventos]);
      setMas(r.mas);
    } catch (e) {
      setError(textoError(e, "No se pudo cargar más"));
    } finally {
      setCargando(false);
    }
  }

  // Se agrupan por día, del más reciente al más antiguo.
  const porDia: { dia: string; eventos: Evento[] }[] = [];
  for (const e of eventos ?? []) {
    const dia = diaDe(e.creadoEn);
    const ultimo = porDia[porDia.length - 1];
    if (ultimo?.dia === dia) ultimo.eventos.push(e);
    else porDia.push({ dia, eventos: [e] });
  }

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision/historial"
        titulo="Historial"
        descripcion="Todo lo que hizo cada quien, minuto a minuto: ventas, cancelaciones, productos que quitaron antes de cobrar, cortes, inventario, precios y consultas. Nadie lo puede borrar ni cambiar."
        filtros={filtros}
      />
      {filtros && (
        <BarraFiltros filtros={filtros} cambiar={cambiar} empleados={empleados}>
          <Selector value={filtros.extra} onChange={(e) => cambiar({ extra: e.target.value })} aria-label="Qué pasó" className="w-72">
            {GRUPOS.map((g) => (
              <option key={g.valor} value={g.valor}>
                {g.nombre}
              </option>
            ))}
          </Selector>
        </BarraFiltros>
      )}
      <Aviso>{error}</Aviso>

      {eventos && rango && (
        <>
          <p className="mb-3 text-[16px] font-semibold text-tinta first-letter:uppercase">{textoRango(rango.desde, rango.hasta)}</p>
          {eventos.length === 0 ? (
            <Panel className="px-6 py-10 text-center text-[15px] text-grafito">No pasó nada con estos filtros.</Panel>
          ) : (
            <div className="flex flex-col gap-5">
              {porDia.map((d) => (
                <section key={d.dia}>
                  {rango.desde !== rango.hasta && (
                    <h2 className="mb-2 text-[15px] font-bold text-grafito first-letter:uppercase">{d.dia}</h2>
                  )}
                  <Panel>
                    <ol className="divide-y divide-linea">
                      {d.eventos.map((e) => (
                        <FilaEvento key={e.id} e={e} />
                      ))}
                    </ol>
                  </Panel>
                </section>
              ))}
            </div>
          )}
          {mas && (
            <div className="mt-4 flex justify-center">
              <Boton variante="secundario" onClick={verMas} disabled={cargando}>
                {cargando ? "Cargando…" : "Ver más"}
              </Boton>
            </div>
          )}
        </>
      )}
    </>
  );
}

function FilaEvento({ e }: { e: Evento }) {
  const { icono, color } = estilo(e.tipo);
  return (
    <li className="flex gap-3 px-5 py-3">
      <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl ${color}`}>
        <Icono nombre={icono} tamano={18} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[15px] text-texto">
          <b className="text-tinta">{e.usuario ?? "Alguien"}</b>
          {e.rol && <span className="text-grafito"> ({NOMBRE_ROL[e.rol].toLowerCase()})</span>}: {e.descripcion}
        </p>
        <p className="mt-0.5 flex flex-wrap gap-x-4 text-[13px] text-grafito">
          <span>{hora(e.creadoEn)}</span>
          {e.ventaId && (
            <button type="button" onClick={() => imprimirTicket(e.ventaId!)} className="font-semibold text-acento hover:underline">
              Ver ticket
            </button>
          )}
          {e.consultaId && e.tipo !== "CONSULTA_VISTA" && (
            <Link href={`/supervision/consultas/${e.consultaId}`} className="font-semibold text-acento hover:underline">
              Ver consulta
            </Link>
          )}
        </p>
      </div>
    </li>
  );
}
