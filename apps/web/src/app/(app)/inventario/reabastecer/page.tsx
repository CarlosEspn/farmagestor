"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ElegirProveedor } from "@/components/pedidos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, claseOpcion, Entrada, Etiqueta, GrupoOpciones, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { descargarPedidoExcel } from "@/lib/excel-pedido";
import type { Pedido, Proveedor } from "@/lib/pedidos";
import { descripcion, estadoExistencia, ubicacion } from "@/lib/productos";
import { COBERTURAS, recomendar, type ProductoReabastecer, type Recomendacion } from "@/lib/recomendacion";
import { fechaLarga, hoy } from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";
import { textoError } from "@/lib/use-mensaje";
import { useSesion } from "@/lib/sesion";

export default function ReabastecerPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Reabastecer />
    </SoloPara>
  );
}

interface Seleccion {
  marcado: boolean;
  cantidad: string;
  /** Si el gerente ya lo movió a mano, ya no se cambia solo al cambiar los días. */
  tocado: boolean;
}

/** Para buscar sin importar mayúsculas ni acentos ("acido" encuentra "Ácido"). */
const normalizar = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function coincide(p: ProductoReabastecer, busqueda: string) {
  if (!busqueda) return true;
  return [p.nombre, p.sustanciaActiva, p.codigoBarras, p.categoria, p.concentracion, p.presentacion].some(
    (campo) => campo && normalizar(campo).includes(busqueda),
  );
}

const cantidadValida = (c: string) => /^\d+$/.test(c) && Number(c) >= 1 && Number(c) <= 100000;
/** Lo que ya está en un pedido por llegar empieza sin marcar, para no pedirlo dos veces. */
const sugerida = (r: Recomendacion, yaPedido = false): Seleccion => ({
  marcado: r.recomendado > 0 && !yaPedido,
  cantidad: String(r.recomendado),
  tocado: false,
});

/**
 * Lo que está en su mínimo o por debajo, del más urgente al menos urgente.
 * Para cada producto: lo que falta para el mínimo, lo recomendado según las ventas y por qué.
 * Se marcan los productos a pedir y la cantidad; con eso se descarga el Excel o se imprime.
 */
function Reabastecer() {
  const { perfil } = useSesion();
  const { datos, error } = useLista<ProductoReabastecer>("/productos/reabastecer");
  const [dias, setDias] = useState<number>(15);
  const [texto, setTexto] = useState("");
  const busqueda = normalizar(texto.trim());
  const [seleccion, setSeleccion] = useState<Record<string, Seleccion>>({});
  const [descargando, setDescargando] = useState(false);
  const [errorExcel, setErrorExcel] = useState("");
  const [haciendoPedido, setHaciendoPedido] = useState(false);
  const casillaTodos = useRef<HTMLInputElement>(null);

  const recomendaciones = useMemo(
    () => new Map((datos ?? []).map((p) => [p.id, recomendar(p, dias)])),
    [datos, dias],
  );

  // Al cargar o al cambiar los días, lo que no se ha tocado toma la cantidad recomendada.
  useEffect(() => {
    if (!datos) return;
    setSeleccion((actual) =>
      Object.fromEntries(
        datos.map((p) => {
          const previa = actual[p.id];
          return [p.id, previa?.tocado ? previa : sugerida(recomendaciones.get(p.id)!, !!p.pedido)];
        }),
      ),
    );
  }, [datos, recomendaciones]);

  const marcados = (datos ?? []).filter((p) => seleccion[p.id]?.marcado);
  const hayInvalidas = marcados.some((p) => !cantidadValida(seleccion[p.id].cantidad));
  const piezas = hayInvalidas ? 0 : marcados.reduce((s, p) => s + Number(seleccion[p.id].cantidad), 0);
  // La búsqueda solo oculta filas: lo marcado que no se ve también va en el Excel y en la impresión.
  const visibles = (datos ?? []).filter((p) => coincide(p, busqueda));
  const marcadosVisibles = visibles.filter((p) => seleccion[p.id]?.marcado).length;
  const marcadosOcultos = marcados.length - marcadosVisibles;
  const todos = visibles.length > 0 && marcadosVisibles === visibles.length;
  const cobertura = COBERTURAS.find((c) => c.dias === dias)!.nombre;

  useEffect(() => {
    if (casillaTodos.current) casillaTodos.current.indeterminate = marcadosVisibles > 0 && !todos;
  }, [marcadosVisibles, todos]);

  function cambiar(id: string, cambio: Partial<Seleccion>) {
    setSeleccion((s) => ({ ...s, [id]: { ...s[id], ...cambio, tocado: true } }));
  }

  /** Al marcar un producto sin cantidad válida, se le pone la recomendada. */
  function conCantidad(id: string, v: Seleccion, marcar: boolean): Seleccion {
    const cantidad =
      marcar && !cantidadValida(v.cantidad) ? String(recomendaciones.get(id)!.recomendado) : v.cantidad;
    return { ...v, marcado: marcar, cantidad, tocado: true };
  }

  function marcar(id: string, marcado: boolean) {
    setSeleccion((s) => ({ ...s, [id]: conCantidad(id, s[id], marcado) }));
  }

  /** Marca o desmarca los que se ven (si hay búsqueda, solo esos). */
  function marcarTodos(marcado: boolean) {
    const ids = new Set(visibles.map((p) => p.id));
    setSeleccion((s) =>
      Object.fromEntries(Object.entries(s).map(([id, v]) => [id, ids.has(id) ? conCantidad(id, v, marcado) : v])),
    );
  }

  async function descargar() {
    setDescargando(true);
    setErrorExcel("");
    try {
      await descargarPedidoExcel(
        perfil.farmacia?.nombre ?? "",
        cobertura,
        marcados.map((p) => ({
          producto: p,
          recomendacion: recomendaciones.get(p.id)!,
          cantidad: Number(seleccion[p.id].cantidad),
        })),
      );
    } catch (e) {
      setErrorExcel(textoError(e, "No se pudo crear el Excel"));
    } finally {
      setDescargando(false);
    }
  }

  const puedeExportar = marcados.length > 0 && !hayInvalidas;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-center gap-4">
        <Link
          href="/inventario"
          aria-label="Volver al inventario"
          title="Volver al inventario"
          className="no-imprimir grid size-10 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <div className="flex-1">
          <h1 className="text-[28px] leading-tight font-bold text-tinta">Por reabastecer</h1>
          <p className="text-[15px] text-grafito">
            {perfil.farmacia?.nombre}, {fechaLarga(hoy())}
          </p>
        </div>
      </header>

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">Nada por reabastecer: todo está arriba de su mínimo.</Panel>
      )}

      {datos && datos.length > 0 && (
        <>
          <p className="no-imprimir max-w-[80ch] text-[15px] text-grafito">
            Aquí salen los productos que llegaron a su mínimo o están por debajo. Marca lo que vas a pedir, ajusta la
            cantidad y da Hacer pedido para elegir el proveedor y mandárselo. El Excel y la lista impresa también solo
            llevan los marcados.
          </p>
          <div className="no-imprimir flex flex-wrap items-center justify-between gap-4">
            <Entrada
              type="search"
              placeholder="Buscar por nombre, sustancia o código"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="w-full max-w-sm"
              aria-label="Buscar producto"
            />
            <div className="flex items-center gap-3">
              <span className="text-[14px] font-semibold text-tinta">Recomendar para</span>
              <GrupoOpciones etiqueta="Recomendar para" rol="radiogroup">
                {COBERTURAS.map((c) => (
                  <button
                    key={c.dias}
                    role="radio"
                    aria-checked={dias === c.dias}
                    onClick={() => setDias(c.dias)}
                    className={claseOpcion(dias === c.dias)}
                  >
                    {c.nombre}
                  </button>
                ))}
              </GrupoOpciones>
            </div>
          </div>

          {/* En pantallas anchas la tabla no necesita scroll de lado, y así los títulos se quedan fijos arriba. */}
          <Panel className="overflow-x-auto xl:overflow-visible">
            <table className="w-full min-w-[860px] text-left text-[15px]">
              <thead className="encabezado-fijo text-[13px] leading-tight text-grafito">
                <tr>
                  <th className="w-12 py-2 pl-5 print:hidden">
                    <input
                      ref={casillaTodos}
                      type="checkbox"
                      checked={todos}
                      onChange={(e) => marcarTodos(e.target.checked)}
                      aria-label="Marcar todos"
                      title="Marcar todos"
                      className="size-4 accent-acento"
                    />
                  </th>
                  <th className="px-3 py-2 font-semibold print:pl-0">Producto</th>
                  <th className="px-3 py-2 text-right font-semibold">Hay</th>
                  <th className="px-3 py-2 text-right font-semibold">Mínimo</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Vendidos
                    <span className="block font-normal">mes / semana</span>
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">Recomendado</th>
                  <th className="px-5 py-2 text-right font-semibold">Pedir</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-linea">
                {datos.map((p) => {
                  const estado = estadoExistencia(p.existencia, p.stockMinimo);
                  const r = recomendaciones.get(p.id)!;
                  const sel = seleccion[p.id] ?? sugerida(r, !!p.pedido);
                  const invalida = sel.marcado && !cantidadValida(sel.cantidad);
                  const oculto = !coincide(p, busqueda);
                  // Lo que la búsqueda oculta no se ve en pantalla, pero si está marcado sí sale al imprimir.
                  const clases = [
                    "align-top",
                    sel.marcado ? "" : "bg-papel/70 text-grafito print:hidden",
                    oculto ? (sel.marcado ? "hidden print:table-row" : "hidden") : "",
                  ].join(" ");
                  return (
                    <tr key={p.id} className={clases}>
                      <td className="py-3 pl-5 print:hidden">
                        <input
                          type="checkbox"
                          checked={sel.marcado}
                          onChange={(e) => marcar(p.id, e.target.checked)}
                          aria-label={`Pedir ${descripcion(p)}`}
                          className="mt-1 size-4 accent-acento"
                        />
                      </td>
                      <td className="px-3 py-3 print:pl-0">
                        <span className={`font-semibold ${sel.marcado ? "text-tinta" : ""}`}>{descripcion(p)}</span>
                        {p.codigoBarras && <span className="block text-[13px] text-grafito">{p.codigoBarras}</span>}
                        {ubicacion(p) && <span className="block text-[13px] text-tinta">{ubicacion(p)}</span>}
                        <span className="mt-1 block max-w-[46ch] text-[13px] leading-snug text-grafito">{r.nota}</span>
                        {p.pedido && (
                          <Link
                            href={`/inventario/pedidos/${p.pedido.id}`}
                            className="mt-1.5 inline-flex w-fit rounded-full bg-tinta-suave px-2.5 py-0.5 text-[13px] font-semibold text-tinta hover:underline print:hidden"
                          >
                            Ya pedido: {p.pedido.cantidad} en el pedido {p.pedido.folio} a {p.pedido.proveedor}
                          </Link>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <Etiqueta tono={estado.tono}>{p.existencia}</Etiqueta>
                      </td>
                      <td className="px-3 py-3 text-right">{p.stockMinimo}</td>
                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        {p.vendidos30} / {p.vendidos7}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => cambiar(p.id, { cantidad: String(r.recomendado), marcado: true })}
                          disabled={sel.cantidad === String(r.recomendado)}
                          title="Usar la cantidad recomendada"
                          className="rounded-xl px-2 py-1 font-bold text-tinta-2 enabled:underline enabled:underline-offset-4 enabled:hover:bg-tinta-suave disabled:cursor-default"
                        >
                          {r.recomendado}
                        </button>
                      </td>
                      <td className="px-5 py-2 text-right">
                        <input
                          type="number"
                          min={1}
                          step={1}
                          inputMode="numeric"
                          value={sel.cantidad}
                          // Escribir una cantidad marca el producto.
                          onChange={(e) => cambiar(p.id, { cantidad: e.target.value, marcado: true })}
                          aria-label={`Cantidad a pedir de ${descripcion(p)}`}
                          aria-invalid={invalida}
                          className={`h-9 w-20 rounded-xl border bg-superficie px-2 text-right text-[16px] font-bold print:h-auto print:border-0 print:p-0 ${
                            invalida ? "border-agotado" : "border-linea focus:border-tinta-2"
                          }`}
                        />
                      </td>
                    </tr>
                  );
                })}
                {visibles.length === 0 && (
                  <tr className="print:hidden">
                    <td colSpan={7} className="px-5 py-6 text-center text-grafito">
                      Ningún producto coincide con «{texto.trim()}».
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <div className="flex flex-col gap-1 border-t border-linea px-5 py-3 text-[13px] text-grafito print:px-0">
              {busqueda && (
                <p className="print:hidden">
                  Mostrando {visibles.length} de {datos.length}.
                  {marcadosOcultos > 0 &&
                    ` ${marcadosOcultos} ${marcadosOcultos === 1 ? "marcado no se ve" : "marcados no se ven"} por la búsqueda, pero también ${marcadosOcultos === 1 ? "va" : "van"} en el Excel.`}
                </p>
              )}
              <p className="font-semibold text-tinta">
                {marcados.length === 0
                  ? "Ningún producto marcado."
                  : `${marcados.length} ${marcados.length === 1 ? "producto" : "productos"} a pedir${
                      piezas > 0 ? `, ${piezas} piezas en total` : ""
                    }.`}
              </p>
              <p className="max-w-[90ch]">
                Recomendado: lo que se vende en {cobertura} (con el ritmo más alto entre el último mes y la última
                semana), más el mínimo, menos lo que hay; si ya llegó al mínimo, al menos 1. Las ventas canceladas no
                cuentan. Da clic en el número recomendado para usarlo como cantidad a pedir.
              </p>
            </div>
          </Panel>

          {haciendoPedido && puedeExportar && (
            <HacerPedido
              items={marcados.map((p) => ({ productoId: p.id, cantidad: Number(seleccion[p.id].cantidad) }))}
              onCancelar={() => setHaciendoPedido(false)}
            />
          )}

          {/* Siempre a la vista, aunque la lista sea larga. */}
          <div className="no-imprimir vidrio sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl p-3">
            {!haciendoPedido && (
              <Boton onClick={() => setHaciendoPedido(true)} disabled={!puedeExportar}>
                Hacer pedido
              </Boton>
            )}
            <Boton variante="secundario" onClick={descargar} disabled={!puedeExportar || descargando}>
              {descargando ? "Creando Excel…" : "Descargar Excel"}
            </Boton>
            <Boton variante="secundario" onClick={() => window.print()} disabled={!puedeExportar}>
              Imprimir lista
            </Boton>
            {marcados.length === 0 && <span className="text-[14px] text-grafito">Marca al menos un producto.</span>}
            {hayInvalidas && (
              <span className="text-[14px] text-agotado">Revisa las cantidades en rojo: deben ser 1 o más.</span>
            )}
            {puedeExportar && (
              <span className="text-[14px] font-semibold text-tinta">
                {marcados.length} {marcados.length === 1 ? "producto" : "productos"}, {piezas} {piezas === 1 ? "pieza" : "piezas"}
              </span>
            )}
          </div>
          <Aviso>{errorExcel}</Aviso>
        </>
      )}
    </div>
  );
}

/** Elegir el proveedor y guardar el pedido con lo marcado; luego se abre el pedido para mandarlo. */
function HacerPedido({ items, onCancelar }: { items: { productoId: string; cantidad: number }[]; onCancelar: () => void }) {
  const router = useRouter();
  const { datos: proveedores, recargar } = useLista<Proveedor>("/proveedores");
  const [proveedorId, setProveedorId] = useState("");
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const piezas = items.reduce((s, i) => s + i.cantidad, 0);
  // Se abre abajo de la lista: se baja hasta aquí para que se vea.
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => panel.current?.scrollIntoView({ behavior: "smooth", block: "center" }), []);

  async function guardar() {
    setEnviando(true);
    setError("");
    try {
      const p = await api<Pedido>("/pedidos", { method: "POST", body: { proveedorId, nota, items } });
      router.push(`/inventario/pedidos/${p.id}?nuevo=1`);
    } catch (e) {
      setError(textoError(e, "No se pudo guardar el pedido"));
      setEnviando(false);
    }
  }

  return (
    <div ref={panel} className="no-imprimir">
      <Panel className="flex flex-col gap-4 p-5">
        <div>
          <p className="text-[17px] font-bold text-tinta">Hacer pedido</p>
          <p className="text-[14px] text-grafito">
            Van {items.length} {items.length === 1 ? "producto" : "productos"}, {piezas} {piezas === 1 ? "pieza" : "piezas"}. Después lo
            puedes cambiar o agregarle más.
          </p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <ElegirProveedor valor={proveedorId} onChange={setProveedorId} proveedores={proveedores} onNuevo={() => recargar()} />
          <Campo etiqueta="Nota para el proveedor (opcional)">
            <Entrada value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Entregar en la mañana, urgente…" />
          </Campo>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Boton onClick={guardar} disabled={!proveedorId || enviando}>
            {enviando ? "Guardando…" : "Guardar pedido"}
          </Boton>
          <Boton variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        </div>
        <Aviso>{error}</Aviso>
      </Panel>
    </div>
  );
}
