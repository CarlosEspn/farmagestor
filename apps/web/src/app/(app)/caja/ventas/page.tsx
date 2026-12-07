"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Entrada, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { imprimirTicket, type VentaResumen } from "@/lib/caja";
import { aCentavos, hora, nombreFormaPago, pesos } from "@/lib/dinero";
import { fechaLarga, hoy } from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";
import { useSesion } from "@/lib/sesion";

export default function VentasPage() {
  return (
    <SoloPara roles={["GERENTE", "CAJERO"]}>
      <Ventas />
    </SoloPara>
  );
}

function Ventas() {
  const { perfil } = useSesion();
  const esGerente = perfil.rol === "GERENTE";
  const [dia, setDia] = useState(hoy());
  const { datos, error, recargar } = useLista<VentaResumen>(`/caja/ventas?dia=${dia}`);
  const [mensaje, setMensaje] = useMensaje(6000);

  const pagadas = datos?.filter((v) => v.estado === "PAGADA") ?? [];
  const totalC = pagadas.reduce((s, v) => s + aCentavos(v.total), 0);
  const canceladas = (datos?.length ?? 0) - pagadas.length;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-center gap-4">
        <Link
          href="/caja"
          aria-label="Volver a la caja"
          title="Volver a la caja"
          className="grid size-10 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <div className="flex-1">
          <h1 className="text-[28px] leading-tight font-bold text-tinta">{dia === hoy() ? "Ventas de hoy" : "Ventas"}</h1>
          <p className="text-[15px] text-grafito">
            {esGerente ? "Todas las cajas de la farmacia." : "Las ventas que cobraste tú."} {fechaLarga(dia)}
          </p>
        </div>
        <label className="flex items-center gap-2 text-[14px] font-semibold text-tinta">
          Día
          <Entrada type="date" max={hoy()} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
        </label>
      </header>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Dato titulo="Vendido" valor={pesos(totalC / 100)} />
        <Dato titulo="Ventas cobradas" valor={String(pagadas.length)} />
        <Dato titulo="Canceladas" valor={String(canceladas)} />
      </div>

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}
      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">No hay ventas este día.</Panel>
      )}

      {datos && datos.length > 0 && (
        <Panel>
          <ul className="divide-y divide-linea">
            {datos.map((v) => (
              <FilaVenta
                key={v.id}
                venta={v}
                esGerente={esGerente}
                onCancelada={async (folio) => {
                  setMensaje({ tipo: "ok", texto: `Venta ${folio} cancelada. Los productos regresaron al inventario.` });
                  await recargar();
                }}
              />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <Panel className="px-5 py-4">
      <p className="text-[14px] text-grafito">{titulo}</p>
      <p className="text-[24px] font-bold text-tinta">{valor}</p>
    </Panel>
  );
}

function FilaVenta({
  venta: v,
  esGerente,
  onCancelada,
}: {
  venta: VentaResumen;
  esGerente: boolean;
  onCancelada: (folio: number) => Promise<void>;
}) {
  const [cancelando, setCancelando] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cancelada = v.estado === "CANCELADA";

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
    <li className="px-5 py-3">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <div className="w-20">
          <p className="font-bold text-tinta">Folio {v.folio}</p>
          <p className="text-[13px] text-grafito">{hora(v.creadoEn)}</p>
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[15px]">
            {v.piezas} {v.piezas === 1 ? "pieza" : "piezas"}, {nombreFormaPago(v.formaPago)}
            {v.referenciaPago ? ` (${v.formaPago === "TARJETA" ? "aut." : "ref."} ${v.referenciaPago})` : ""}
          </p>
          <p className="text-[13px] text-grafito">Cobró {v.cajero}</p>
        </div>
        <div className="text-right">
          <p className={`text-[17px] font-bold ${cancelada ? "text-grafito line-through" : ""}`}>{pesos(v.total)}</p>
          {cancelada && <Etiqueta tono="peligro">Cancelada</Etiqueta>}
        </div>
        <div className="flex gap-2">
          <Boton variante="secundario" onClick={() => imprimirTicket(v.id)}>
            Ticket
          </Boton>
          {esGerente && !cancelada && !cancelando && (
            <Boton variante="peligro" onClick={() => setCancelando(true)}>
              Cancelar
            </Boton>
          )}
        </div>
      </div>
      {cancelada && v.motivoCancelacion && (
        <p className="mt-1 text-[13px] text-grafito">Motivo: {v.motivoCancelacion}</p>
      )}
      {cancelando && (
        <form onSubmit={cancelar} className="mt-3 flex flex-col gap-2 rounded-xl border border-agotado/30 bg-agotado/5 p-3">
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
          <Aviso>{error}</Aviso>
        </form>
      )}
    </li>
  );
}
