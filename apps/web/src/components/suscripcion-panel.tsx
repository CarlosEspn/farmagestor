"use client";

import { Fragment, useState, type FormEvent } from "react";
import { Aviso, Boton, Campo, Entrada, Panel, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import {
  fechaCorta,
  fechaDeMomento,
  fechaLarga,
  hoy,
  nombrePeriodo,
  PERIODOS,
  resumenSuscripcion,
  vencimientoTrasPago,
  type Suscripcion,
} from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

interface Movimiento {
  id: string;
  tipo: "PAGO" | "AJUSTE";
  meses: number | null;
  venceAntes: string | null;
  venceDespues: string | null;
  monto: string | null;
  nota: string | null;
  registradoPor: string | null;
  creadoEn: string;
  canceladoEn: string | null;
  canceladoPor: string | null;
  motivoCancelacion: string | null;
}

const pesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN" });

const colorTexto = { ok: "text-existe", alerta: "text-minimo", peligro: "text-agotado", neutro: "text-tinta" };

function explicacion(s: Suscripcion) {
  switch (s.estado) {
    case "SIN_VENCIMIENTO":
      return "Nunca se vence. Para ventas de por vida, amigos o tu propia farmacia.";
    case "VENCIDA":
      return "Nadie de esta farmacia puede entrar hasta que registres su pago.";
    case "POR_VENCER":
      return "Al gerente ya le aparece un aviso para que la renueve. Si no registras el pago, ese día se bloquea sola.";
    default:
      return `Faltan ${s.diasRestantes} días. Si para entonces no registras el pago, se bloquea sola.`;
  }
}

/** Vigencia de la farmacia: registrar pagos, cambiar la fecha a mano y ver el historial. */
export function SuscripcionPanel({
  farmaciaId,
  suscripcion,
  onCambio,
}: {
  farmaciaId: string;
  suscripcion: Suscripcion;
  onCambio: (s: Suscripcion) => void;
}) {
  const historial = useLista<Movimiento>(`/farmacias/${farmaciaId}/pagos`);
  const [modo, setModo] = useState<"nada" | "pago" | "ajuste">("nada");
  const [cancelando, setCancelando] = useState<string | null>(null);

  // Solo se puede cancelar el último movimiento vigente, y solo si es un pago.
  const ultimoVigente = historial.datos?.find((m) => !m.canceladoEn);
  const cancelable = ultimoVigente?.tipo === "PAGO" ? ultimoVigente.id : null;
  const cobrado = (historial.datos ?? [])
    .filter((m) => m.tipo === "PAGO" && !m.canceladoEn && m.monto != null)
    .reduce((total, m) => total + Number(m.monto), 0);
  const [mensaje, setMensaje] = useMensaje(6000);
  const resumen = resumenSuscripcion(suscripcion);

  async function listo(s: Suscripcion, texto: string) {
    onCambio(s);
    setModo("nada");
    setCancelando(null);
    setMensaje({ tipo: "ok", texto });
    await historial.recargar();
  }

  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-4 px-6 py-5">
        <div>
          <p className={`text-[20px] font-bold ${colorTexto[resumen.tono]}`}>{resumen.texto}</p>
          <p className="mt-1 max-w-[60ch] text-[15px] text-grafito">{explicacion(suscripcion)}</p>
        </div>
        {modo === "nada" && (
          <div className="flex flex-wrap gap-2">
            <Boton onClick={() => setModo("pago")}>Registrar pago</Boton>
            <Boton variante="secundario" onClick={() => setModo("ajuste")}>
              Cambiar fecha a mano
            </Boton>
          </div>
        )}
      </div>

      {mensaje && (
        <div className="px-6 pb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      {modo === "pago" && (
        <RegistrarPago
          farmaciaId={farmaciaId}
          suscripcion={suscripcion}
          onCancelar={() => setModo("nada")}
          onListo={(s) =>
            listo(
              s,
              s.venceEl
                ? `Pago registrado. Ahora vence el ${fechaLarga(s.venceEl)}.`
                : "Pago registrado. Ahora es ilimitada: no se vence nunca.",
            )
          }
        />
      )}
      {modo === "ajuste" && (
        <AjustarFecha
          farmaciaId={farmaciaId}
          suscripcion={suscripcion}
          onCancelar={() => setModo("nada")}
          onListo={(s) =>
            listo(
              s,
              !s.venceEl
                ? "Ahora es ilimitada: no se vence nunca."
                : s.estado === "VENCIDA"
                  ? `Fecha cambiada: la farmacia quedó bloqueada desde el ${fechaLarga(s.venceEl)}.`
                  : `Fecha cambiada: ahora vence el ${fechaLarga(s.venceEl)}.`,
            )
          }
        />
      )}

      <div className="border-t border-linea px-6 py-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[16px] font-bold text-tinta">Historial de pagos</h3>
          {cobrado > 0 && (
            <p className="text-[15px]">
              Cobrado en total: <strong>{pesos.format(cobrado)}</strong>
            </p>
          )}
        </div>
        <Aviso>{historial.error}</Aviso>
        {historial.datos && historial.datos.length === 0 && (
          <p className="mt-2 text-[15px] text-grafito">Todavía no hay pagos registrados.</p>
        )}
        {historial.datos && historial.datos.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[14px]">
              <thead className="text-grafito">
                <tr className="border-b border-linea">
                  <th className="py-2 pr-4 font-semibold">Fecha</th>
                  <th className="py-2 pr-4 font-semibold">Movimiento</th>
                  <th className="py-2 pr-4 font-semibold">Vence</th>
                  <th className="py-2 pr-4 text-right font-semibold">Monto</th>
                  <th className="py-2 pr-4 font-semibold">Registró</th>
                  <th className="py-2 pr-4 font-semibold">Nota</th>
                  <th className="py-2 font-semibold">
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {historial.datos.map((m) => {
                  const cancelado = Boolean(m.canceladoEn);
                  return (
                    <Fragment key={m.id}>
                      <tr className={cancelado ? "text-grafito" : ""}>
                        <td className="py-2 pr-4 whitespace-nowrap">{fechaDeMomento(m.creadoEn)}</td>
                        <td className="py-2 pr-4 whitespace-nowrap">
                          {m.tipo === "AJUSTE"
                            ? "Cambio a mano"
                            : m.meses
                              ? `Pago de ${nombrePeriodo(m.meses)}`
                              : "Pago ilimitado"}
                          {cancelado && <span className="block text-[13px] font-semibold text-agotado">Cancelado</span>}
                        </td>
                        <td className={`py-2 pr-4 whitespace-nowrap ${cancelado ? "line-through" : ""}`}>
                          {m.venceDespues ? fechaCorta(m.venceDespues) : "Nunca"}
                        </td>
                        <td className={`py-2 pr-4 text-right whitespace-nowrap ${cancelado ? "line-through" : ""}`}>
                          {m.monto != null ? pesos.format(Number(m.monto)) : ""}
                        </td>
                        <td className="py-2 pr-4">{m.registradoPor ?? ""}</td>
                        <td className="py-2 pr-4 text-grafito">
                          {m.nota ?? ""}
                          {cancelado && (
                            <span className="block text-[13px] text-agotado">
                              Cancelado el {fechaDeMomento(m.canceladoEn!)}
                              {m.canceladoPor ? ` por ${m.canceladoPor}` : ""}: {m.motivoCancelacion}
                            </span>
                          )}
                        </td>
                        <td className="py-2 text-right">
                          {m.id === cancelable && cancelando !== m.id && (
                            <button
                              className="text-[14px] font-semibold whitespace-nowrap text-agotado underline underline-offset-4"
                              onClick={() => {
                                setModo("nada");
                                setCancelando(m.id);
                              }}
                            >
                              Cancelar pago
                            </button>
                          )}
                        </td>
                      </tr>
                      {cancelando === m.id && (
                        <tr>
                          <td colSpan={7} className="pb-4">
                            <CancelarPago
                              farmaciaId={farmaciaId}
                              pago={m}
                              onCancelar={() => setCancelando(null)}
                              onListo={(s) => listo(s, textoCancelado(s))}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Panel>
  );
}

function RegistrarPago({
  farmaciaId,
  suscripcion,
  onCancelar,
  onListo,
}: {
  farmaciaId: string;
  suscripcion: Suscripcion;
  onCancelar: () => void;
  onListo: (s: Suscripcion) => Promise<void>;
}) {
  const [periodo, setPeriodo] = useState("12");
  const meses = periodo === "ilimitada" ? null : Number(periodo);
  const [monto, setMonto] = useState("");
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const nuevaFecha = meses ? vencimientoTrasPago(suscripcion.venceEl, meses) : null;
  const sigueVigente = suscripcion.venceEl && suscripcion.venceEl > hoy();

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const s = await api<Suscripcion>(`/farmacias/${farmaciaId}/pagos`, {
        method: "POST",
        body: { meses, monto: monto ? Number(monto) : null, nota },
      });
      await onListo(s);
    } catch (err) {
      setError(textoError(err, "No se pudo registrar el pago"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-4 border-t border-linea bg-papel/60 px-6 py-5 md:grid-cols-3">
      <p className="text-[16px] font-bold text-tinta md:col-span-3">Registrar pago</p>
      <Campo etiqueta="Pagó">
        <Selector value={periodo} onChange={(e) => setPeriodo(e.target.value)}>
          {PERIODOS.map((p) => (
            <option key={p.meses} value={p.meses}>
              {p.nombre}
            </option>
          ))}
          <option value="ilimitada">Ilimitada (nunca se vence)</option>
        </Selector>
      </Campo>
      <Campo etiqueta="Monto (opcional)" ayuda="En pesos">
        <Entrada
          type="number"
          inputMode="decimal"
          min="0"
          step="0.01"
          value={monto}
          onChange={(e) => setMonto(e.target.value)}
          placeholder="0.00"
        />
      </Campo>
      <Campo etiqueta="Nota (opcional)">
        <Entrada value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Transferencia, efectivo…" />
      </Campo>
      <p className="text-[15px] md:col-span-3">
        {nuevaFecha ? (
          <>
            Vencerá el <strong>{fechaLarga(nuevaFecha)}</strong>
            <span className="text-grafito">
              {sigueVigente ? ", sumado a lo que le quedaba." : ", contando desde hoy."}
            </span>
          </>
        ) : (
          <>
            <strong>No se vencerá nunca.</strong>
            <span className="text-grafito"> Si es de regalo, deja el monto vacío.</span>
          </>
        )}
      </p>
      {error && (
        <div className="md:col-span-3">
          <Aviso>{error}</Aviso>
        </div>
      )}
      <div className="flex gap-3 md:col-span-3">
        <Boton type="submit" disabled={enviando}>
          {enviando ? "Registrando…" : "Registrar pago"}
        </Boton>
        <Boton type="button" variante="secundario" onClick={onCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

function AjustarFecha({
  farmaciaId,
  suscripcion,
  onCancelar,
  onListo,
}: {
  farmaciaId: string;
  suscripcion: Suscripcion;
  onCancelar: () => void;
  onListo: (s: Suscripcion) => Promise<void>;
}) {
  const [sinVencimiento, setSinVencimiento] = useState(suscripcion.venceEl === null);
  const [fecha, setFecha] = useState(suscripcion.venceEl ?? hoy());
  const [nota, setNota] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const bloqueaHoy = !sinVencimiento && fecha <= hoy();

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const s = await api<Suscripcion>(`/farmacias/${farmaciaId}/vencimiento`, {
        method: "PUT",
        body: { venceEl: sinVencimiento ? null : fecha, nota },
      });
      await onListo(s);
    } catch (err) {
      setError(textoError(err, "No se pudo cambiar la fecha"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4 border-t border-linea bg-papel/60 px-6 py-5">
      <p className="text-[16px] font-bold text-tinta">Cambiar fecha a mano</p>
      <p className="max-w-[62ch] text-[14px] text-grafito">
        Úsalo para corregir un error o regalar días. Para un pago normal o una ilimitada usa Registrar pago.
      </p>
      <fieldset className="flex flex-col gap-3">
        <legend className="sr-only">Vencimiento</legend>
        <label className="flex flex-wrap items-center gap-3 text-[15px]">
          <input type="radio" name="tipo-vencimiento" checked={!sinVencimiento} onChange={() => setSinVencimiento(false)} />
          Vence el
          <Entrada
            type="date"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              setSinVencimiento(false);
            }}
            className="w-48"
            aria-label="Fecha de vencimiento"
          />
        </label>
        <label className="flex items-center gap-3 text-[15px]">
          <input type="radio" name="tipo-vencimiento" checked={sinVencimiento} onChange={() => setSinVencimiento(true)} />
          Ilimitada: nunca se vence
        </label>
      </fieldset>
      <div className="max-w-md">
        <Campo etiqueta="Nota (opcional)">
          <Entrada value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Motivo del cambio" />
        </Campo>
      </div>
      {bloqueaHoy && <Aviso tipo="alerta">Con esa fecha la farmacia queda bloqueada desde hoy.</Aviso>}
      <Aviso>{error}</Aviso>
      <div className="flex gap-3">
        <Boton type="submit" disabled={enviando || (!sinVencimiento && !fecha)}>
          {enviando ? "Guardando…" : "Guardar fecha"}
        </Boton>
        <Boton type="button" variante="secundario" onClick={onCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

/** Qué le pasa a la farmacia si se regresa a esta fecha. */
function consecuencia(venceEl: string | null) {
  if (!venceEl) return "quedará ilimitada, como estaba antes de este pago";
  if (venceEl <= hoy()) return "quedará bloqueada desde hoy, porque antes de este pago ya estaba vencida";
  return `volverá a vencer el ${fechaLarga(venceEl)}, como estaba antes de este pago`;
}

function textoCancelado(s: Suscripcion) {
  if (!s.venceEl) return "Pago cancelado. La farmacia quedó ilimitada, como estaba antes.";
  if (s.estado === "VENCIDA") return "Pago cancelado. La farmacia quedó bloqueada hasta que registres otro pago.";
  return `Pago cancelado. Ahora vence el ${fechaLarga(s.venceEl)}.`;
}

function CancelarPago({
  farmaciaId,
  pago,
  onCancelar,
  onListo,
}: {
  farmaciaId: string;
  pago: Movimiento;
  onCancelar: () => void;
  onListo: (s: Suscripcion) => Promise<void>;
}) {
  const [motivo, setMotivo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function confirmar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const s = await api<Suscripcion>(`/farmacias/${farmaciaId}/pagos/${pago.id}/cancelar`, {
        method: "POST",
        body: { motivo },
      });
      await onListo(s);
    } catch (err) {
      setError(textoError(err, "No se pudo cancelar el pago"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={confirmar} className="flex flex-col gap-3 rounded-xl border border-agotado/30 bg-agotado/5 p-4">
      <p className="text-[15px] font-bold text-agotado">Cancelar este pago</p>
      <p className="max-w-[70ch] text-[14px]">
        Úsalo si devolviste el dinero o el pago no entró. Al cancelarlo, la farmacia {consecuencia(pago.venceAntes)}. El
        registro se queda en el historial y su monto deja de contar como cobrado.
      </p>
      <div className="max-w-md">
        <Campo etiqueta="Motivo">
          <Entrada
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder="Devolución al cliente"
            autoFocus
          />
        </Campo>
      </div>
      <Aviso>{error}</Aviso>
      <div className="flex gap-3">
        <Boton type="submit" variante="peligro" disabled={enviando || motivo.trim().length < 3}>
          {enviando ? "Cancelando…" : "Sí, cancelar pago"}
        </Boton>
        <Boton type="button" variante="secundario" onClick={onCancelar}>
          No
        </Boton>
      </div>
    </form>
  );
}
