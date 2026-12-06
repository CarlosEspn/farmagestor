"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { EditorPedido } from "@/components/editor-pedido";
import { mesCompleto, SelectorMes } from "@/components/inventario-campos";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { aCentavos, fechaHora, pesos } from "@/lib/dinero";
import { actualizarContadores } from "@/lib/navegacion";
import { ligaWhatsApp, mensajePedido, NOMBRE_ESTADO, textoDias, type Pedido, type RenglonPedido } from "@/lib/pedidos";
import { descripcion } from "@/lib/productos";
import { hoy } from "@/lib/suscripcion";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export default function PedidoPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <DetallePedido />
    </SoloPara>
  );
}

type Modo = "ver" | "editar" | "recibir";

function DetallePedido() {
  const { id } = useParams<{ id: string }>();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [error, setError] = useState("");
  const [modo, setModo] = useState<Modo>("ver");
  const [mensaje, setMensaje] = useMensaje(10000);
  const [cancelando, setCancelando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setPedido(await api<Pedido>(`/pedidos/${id}`));
    } catch (e) {
      setError(textoError(e, "No se pudo cargar el pedido"));
    }
  }, [id]);
  useEffect(() => {
    void cargar();
  }, [cargar]);

  // Recién hecho: se invita a mandarlo.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("nuevo")) {
      setMensaje({ tipo: "ok", texto: "Pedido guardado. Ahora mándalo por WhatsApp o díctaselo al agente." });
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [setMensaje]);

  async function cancelar() {
    try {
      setPedido(await api<Pedido>(`/pedidos/${id}/cancelar`, { method: "POST" }));
      actualizarContadores();
      setCancelando(false);
      setMensaje({ tipo: "ok", texto: "El pedido quedó cancelado." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: textoError(e, "No se pudo cancelar") });
    }
  }

  if (error) return <Aviso>{error}</Aviso>;
  if (!pedido) return <p className="text-[15px] text-grafito">Cargando pedido…</p>;

  const pendiente = pedido.estado === "PENDIENTE";
  const piezas = pedido.items.reduce((s, i) => s + i.cantidad, 0);

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-wrap items-start gap-4">
        <Link
          href={`/inventario/pedidos${pendiente ? "" : `?estado=${pedido.estado}`}`}
          aria-label="Volver a pedidos"
          title="Volver a pedidos"
          className="grid size-10 shrink-0 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 text-[28px] leading-tight font-bold text-tinta">
            Pedido {pedido.folio} a {pedido.proveedor.nombre}
            <Etiqueta tono={pendiente ? "alerta" : pedido.estado === "RECIBIDO" ? "ok" : "neutro"}>{NOMBRE_ESTADO[pedido.estado]}</Etiqueta>
          </h1>
          <p className="text-[15px] text-grafito">
            {[
              `Lo hizo ${pedido.creadoPor} el ${fechaHora(pedido.creadoEn)}`,
              pedido.recibidoEn && `Lo recibió ${pedido.recibidoPor} el ${fechaHora(pedido.recibidoEn)}`,
              pedido.canceladoEn && `Lo canceló ${pedido.canceladoPor} el ${fechaHora(pedido.canceladoEn)}`,
            ]
              .filter(Boolean)
              // La hora ya termina en punto ("a.m."): no se le pone otro.
              .map((t) => ((t as string).endsWith(".") ? t : `${t}.`))
              .join(" ")}
          </p>
          {(pedido.proveedor.agente || pedido.proveedor.diasVisita.length > 0) && (
            <p className="text-[15px] text-grafito">
              {pedido.proveedor.agente && `Agente: ${pedido.proveedor.agente}. `}
              {pedido.proveedor.diasVisita.length > 0 && `Pasa o entrega: ${textoDias(pedido.proveedor.diasVisita)}.`}
            </p>
          )}
        </div>
      </header>

      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}

      {modo === "editar" && (
        <Panel className="p-5">
          <p className="mb-4 text-[17px] font-bold text-tinta">Cambiar el pedido</p>
          <EditorPedido
            inicial={{
              proveedorId: pedido.proveedor.id,
              nota: pedido.nota ?? "",
              renglones: pedido.items.map((i) => ({
                producto: { ...i, id: i.productoId },
                cantidad: String(i.cantidad),
              })),
            }}
            textoGuardar="Guardar cambios"
            onGuardar={async (datos) => {
              setPedido(await api<Pedido>(`/pedidos/${id}`, { method: "PATCH", body: datos }));
              setModo("ver");
              setMensaje({ tipo: "ok", texto: "Pedido cambiado. Si ya lo habías mandado, mándalo otra vez." });
            }}
            onCancelar={() => setModo("ver")}
          />
        </Panel>
      )}

      {modo === "recibir" && (
        <Recibir
          pedido={pedido}
          onRecibido={(p) => {
            setPedido(p);
            actualizarContadores();
            setModo("ver");
            const llegaron = p.items.reduce((s, i) => s + (i.cantidadRecibida ?? 0), 0);
            setMensaje({ tipo: "ok", texto: `Listo: se sumaron ${llegaron} piezas al inventario, con su costo y caducidad.` });
          }}
          onCancelar={() => setModo("ver")}
        />
      )}

      {modo === "ver" && (
        <>
          {pendiente && (
            <div className="flex flex-wrap items-center gap-3">
              <Boton onClick={() => setModo("recibir")}>
                <Icono nombre="inventario" tamano={18} />
                Ya llegó: recibir mercancía
              </Boton>
              <a
                href={ligaWhatsApp(pedido.proveedor.telefono, mensajePedido(pedido))}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-linea bg-superficie px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
              >
                Mandar por WhatsApp
              </a>
              <Boton variante="secundario" onClick={() => setModo("editar")}>
                Cambiar
              </Boton>
              {!cancelando ? (
                <button type="button" onClick={() => setCancelando(true)} className="text-[15px] font-semibold text-agotado hover:underline">
                  Cancelar pedido
                </button>
              ) : (
                <span className="flex flex-wrap items-center gap-2 rounded-xl border border-agotado/30 bg-agotado/8 px-3 py-1.5 text-[14px] text-agotado">
                  ¿Ya no va a llegar?
                  <button type="button" onClick={cancelar} className="font-bold underline">
                    Sí, cancelarlo
                  </button>
                  <button type="button" onClick={() => setCancelando(false)} className="font-semibold text-tinta underline">
                    No
                  </button>
                </span>
              )}
            </div>
          )}
          {pendiente && !pedido.proveedor.telefono && (
            <p className="text-[14px] text-grafito">
              {pedido.proveedor.nombre} no tiene teléfono guardado: WhatsApp te va a pedir elegir el contacto. Puedes agregarlo en{" "}
              <Link href="/inventario/proveedores" className="font-semibold text-acento hover:underline">
                Proveedores
              </Link>
              .
            </p>
          )}
          {pedido.nota && (
            <p className="w-fit rounded-xl border border-linea bg-superficie px-3 py-2 text-[15px] text-texto">Nota: {pedido.nota}</p>
          )}
          {pedido.estado === "RECIBIDO" ? <ListaRecibida items={pedido.items} /> : <ListaPedida items={pedido.items} piezas={piezas} />}
        </>
      )}
    </div>
  );
}

/** Lo que se pidió, con la cantidad grande para dictárselo al agente. */
function ListaPedida({ items, piezas }: { items: RenglonPedido[]; piezas: number }) {
  return (
    <Panel className="p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[18px] font-bold text-tinta">Lo que se pidió</h2>
        <p className="text-[14px] text-grafito">
          {items.length} {items.length === 1 ? "producto" : "productos"}, {piezas} {piezas === 1 ? "pieza" : "piezas"}
        </p>
      </div>
      <ul className="divide-y divide-linea">
        {items.map((i) => (
          <li key={i.productoId} className="flex items-center gap-4 py-3">
            <span className="w-14 shrink-0 text-right font-titulo text-[24px] font-bold text-tinta">{i.cantidad}</span>
            <span className="min-w-0">
              <span className="block text-[16px] font-semibold text-tinta">{descripcion(i)}</span>
              <span className="block text-[13px] text-grafito">
                {i.codigoBarras ? `${i.codigoBarras}. ` : ""}Hay {i.existencia}, mínimo {i.stockMinimo}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function ListaRecibida({ items }: { items: RenglonPedido[] }) {
  const total = items.reduce((s, i) => s + (i.costoUnitario ? aCentavos(i.costoUnitario) * (i.cantidadRecibida ?? 0) : 0), 0);
  return (
    <Panel className="p-5">
      <h2 className="mb-3 text-[18px] font-bold text-tinta">Lo que llegó</h2>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-[14px]">
          <thead className="text-grafito">
            <tr className="border-b border-linea">
              <th className="py-2 pr-3 font-semibold">Producto</th>
              <th className="py-2 pr-3 text-right font-semibold">Se pidieron</th>
              <th className="py-2 pr-3 text-right font-semibold">Llegaron</th>
              <th className="py-2 pr-3 text-right font-semibold">Costo c/u</th>
              <th className="py-2 text-right font-semibold">Subtotal</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {items.map((i) => {
              const faltaron = (i.cantidadRecibida ?? 0) < i.cantidad;
              return (
                <tr key={i.productoId}>
                  <td className="py-2 pr-3 font-semibold text-tinta">{descripcion(i)}</td>
                  <td className="py-2 pr-3 text-right">{i.cantidad}</td>
                  <td className={`py-2 pr-3 text-right font-semibold ${faltaron ? "text-alerta" : "text-tinta"}`}>{i.cantidadRecibida ?? 0}</td>
                  <td className="py-2 pr-3 text-right">{i.costoUnitario ? pesos(i.costoUnitario) : "Sin anotar"}</td>
                  <td className="py-2 text-right">
                    {i.costoUnitario ? pesos((aCentavos(i.costoUnitario) * (i.cantidadRecibida ?? 0)) / 100) : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="border-t border-linea">
              <td colSpan={4} className="py-2 pr-3 text-right font-semibold text-tinta">
                Total
              </td>
              <td className="py-2 text-right font-titulo text-[18px] font-bold text-tinta">{pesos(total / 100)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </Panel>
  );
}

// ---------- Recibir ----------

interface RenglonRecibir {
  llegaron: string;
  costo: string;
  caducidad: string;
  lote: string;
  noCaduca: boolean;
}

const entero = (v: string) => /^\d+$/.test(v);

function revisar(r: RenglonRecibir): string | null {
  if (!entero(r.llegaron)) return "Escribe cuántas llegaron (0 si no llegó).";
  if (r.costo !== "" && !(Number(r.costo) >= 0)) return "El costo no es válido.";
  if (Number(r.llegaron) > 0 && !r.noCaduca && !mesCompleto(r.caducidad)) return "Elige la caducidad, o marca que no caduca.";
  return null;
}

function Recibir({ pedido, onRecibido, onCancelar }: { pedido: Pedido; onRecibido: (p: Pedido) => void; onCancelar: () => void }) {
  const anio = Number(hoy().slice(0, 4));
  const [renglones, setRenglones] = useState<Record<string, RenglonRecibir>>(() =>
    Object.fromEntries(
      pedido.items.map((i) => [
        i.productoId,
        { llegaron: String(i.cantidad), costo: i.costoActual === null ? "" : String(Number(i.costoActual)), caducidad: "", lote: "", noCaduca: false },
      ]),
    ),
  );
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [intento, setIntento] = useState(false);

  const errores = pedido.items.map((i) => revisar(renglones[i.productoId]));
  const conError = errores.filter(Boolean).length;
  const piezas = pedido.items.reduce((s, i) => s + (entero(renglones[i.productoId].llegaron) ? Number(renglones[i.productoId].llegaron) : 0), 0);
  const total = pedido.items.reduce((s, i) => {
    const r = renglones[i.productoId];
    return s + (entero(r.llegaron) && r.costo !== "" ? aCentavos(r.costo) * Number(r.llegaron) : 0);
  }, 0);

  function cambiar(id: string, cambio: Partial<RenglonRecibir>) {
    setRenglones((rs) => ({ ...rs, [id]: { ...rs[id], ...cambio } }));
  }

  async function guardar() {
    setIntento(true);
    if (conError > 0 || piezas === 0) return;
    setEnviando(true);
    setError("");
    try {
      const p = await api<Pedido>(`/pedidos/${pedido.id}/recibir`, {
        method: "POST",
        body: {
          items: pedido.items.map((i) => {
            const r = renglones[i.productoId];
            return {
              productoId: i.productoId,
              cantidad: Number(r.llegaron),
              costo: r.costo === "" ? null : Number(r.costo),
              ...(r.noCaduca ? { sinCaducidad: true } : { caducidad: mesCompleto(r.caducidad) ? r.caducidad : null, lote: r.lote }),
            };
          }),
        },
      });
      onRecibido(p);
    } catch (e) {
      setError(textoError(e, "No se pudo recibir el pedido"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Panel className="flex flex-col gap-4 p-5">
      <div>
        <h2 className="text-[18px] font-bold text-tinta">Recibir la mercancía</h2>
        <p className="max-w-[80ch] text-[14px] text-grafito">
          Revisa contra la factura: cuántas llegaron de cada producto (0 si no llegó), lo que costó cada pieza y su caducidad. Al guardar,
          todo se suma al inventario de un jalón y el costo de cada producto se recalcula.
        </p>
      </div>
      <ul className="flex flex-col gap-3">
        {pedido.items.map((i, n) => {
          const r = renglones[i.productoId];
          const problema = intento ? errores[n] : null;
          const noLlego = r.llegaron === "0";
          return (
            <li
              key={i.productoId}
              className={`flex flex-col gap-3 rounded-2xl border p-4 ${problema ? "border-agotado/50" : "border-linea"} ${noLlego ? "bg-papel/70" : "bg-superficie"}`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold text-tinta">{descripcion(i)}</p>
                <p className="text-[13px] text-grafito">Se pidieron {i.cantidad}</p>
              </div>
              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-tinta">
                  Llegaron
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={r.llegaron}
                    onChange={(e) => cambiar(i.productoId, { llegaron: e.target.value })}
                    className="h-11 w-24 rounded-xl border border-linea bg-superficie px-3 text-right text-[16px] font-bold text-tinta focus:border-tinta-2"
                  />
                </label>
                {!noLlego && (
                  <>
                    <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-tinta">
                      Costo por pieza
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={r.costo}
                        onChange={(e) => cambiar(i.productoId, { costo: e.target.value })}
                        placeholder="0.00"
                        className="h-11 w-28 rounded-xl border border-linea bg-superficie px-3 text-right text-[15px] text-texto focus:border-tinta-2"
                      />
                    </label>
                    {!r.noCaduca && (
                      <>
                        <SelectorMes valor={r.caducidad} onChange={(v) => cambiar(i.productoId, { caducidad: v })} desdeAnio={anio} hastaAnio={anio + 10} />
                        <label className="flex flex-col gap-1.5 text-[14px] font-semibold text-tinta">
                          Lote (opcional)
                          <input
                            value={r.lote}
                            onChange={(e) => cambiar(i.productoId, { lote: e.target.value })}
                            className="h-11 w-36 rounded-xl border border-linea bg-superficie px-3 text-[15px] text-texto focus:border-tinta-2"
                          />
                        </label>
                      </>
                    )}
                    <label className="flex h-11 items-center gap-2 text-[14px]">
                      <input type="checkbox" checked={r.noCaduca} onChange={(e) => cambiar(i.productoId, { noCaduca: e.target.checked })} />
                      No caduca
                    </label>
                  </>
                )}
              </div>
              {problema && <p className="text-[14px] font-semibold text-agotado">{problema}</p>}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3 border-t border-linea pt-4">
        <Boton onClick={guardar} disabled={enviando}>
          {enviando ? "Guardando…" : "Sumar al inventario"}
        </Boton>
        <Boton variante="secundario" onClick={onCancelar}>
          Cancelar
        </Boton>
        <span className="text-[14px] text-grafito">
          Llegan {piezas} {piezas === 1 ? "pieza" : "piezas"}
          {total > 0 && `, ${pesos(total / 100)} en total`}.
        </span>
      </div>
      {intento && conError > 0 && (
        <Aviso>{`Revisa ${conError === 1 ? "el producto marcado en rojo" : `los ${conError} productos marcados en rojo`}.`}</Aviso>
      )}
      {intento && conError === 0 && piezas === 0 && <Aviso>No llegó nada. Si el pedido ya no va a llegar, cancélalo.</Aviso>}
      <Aviso>{error}</Aviso>
    </Panel>
  );
}
