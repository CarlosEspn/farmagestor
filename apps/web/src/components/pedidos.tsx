"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Icono } from "@/components/iconos";
import { Aviso, Boton, Campo, claseOpcion, Entrada, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import { DIAS, nombreParaElegir, type Proveedor } from "@/lib/pedidos";
import { descripcion, type Producto } from "@/lib/productos";
import { textoError } from "@/lib/use-mensaje";

/** Pedidos / Proveedores, arriba de esas dos pantallas. */
export function PestanasCompras({ actual }: { actual: "pedidos" | "proveedores" }) {
  return (
    <nav aria-label="Pedidos y proveedores" className="vidrio mb-5 flex w-fit flex-wrap gap-1 rounded-2xl p-1">
      <Link href="/inventario/pedidos" aria-current={actual === "pedidos" ? "page" : undefined} className={claseOpcion(actual === "pedidos")}>
        Pedidos
      </Link>
      <Link
        href="/inventario/proveedores"
        aria-current={actual === "proveedores" ? "page" : undefined}
        className={claseOpcion(actual === "proveedores")}
      >
        Proveedores
      </Link>
      <Link href="/inventario/reabastecer" className={claseOpcion(false)}>
        Por reabastecer
      </Link>
    </nav>
  );
}

// ---------- Proveedores ----------

export interface FormaProveedor {
  nombre: string;
  telefono: string;
  agente: string;
  diasVisita: number[];
  rfc: string;
  direccion: string;
}

const formaDe = (p?: Proveedor): FormaProveedor => ({
  nombre: p?.nombre ?? "",
  telefono: p?.telefono ?? "",
  agente: p?.agente ?? "",
  diasVisita: p?.diasVisita ?? [],
  rfc: p?.rfc ?? "",
  direccion: p?.direccion ?? "",
});

/** Alta o edición de un proveedor. `compacto`: solo nombre y teléfono (para darlo de alta al hacer un pedido). */
export function FormularioProveedor({
  proveedor,
  compacto = false,
  onGuardado,
  onCancelar,
}: {
  proveedor?: Proveedor;
  compacto?: boolean;
  onGuardado: (p: Proveedor) => void | Promise<void>;
  onCancelar?: () => void;
}) {
  const inicial = formaDe(proveedor);
  const [form, setForm] = useState(inicial);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const hayCambios = JSON.stringify(form) !== JSON.stringify(inicial);
  const texto = (k: keyof FormaProveedor) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  function alternarDia(d: number) {
    setForm((f) => ({ ...f, diasVisita: f.diasVisita.includes(d) ? f.diasVisita.filter((x) => x !== d) : [...f.diasVisita, d] }));
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    e.stopPropagation(); // puede ir dentro de otro formulario de la pantalla
    setEnviando(true);
    setError("");
    try {
      const p = await api<Omit<Proveedor, "pendientes">>(proveedor ? `/proveedores/${proveedor.id}` : "/proveedores", {
        method: proveedor ? "PATCH" : "POST",
        body: form,
      });
      await onGuardado({ pendientes: 0, ...p });
    } catch (err) {
      setError(textoError(err, "No se pudo guardar el proveedor"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-4 md:grid-cols-2">
      <Campo etiqueta="Nombre del proveedor">
        <Entrada value={form.nombre} onChange={texto("nombre")} placeholder="Nadro, Marzam, Farmacéutica del Centro…" required autoFocus />
      </Campo>
      <Campo etiqueta="Teléfono o WhatsApp" ayuda="A 10 dígitos. A este número se manda el pedido.">
        <Entrada value={form.telefono} onChange={texto("telefono")} inputMode="tel" placeholder="312 123 4567" />
      </Campo>
      {!compacto && (
        <>
          <Campo etiqueta="Nombre del agente (opcional)">
            <Entrada value={form.agente} onChange={texto("agente")} placeholder="Quien te visita o te atiende" />
          </Campo>
          <fieldset>
            <legend className="mb-1.5 text-[14px] font-semibold text-tinta">Días en que pasa o entrega</legend>
            <div className="flex flex-wrap gap-1.5">
              {DIAS.map((d) => {
                const elegido = form.diasVisita.includes(d.valor);
                return (
                  <button
                    key={d.valor}
                    type="button"
                    aria-pressed={elegido}
                    aria-label={d.nombre}
                    onClick={() => alternarDia(d.valor)}
                    className={`h-10 w-12 rounded-xl border text-[14px] font-semibold transition-colors ${
                      elegido ? "border-activo bg-activo text-sobre-activo" : "border-linea bg-superficie text-grafito hover:text-tinta"
                    }`}
                  >
                    {d.corto}
                  </button>
                );
              })}
            </div>
          </fieldset>
          <Campo etiqueta="RFC (opcional)">
            <Entrada value={form.rfc} onChange={texto("rfc")} placeholder="ABC010101AB1" className="uppercase" />
          </Campo>
          <Campo etiqueta="Dirección (opcional)">
            <Entrada value={form.direccion} onChange={texto("direccion")} />
          </Campo>
        </>
      )}
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Boton type="submit" disabled={enviando || !form.nombre.trim() || (!!proveedor && !hayCambios)}>
          {enviando ? "Guardando…" : proveedor ? "Guardar cambios" : "Agregar proveedor"}
        </Boton>
        {onCancelar && (
          <Boton type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        )}
      </div>
      <div className="md:col-span-2">
        <Aviso>{error}</Aviso>
      </div>
    </form>
  );
}

/**
 * Lista para elegir proveedor, con la opción de agregar uno nuevo ahí mismo.
 * Los que pasan hoy dicen "(pasa hoy)".
 */
export function ElegirProveedor({
  valor,
  onChange,
  proveedores,
  onNuevo,
  etiqueta = "Proveedor",
  opcional = false,
  permitirNuevo = true,
}: {
  valor: string;
  onChange: (id: string) => void;
  proveedores: Proveedor[] | null;
  /** Se llama con el proveedor recién agregado (ya queda elegido). */
  onNuevo: (p: Proveedor) => void | Promise<void>;
  etiqueta?: string;
  opcional?: boolean;
  /** false dentro de otro formulario (no se pueden meter formularios uno dentro de otro). */
  permitirNuevo?: boolean;
}) {
  const [agregando, setAgregando] = useState(false);
  // Si no hay ninguno, se abre de una vez el formulario para agregar el primero.
  useEffect(() => {
    if (proveedores && proveedores.length === 0 && !opcional && permitirNuevo) setAgregando(true);
  }, [proveedores, opcional, permitirNuevo]);

  if (agregando) {
    return (
      <div className="flex flex-col gap-2 rounded-2xl border border-linea bg-superficie p-4">
        <p className="text-[15px] font-semibold text-tinta">Nuevo proveedor</p>
        <p className="text-[13px] text-grafito">Los demás datos (agente, días, RFC) los completas después en Proveedores.</p>
        <FormularioProveedor
          compacto
          onGuardado={async (p) => {
            await onNuevo(p);
            onChange(p.id);
            setAgregando(false);
          }}
          onCancelar={proveedores && proveedores.length > 0 ? () => setAgregando(false) : undefined}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-[14px] font-semibold text-tinta">{etiqueta}</span>
        <Selector value={valor} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0">
          <option value="">{opcional ? "Sin anotar" : proveedores === null ? "Cargando…" : "Elige el proveedor"}</option>
          {(proveedores ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {nombreParaElegir(p)}
            </option>
          ))}
        </Selector>
      </label>
      {permitirNuevo ? (
        <button
          type="button"
          onClick={() => setAgregando(true)}
          className="inline-flex w-fit items-center gap-1 text-[14px] font-semibold text-acento hover:underline"
        >
          <Icono nombre="mas" tamano={15} />
          Agregar otro proveedor
        </button>
      ) : (
        <Link href="/inventario/proveedores" className="w-fit text-[13px] font-semibold text-acento hover:underline">
          Agregar o editar proveedores
        </Link>
      )}
    </div>
  );
}

// ---------- Buscar productos para el pedido ----------

/** Buscador para agregar productos activos a un pedido. */
export function AgregarProducto({ onAgregar, excluir }: { onAgregar: (p: Producto) => void; excluir: string[] }) {
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<Producto[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setResultados([]);
      return;
    }
    const t = setTimeout(() => {
      api<Producto[]>(`/productos?buscar=${encodeURIComponent(q)}`)
        .then((lista) => {
          setResultados(lista.slice(0, 8));
          setError("");
        })
        .catch((e) => setError(textoError(e, "No se pudo buscar")));
    }, 250);
    return () => clearTimeout(t);
  }, [texto]);

  return (
    <div className="relative">
      <label className="vidrio flex items-center gap-2.5 rounded-xl px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-acento">
        <Icono nombre="buscar" tamano={18} className="shrink-0 text-grafito" />
        <input
          type="search"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Agregar otro producto: busca por nombre, sustancia o código"
          aria-label="Agregar producto al pedido"
          className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-texto outline-none placeholder:text-grafito/70"
        />
      </label>
      {error && <p className="mt-1 text-[14px] text-agotado">{error}</p>}
      {resultados.length > 0 && (
        <ul className="absolute inset-x-0 top-full z-20 mt-1 divide-y divide-linea overflow-hidden rounded-xl border border-linea bg-superficie shadow-lg">
          {resultados.map((p) => {
            const ya = excluir.includes(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={ya}
                  onClick={() => {
                    onAgregar(p);
                    setTexto("");
                    setResultados([]);
                  }}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-tinta-suave disabled:cursor-default disabled:opacity-60 disabled:hover:bg-transparent"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-tinta">{descripcion(p)}</span>
                    <span className="block text-[13px] text-grafito">
                      Hay {p.existencia}, mínimo {p.stockMinimo}
                    </span>
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold text-acento">{ya ? "Ya está en el pedido" : "Agregar"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
