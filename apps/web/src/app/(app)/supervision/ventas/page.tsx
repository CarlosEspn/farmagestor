"use client";

import { useEffect, useState, type FormEvent } from "react";
import { SoloPara } from "@/components/permiso";
import {
  AvisoLimite,
  BarraFiltros,
  Cifra,
  EncabezadoSupervision,
  momento,
  textoRango,
  useDatosSupervision,
  useEmpleados,
  useFiltros,
  type VentaSupervision,
} from "@/components/supervision";
import { Icono } from "@/components/iconos";
import { Aviso, Boton, claseOpcion, Entrada, Etiqueta, GrupoOpciones, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { imprimirTicket, type Ticket } from "@/lib/caja";
import { hora, nombreFormaPago, pesos } from "@/lib/dinero";
import { textoError, useMensaje } from "@/lib/use-mensaje";

interface Respuesta {
  desde: string;
  hasta: string;
  resumen: { cobradas: number; vendido: string; canceladas: number; montoCancelado: string };
  ventas: VentaSupervision[];
  mas: boolean;
}

const ESTADOS = [
  { valor: "", nombre: "Todas" },
  { valor: "cobradas", nombre: "Cobradas" },
  { valor: "canceladas", nombre: "Canceladas" },
];

export default function VentasSupervisionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Ventas />
    </SoloPara>
  );
}

function Ventas() {
  const { filtros, cambiar, consulta } = useFiltros("estado");
  const empleados = useEmpleados();
  // Buscar un folio o un número de autorización: se busca en todas las fechas.
  const [texto, setTexto] = useState("");
  const [buscar, setBuscar] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setBuscar(texto.trim()), 350);
    return () => clearTimeout(t);
  }, [texto]);
  const { datos, error, recargar } = useDatosSupervision<Respuesta>(
    "/supervision/ventas",
    consulta === null ? null : buscar ? `${consulta}&buscar=${encodeURIComponent(buscar)}` : consulta,
  );
  const [mensaje, setMensaje] = useMensaje(6000);
  const variosDias = !!filtros && filtros.desde !== filtros.hasta;

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision/ventas"
        titulo="Ventas"
        descripcion="Cada venta de cada cajero: qué se llevaron, cómo pagaron y quién canceló qué. Toca una venta para ver sus productos."
        filtros={filtros}
      />
      {filtros && (
        <BarraFiltros filtros={filtros} cambiar={cambiar} empleados={empleados} roles={["GERENTE", "CAJERO"]}>
          <GrupoOpciones etiqueta="Qué ventas ver" rol="radiogroup">
            {ESTADOS.map((e) => (
              <button
                key={e.valor}
                type="button"
                role="radio"
                aria-checked={filtros.extra === e.valor}
                onClick={() => cambiar({ extra: e.valor })}
                className={claseOpcion(filtros.extra === e.valor)}
              >
                {e.nombre}
              </button>
            ))}
          </GrupoOpciones>
        </BarraFiltros>
      )}
      <label className="vidrio mb-4 flex max-w-xl items-center gap-2.5 rounded-xl px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-acento">
        <Icono nombre="buscar" tamano={18} className="shrink-0 text-grafito" />
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Buscar por folio o número de autorización del voucher"
          aria-label="Buscar venta por folio o número de autorización"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-texto outline-none placeholder:text-grafito/70"
        />
      </label>
      <Aviso>{error}</Aviso>
      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      {datos && (
        <>
          <p className="mb-3 text-[16px] font-semibold text-tinta first-letter:uppercase">
            {buscar ? `Ventas con folio o autorización «${buscar}», de cualquier fecha` : textoRango(datos.desde, datos.hasta)}
          </p>
          <div className="mb-5 grid gap-3 sm:grid-cols-3">
            <Cifra titulo="Vendido" valor={pesos(datos.resumen.vendido)} />
            <Cifra titulo="Ventas cobradas" valor={datos.resumen.cobradas} />
            <Cifra
              titulo="Canceladas"
              valor={datos.resumen.canceladas}
              detalle={datos.resumen.canceladas > 0 ? `${pesos(datos.resumen.montoCancelado)} en total` : undefined}
              tono={datos.resumen.canceladas > 0 ? "peligro" : "neutro"}
            />
          </div>

          {datos.ventas.length === 0 ? (
            <Panel className="px-6 py-10 text-center text-[15px] text-grafito">No hay ventas con estos filtros.</Panel>
          ) : (
            <Panel>
              <ul className="divide-y divide-linea">
                {datos.ventas.map((v) => (
                  <FilaVenta
                    key={v.id}
                    venta={v}
                    variosDias={variosDias}
                    onCancelada={async (folio) => {
                      setMensaje({ tipo: "ok", texto: `Venta ${folio} cancelada. Los productos regresaron al inventario.` });
                      await recargar();
                    }}
                  />
                ))}
              </ul>
            </Panel>
          )}
          <AvisoLimite mas={datos.mas} />
        </>
      )}
    </>
  );
}

function FilaVenta({
  venta: v,
  variosDias,
  onCancelada,
}: {
  venta: VentaSupervision;
  variosDias: boolean;
  onCancelada: (folio: number) => Promise<void>;
}) {
  const [abierta, setAbierta] = useState(false);
  const cancelada = v.estado === "CANCELADA";
  return (
    <li>
      <button
        type="button"
        onClick={() => setAbierta((a) => !a)}
        aria-expanded={abierta}
        className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 text-left hover:bg-tinta-suave/40"
      >
        <span className="w-24">
          <span className="block font-bold text-tinta">Folio {v.folio}</span>
          <span className="block text-[13px] text-grafito">{momento(v.creadoEn, variosDias)}</span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold text-tinta">{v.cajero}</span>
          <span className="block text-[13px] text-grafito">
            {v.piezas} {v.piezas === 1 ? "pieza" : "piezas"}, {nombreFormaPago(v.formaPago).toLowerCase()}
            {v.referenciaPago ? ` (${v.formaPago === "TARJETA" ? "aut." : "ref."} ${v.referenciaPago})` : ""}
            {v.recetaFolio ? `, receta ${v.recetaFolio}` : ""}
          </span>
        </span>
        <span className="text-right">
          <span className={`block text-[17px] font-bold ${cancelada ? "text-grafito line-through" : "text-tinta"}`}>{pesos(v.total)}</span>
          {cancelada && <Etiqueta tono="peligro">Cancelada</Etiqueta>}
        </span>
      </button>
      {cancelada && (
        <p className="px-5 pb-3 text-[14px] text-agotado">
          La canceló {v.canceladaPor ?? "alguien"}
          {v.canceladaEn ? ` (${momento(v.canceladaEn, true)})` : ""}. Motivo: {v.motivoCancelacion}
        </p>
      )}
      {abierta && <DetalleVenta venta={v} onCancelada={onCancelada} />}
    </li>
  );
}

function DetalleVenta({ venta: v, onCancelada }: { venta: VentaSupervision; onCancelada: (folio: number) => Promise<void> }) {
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [error, setError] = useState("");
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<Ticket>(`/caja/ventas/${v.id}`)
      .then(setTicket)
      .catch((e) => setError(textoError(e, "No se pudo cargar la venta")));
  }, [v.id]);

  async function cancelar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      await api(`/caja/ventas/${v.id}/cancelar`, { method: "POST", body: { motivo } });
      setCancelando(false);
      await onCancelada(v.folio);
    } catch (err) {
      setError(textoError(err, "No se pudo cancelar"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="border-t border-linea bg-papel/60 px-5 py-4">
      <Aviso>{error}</Aviso>
      {!ticket && !error && <p className="text-[14px] text-grafito">Cargando…</p>}
      {ticket && (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col gap-1.5 text-[15px]">
            {ticket.items.map((i, n) => (
              <li key={n} className="flex justify-between gap-4">
                <span>
                  <b className="text-tinta">{i.cantidad}</b> × {i.descripcion}
                  <span className="text-grafito"> ({pesos(i.precioUnitario)} c/u)</span>
                </span>
                <span className="font-semibold text-tinta">{pesos(i.subtotal)}</span>
              </li>
            ))}
          </ul>
          <p className="text-[14px] text-grafito">
            Cobró {ticket.cajero} a las {hora(ticket.creadoEn)}, {nombreFormaPago(ticket.formaPago).toLowerCase()}
            {ticket.efectivoRecibido ? `: pagó con ${pesos(ticket.efectivoRecibido)} y se le dio ${pesos(ticket.cambio ?? 0)} de cambio` : ""}
            {ticket.referenciaPago ? ` (${ticket.formaPago === "TARJETA" ? "autorización" : "referencia"} ${ticket.referenciaPago})` : ""}.
          </p>
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" onClick={() => imprimirTicket(v.id)}>
              Ver o imprimir el ticket
            </Boton>
            {v.estado === "PAGADA" && !cancelando && (
              <Boton variante="peligro" onClick={() => setCancelando(true)}>
                Cancelar venta
              </Boton>
            )}
          </div>
          {cancelando && (
            <form onSubmit={cancelar} className="flex flex-col gap-2 rounded-xl border border-agotado/30 bg-agotado/5 p-3">
              <p className="text-[14px] text-agotado">
                La venta queda registrada como cancelada, ya no cuenta en el total y sus productos regresan al inventario.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Entrada
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  placeholder="Motivo: devolución, error al cobrar…"
                  className="min-w-64 flex-1"
                  autoFocus
                />
                <Boton type="submit" variante="peligro" disabled={enviando || motivo.trim().length < 3}>
                  {enviando ? "Cancelando…" : `Cancelar venta ${v.folio}`}
                </Boton>
                <Boton type="button" variante="secundario" onClick={() => setCancelando(false)}>
                  No cancelar
                </Boton>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
