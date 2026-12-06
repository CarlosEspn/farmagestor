"use client";

import { useState } from "react";
import { AgregarProducto, ElegirProveedor } from "@/components/pedidos";
import { Aviso, Boton, Campo, Entrada } from "@/components/ui";
import type { Proveedor } from "@/lib/pedidos";
import { descripcion, type Producto } from "@/lib/productos";
import { useLista } from "@/lib/use-lista";
import { textoError } from "@/lib/use-mensaje";

export interface RenglonEditor {
  producto: Pick<Producto, "id" | "nombre" | "concentracion" | "presentacion" | "existencia" | "stockMinimo">;
  cantidad: string;
}

export interface DatosPedido {
  proveedorId: string;
  nota: string;
  items: { productoId: string; cantidad: number }[];
}

const cantidadValida = (c: string) => /^\d+$/.test(c) && Number(c) >= 1 && Number(c) <= 100000;

/** Armar o cambiar un pedido: proveedor, nota y qué productos lleva. */
export function EditorPedido({
  inicial,
  textoGuardar,
  onGuardar,
  onCancelar,
}: {
  inicial: { proveedorId: string; nota: string; renglones: RenglonEditor[] };
  textoGuardar: string;
  onGuardar: (datos: DatosPedido) => Promise<void>;
  onCancelar?: () => void;
}) {
  const { datos: proveedores, recargar } = useLista<Proveedor>("/proveedores");
  const [proveedorId, setProveedorId] = useState(inicial.proveedorId);
  const [nota, setNota] = useState(inicial.nota);
  const [renglones, setRenglones] = useState(inicial.renglones);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  const invalidas = renglones.some((r) => !cantidadValida(r.cantidad));
  const piezas = invalidas ? 0 : renglones.reduce((s, r) => s + Number(r.cantidad), 0);
  const listo = !!proveedorId && renglones.length > 0 && !invalidas;

  function cambiar(id: string, cantidad: string) {
    setRenglones((rs) => rs.map((r) => (r.producto.id === id ? { ...r, cantidad } : r)));
  }

  async function guardar() {
    setEnviando(true);
    setError("");
    try {
      await onGuardar({
        proveedorId,
        nota,
        items: renglones.map((r) => ({ productoId: r.producto.id, cantidad: Number(r.cantidad) })),
      });
    } catch (e) {
      setError(textoError(e, "No se pudo guardar el pedido"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <ElegirProveedor valor={proveedorId} onChange={setProveedorId} proveedores={proveedores} onNuevo={() => recargar()} />
        <Campo etiqueta="Nota para el proveedor (opcional)">
          <Entrada value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Entregar en la mañana, urgente…" />
        </Campo>
      </div>

      <div className="flex flex-col gap-2">
        <p className="text-[14px] font-semibold text-tinta">Lo que lleva el pedido</p>
        {renglones.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-linea px-4 py-5 text-[15px] text-grafito">
            Todavía no lleva productos. Búscalos abajo para agregarlos.
          </p>
        ) : (
          <ul className="divide-y divide-linea rounded-2xl border border-linea bg-superficie">
            {renglones.map((r) => {
              const invalida = !cantidadValida(r.cantidad);
              return (
                <li key={r.producto.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="font-semibold text-tinta">{descripcion(r.producto)}</p>
                    <p className="text-[13px] text-grafito">
                      Hay {r.producto.existencia}, mínimo {r.producto.stockMinimo}
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-[14px] text-grafito">
                    Pedir
                    <input
                      type="number"
                      min={1}
                      step={1}
                      inputMode="numeric"
                      value={r.cantidad}
                      onChange={(e) => cambiar(r.producto.id, e.target.value)}
                      aria-invalid={invalida}
                      aria-label={`Piezas a pedir de ${descripcion(r.producto)}`}
                      className={`h-10 w-20 rounded-xl border bg-superficie px-2 text-right text-[16px] font-bold text-tinta ${
                        invalida ? "border-agotado" : "border-linea focus:border-tinta-2"
                      }`}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setRenglones((rs) => rs.filter((x) => x.producto.id !== r.producto.id))}
                    aria-label={`Quitar ${descripcion(r.producto)} del pedido`}
                    title="Quitar del pedido"
                    className="grid size-10 place-items-center rounded-xl text-grafito hover:bg-agotado/10 hover:text-agotado"
                  >
                    <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden>
                      <path d="M5 5l10 10M15 5 5 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <AgregarProducto
          excluir={renglones.map((r) => r.producto.id)}
          onAgregar={(p) =>
            setRenglones((rs) => [...rs, { producto: p, cantidad: String(Math.max(p.stockMinimo - p.existencia, 1)) }])
          }
        />
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Boton onClick={guardar} disabled={!listo || enviando}>
          {enviando ? "Guardando…" : textoGuardar}
        </Boton>
        {onCancelar && (
          <Boton variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        )}
        <span className="text-[14px] text-grafito">
          {!proveedorId
            ? "Elige el proveedor."
            : renglones.length === 0
              ? "Agrega al menos un producto."
              : invalidas
                ? "Revisa las cantidades en rojo: deben ser 1 o más."
                : `${renglones.length} ${renglones.length === 1 ? "producto" : "productos"}, ${piezas} ${piezas === 1 ? "pieza" : "piezas"}.`}
        </span>
      </div>
      <Aviso>{error}</Aviso>
    </div>
  );
}
