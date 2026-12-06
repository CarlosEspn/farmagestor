"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  CamposUbicacion,
  cambiosUbicacion,
  mesCompleto,
  SelectorMes,
  ubicacionACuerpo,
  ubicacionAForm,
  type UbicacionForm,
} from "@/components/inventario-campos";
import { InventarioConsulta } from "@/components/inventario-consulta";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Encabezado, Entrada, Etiqueta, Panel, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import { fechaHora, pesos } from "@/lib/dinero";
import {
  descripcion,
  estadoCaducidad,
  estadoExistencia,
  limiteMeses,
  mesCaducidad,
  ubicacion,
  type Producto,
} from "@/lib/productos";
import { hoy } from "@/lib/suscripcion";
import { useSesion } from "@/lib/sesion";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

type Filtro = "activos" | "reabastecer" | "inactivos";

const FILTROS: { valor: Filtro; nombre: string }[] = [
  { valor: "activos", nombre: "Todos" },
  { valor: "reabastecer", nombre: "Por reabastecer" },
  { valor: "inactivos", nombre: "Desactivados" },
];

export default function InventarioPage() {
  const { perfil } = useSesion();
  return (
    <SoloPara roles={["GERENTE", "DOCTOR"]}>
      {/* El doctor solo consulta: ve otra pantalla sin botones para cambiar nada. */}
      {perfil.rol === "DOCTOR" ? <InventarioConsulta /> : <Inventario />}
    </SoloPara>
  );
}

function Inventario() {
  const [filtro, setFiltro] = useState<Filtro>("activos");
  const [texto, setTexto] = useState("");
  const [buscar, setBuscar] = useState("");
  const [creando, setCreando] = useState(false);
  const [mensaje, setMensaje] = useMensaje(6000);

  // Espera a que dejen de escribir para buscar.
  useEffect(() => {
    const t = setTimeout(() => setBuscar(texto.trim()), 250);
    return () => clearTimeout(t);
  }, [texto]);

  const ruta = `/productos?filtro=${filtro}${buscar ? `&buscar=${encodeURIComponent(buscar)}` : ""}`;
  const { datos: todos, error, recargar } = useLista<Producto>(ruta);
  const [estante, setEstante] = useState("");
  // Estantes que hay en la lista, para filtrar por uno ("todo lo del estante 3").
  const estantes = [...new Set((todos ?? []).map((p) => p.estante).filter((e): e is string => !!e))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true }),
  );
  const datos = todos && estante ? todos.filter((p) => (estante === "-" ? !p.estante : p.estante === estante)) : todos;
  const [resumen, setResumen] = useState<ResumenCaducidades | null>(null);
  useEffect(() => {
    api<ResumenCaducidades>("/productos/caducidades/resumen")
      .then(setResumen)
      .catch(() => {});
  }, [todos]);
  const avisosCaducidad = (resumen?.caducados ?? 0) + (resumen?.porCaducar ?? 0);

  return (
    <>
      <Encabezado
        titulo="Inventario"
        descripcion="Tus medicamentos, cuántos hay de cada uno y lo que hay que volver a pedir."
        accion={
          <div className="flex flex-wrap gap-2">
            <Link
              href="/inventario/caducidades"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-linea bg-white px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
            >
              Por caducar
              {avisosCaducidad > 0 && (
                <span
                  className={`rounded-full px-2 text-[13px] text-white ${resumen!.caducados > 0 ? "bg-agotado" : "bg-minimo"}`}
                >
                  {avisosCaducidad}
                </span>
              )}
            </Link>
            <Link
              href="/inventario/reabastecer"
              className="inline-flex h-10 items-center rounded-md border border-linea bg-white px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
            >
              Por reabastecer
            </Link>
            {!creando && <Boton onClick={() => setCreando(true)}>Nuevo producto</Boton>}
          </div>
        }
      />

      {creando && (
        <Panel className="mb-6 p-6">
          <FormularioProducto
            titulo="Nuevo producto"
            onCancelar={() => setCreando(false)}
            onGuardado={async (p) => {
              setCreando(false);
              setMensaje({ tipo: "ok", texto: `${descripcion(p)} quedó en el inventario.` });
              await recargar();
            }}
          />
        </Panel>
      )}

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-md border border-linea bg-white p-1" role="tablist" aria-label="Filtro">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              role="tab"
              aria-selected={filtro === f.valor}
              onClick={() => setFiltro(f.valor)}
              className={`rounded px-3 py-1.5 text-[14px] font-semibold ${
                filtro === f.valor ? "bg-tinta text-white" : "text-tinta hover:bg-tinta-suave"
              }`}
            >
              {f.nombre}
            </button>
          ))}
        </div>
        <div className="flex w-full max-w-lg flex-wrap gap-2 sm:w-auto">
          {estantes.length > 0 && (
            <Selector value={estante} onChange={(e) => setEstante(e.target.value)} aria-label="Filtrar por estante" className="w-48">
              <option value="">Todos los estantes</option>
              {estantes.map((e) => (
                <option key={e} value={e}>
                  {/^\d+$/.test(e) ? `Estante ${e}` : e}
                </option>
              ))}
              <option value="-">Sin ubicación</option>
            </Selector>
          )}
          <Entrada
            type="search"
            placeholder="Buscar por nombre, sustancia o código"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            className="min-w-0 flex-1 sm:w-72"
            aria-label="Buscar producto"
          />
        </div>
      </div>

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">
          {estante
            ? "No hay productos en ese estante con este filtro."
            : buscar
            ? "No hay productos que coincidan con la búsqueda."
            : filtro === "reabastecer"
              ? "Nada por reabastecer: todo está arriba de su mínimo."
              : filtro === "inactivos"
                ? "No hay productos desactivados."
                : "Todavía no hay productos. Agrega el primero con Nuevo producto."}
        </Panel>
      )}

      {datos && datos.length > 0 && (
        <Panel>
          {/* Los títulos se quedan fijos arriba al hacer scroll. */}
          <div className="sticky top-0 z-10 hidden grid-cols-[1fr_120px_100px_170px_92px] gap-4 rounded-t-[10px] border-b border-linea bg-white px-5 py-2 text-[13px] font-semibold text-grafito md:grid">
            <span>Producto</span>
            <span>Código</span>
            <span className="text-right">Precio</span>
            <span>Existencia</span>
            <span />
          </div>
          <ul className="divide-y divide-linea">
            {datos.map((p) => (
              <FilaProducto key={p.id} producto={p} onCambio={recargar} />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function FilaProducto({ producto: p, onCambio }: { producto: Producto; onCambio: () => Promise<void> }) {
  const [abierto, setAbierto] = useState(false);
  const estado = estadoExistencia(p.existencia, p.stockMinimo);
  const detalle = [p.sustanciaActiva, p.concentracion, p.presentacion].filter(Boolean).join(", ");
  const donde = ubicacion(p);
  const h = hoy();
  const caducidad = p.proximaCaducidad ? estadoCaducidad(p.proximaCaducidad, h, limiteMeses(h, 3)) : null;

  return (
    <li>
      <div className="grid grid-cols-1 items-center gap-2 px-5 py-3 md:grid-cols-[1fr_120px_100px_170px_92px] md:gap-4">
        <div className="min-w-0">
          <p className="text-[16px] font-semibold text-tinta">{p.nombre}</p>
          {detalle && <p className="text-[14px] text-grafito">{detalle}</p>}
          {(p.esAntibiotico || p.requiereReceta) && (
            <p className="mt-0.5 text-[13px] font-semibold text-tinta-2">
              {p.esAntibiotico ? "Antibiótico: pide receta" : "Requiere receta"}
            </p>
          )}
          <p className={`mt-0.5 text-[13px] ${donde ? "text-tinta" : "text-grafito"}`}>{donde || "Sin ubicación"}</p>
        </div>
        <span className="text-[14px] text-grafito">{p.codigoBarras ?? "Sin código"}</span>
        <span className="text-[15px] md:text-right">{pesos(p.precio)}</span>
        <div>
          <p className="flex items-baseline gap-2">
            <span className="text-[18px] font-bold">{p.existencia}</span>
            <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
          </p>
          <p className="text-[13px] text-grafito">Mínimo {p.stockMinimo}</p>
          {(p.caducadas ?? 0) > 0 ? (
            <Etiqueta tono="peligro">
              {p.caducadas} {p.caducadas === 1 ? "caducada" : "caducadas"}
            </Etiqueta>
          ) : (
            caducidad && <Etiqueta tono={caducidad.tono}>{caducidad.texto}</Etiqueta>
          )}
        </div>
        <Boton variante="secundario" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
          {abierto ? "Cerrar" : "Abrir"}
        </Boton>
      </div>
      {abierto && <Administrar producto={p} onCambio={onCambio} />}
    </li>
  );
}

function Administrar({ producto: p, onCambio }: { producto: Producto; onCambio: () => Promise<void> }) {
  const [seccion, setSeccion] = useState<"entrada" | "lotes" | "editar" | "ajuste" | "historial">("entrada");
  const secciones = [
    { valor: "entrada", nombre: "Llegó mercancía" },
    { valor: "lotes", nombre: "Caducidades" },
    { valor: "ajuste", nombre: "Ajustar existencia" },
    { valor: "editar", nombre: "Editar datos" },
    { valor: "historial", nombre: "Historial" },
  ] as const;

  return (
    <div className="border-t border-linea bg-papel/60 px-5 py-5">
      <div className="mb-5 flex flex-wrap gap-2">
        {secciones.map((s) => (
          <button
            key={s.valor}
            onClick={() => setSeccion(s.valor)}
            aria-pressed={seccion === s.valor}
            className={`rounded-md border px-3 py-1.5 text-[14px] font-semibold ${
              seccion === s.valor ? "border-tinta bg-tinta text-white" : "border-linea bg-white text-tinta"
            }`}
          >
            {s.nombre}
          </button>
        ))}
      </div>
      {seccion === "entrada" && <LlegoMercancia producto={p} onCambio={onCambio} />}
      {seccion === "lotes" && <Lotes producto={p} onCambio={onCambio} />}
      {seccion === "ajuste" && <Ajuste producto={p} onCambio={onCambio} />}
      {seccion === "editar" && (
        <FormularioProducto producto={p} onGuardado={() => onCambio()} titulo="Editar datos" />
      )}
      {seccion === "historial" && <Historial producto={p} />}
    </div>
  );
}

function LlegoMercancia({ producto: p, onCambio }: { producto: Producto; onCambio: () => Promise<void> }) {
  const [cantidad, setCantidad] = useState("");
  const [caducidad, setCaducidad] = useState("");
  const [noCaduca, setNoCaduca] = useState(false);
  const [lote, setLote] = useState("");
  const [motivo, setMotivo] = useState("");
  const [donde, setDonde] = useState<UbicacionForm>(ubicacionAForm(p));
  const [mensaje, setMensaje] = useMensaje(8000);
  const [enviando, setEnviando] = useState(false);
  const anio = Number(hoy().slice(0, 4));
  const actual = ubicacion(p);
  const listo = Number(cantidad) >= 1 && (noCaduca || mesCompleto(caducidad));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await api<Producto>(`/productos/${p.id}/entradas`, {
        method: "POST",
        body: {
          cantidad: Number(cantidad),
          motivo,
          ...(noCaduca ? { sinCaducidad: true } : { caducidad, lote }),
          ...cambiosUbicacion(p, donde),
        },
      });
      setCantidad("");
      setCaducidad("");
      setLote("");
      setMotivo("");
      const lugar = ubicacion(r);
      setMensaje({
        tipo: "ok",
        texto: `Entrada guardada. Ahora hay ${r.existencia}.${lugar ? ` Acomódalo en: ${lugar}.` : ""}`,
      });
      await onCambio();
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar la entrada") });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-4">
      {actual && (
        <p className="w-fit rounded-md border border-tinta-2/30 bg-tinta-suave px-3 py-2 text-[15px] font-semibold text-tinta">
          Acomódalo en: {actual}
        </p>
      )}
      <div className="flex flex-wrap items-end gap-4">
        <Campo etiqueta="Piezas que llegaron">
          <Entrada type="number" min="1" step="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="w-36" autoFocus />
        </Campo>
        {!noCaduca && (
          <>
            <SelectorMes valor={caducidad} onChange={setCaducidad} desdeAnio={anio} hastaAnio={anio + 10} />
            <Campo etiqueta="Lote (opcional)">
              <Entrada value={lote} onChange={(e) => setLote(e.target.value)} placeholder="Como viene en la caja" className="w-44" />
            </Campo>
          </>
        )}
        <label className="flex h-10 items-center gap-2 text-[15px]">
          <input type="checkbox" checked={noCaduca} onChange={(e) => setNoCaduca(e.target.checked)} />
          No caduca (algodón, gasas…)
        </label>
      </div>
      <Campo etiqueta="Nota (opcional)">
        <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Proveedor, factura…" className="w-full max-w-md" />
      </Campo>
      <CamposUbicacion
        valor={donde}
        onChange={setDonde}
        titulo={actual ? "¿Lo cambiaste de lugar?" : "¿Dónde lo acomodaste?"}
        productoId={p.id}
      />
      <div className="flex flex-wrap items-center gap-3">
        <Boton type="submit" disabled={enviando || !listo}>
          {enviando ? "Guardando…" : "Sumar al inventario"}
        </Boton>
        {!listo && Number(cantidad) >= 1 && (
          <span className="text-[14px] text-grafito">Elige el mes y el año de caducidad, o marca que no caduca.</span>
        )}
      </div>
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
    </form>
  );
}

interface Lote {
  id: string;
  numero: string | null;
  caduca: string;
  existencia: number;
  recibido: number;
}

interface ResumenCaducidades {
  caducados: number;
  piezasCaducadas: number;
  porCaducar: number;
}

/** Los lotes del producto: anotar caducidad de lo que ya había, corregir y dar de baja. */
function Lotes({ producto: p, onCambio }: { producto: Producto; onCambio: () => Promise<void> }) {
  const [datos, setDatos] = useState<{ existencia: number; sinCaducidad: number; lotes: Lote[] } | null>(null);
  const [error, setError] = useState("");
  const recargar = useCallback(async () => {
    try {
      setDatos(await api(`/productos/${p.id}/lotes`));
      setError("");
    } catch (err) {
      setError(textoError(err, "No se pudieron cargar las caducidades"));
    }
  }, [p.id]);
  useEffect(() => {
    void recargar();
  }, [recargar]);
  const [mensaje, setMensaje] = useMensaje(6000);
  const h = hoy();
  const tres = limiteMeses(h, 3);

  async function despues(texto: string) {
    setMensaje({ tipo: "ok", texto });
    await recargar();
    await onCambio();
  }

  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return <p className="text-grafito">Cargando…</p>;

  return (
    <div className="flex flex-col gap-4">
      <p className="max-w-[70ch] text-[14px] text-grafito">
        La caja vende primero lo que caduca antes y no deja vender lo caducado. Lo que llega nuevo se anota en Llegó
        mercancía; aquí anotas la caducidad de lo que ya tenías y corriges errores.
      </p>
      {datos.lotes.length === 0 ? (
        <p className="text-[15px] text-grafito">Este producto no tiene caducidades anotadas.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-[14px]">
            <thead className="text-grafito">
              <tr className="border-b border-linea">
                <th className="py-2 pr-4 font-semibold">Caduca</th>
                <th className="py-2 pr-4 font-semibold">Lote</th>
                <th className="py-2 pr-4 text-right font-semibold">Quedan</th>
                <th className="py-2 font-semibold" />
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {datos.lotes.map((l) => (
                <FilaLote
                  key={l.id}
                  lote={l}
                  estado={estadoCaducidad(l.caduca, h, tres)}
                  maximo={l.existencia + datos.sinCaducidad}
                  onCambio={despues}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      {datos.sinCaducidad > 0 && (
        <AnotarCaducidad productoId={p.id} libres={datos.sinCaducidad} onGuardado={despues} />
      )}
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
    </div>
  );
}

function FilaLote({
  lote: l,
  estado,
  maximo,
  onCambio,
}: {
  lote: Lote;
  estado: { tono: "peligro" | "alerta" | "neutro"; texto: string };
  maximo: number;
  onCambio: (texto: string) => Promise<void>;
}) {
  const [modo, setModo] = useState<"ver" | "corregir" | "baja">("ver");
  const [numero, setNumero] = useState(l.numero ?? "");
  const [caducidad, setCaducidad] = useState(l.caduca.slice(0, 7));
  const [piezas, setPiezas] = useState(String(l.existencia));
  const [motivo, setMotivo] = useState(estado.tono === "peligro" ? "Caducado" : "");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const anio = Number(hoy().slice(0, 4));

  async function enviar(ruta: string, metodo: string, cuerpo: unknown, texto: string) {
    setEnviando(true);
    setError("");
    try {
      await api(ruta, { method: metodo, body: cuerpo });
      setModo("ver");
      await onCambio(texto);
    } catch (err) {
      setError(textoError(err, "No se pudo guardar"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <tr>
        <td className="py-2 pr-4">
          <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
        </td>
        <td className="py-2 pr-4">{l.numero ?? <span className="text-grafito">Sin lote</span>}</td>
        <td className="py-2 pr-4 text-right font-semibold">{l.existencia}</td>
        <td className="py-2 text-right whitespace-nowrap">
          <button type="button" onClick={() => setModo(modo === "corregir" ? "ver" : "corregir")} className="mr-3 font-semibold text-tinta-2 underline underline-offset-4">
            Corregir
          </button>
          <button type="button" onClick={() => setModo(modo === "baja" ? "ver" : "baja")} className="font-semibold text-agotado underline underline-offset-4">
            Dar de baja
          </button>
        </td>
      </tr>
      {modo !== "ver" && (
        <tr>
          <td colSpan={4} className="bg-white px-3 py-3">
            {modo === "corregir" ? (
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void enviar(
                    `/productos/lotes/${l.id}`,
                    "PATCH",
                    { lote: numero, caducidad, existencia: Number(piezas) },
                    "Lote corregido.",
                  );
                }}
              >
                <SelectorMes valor={caducidad} onChange={setCaducidad} desdeAnio={anio - 3} hastaAnio={anio + 10} />
                <Campo etiqueta="Lote">
                  <Entrada value={numero} onChange={(e) => setNumero(e.target.value)} className="w-36" />
                </Campo>
                <Campo etiqueta={`Piezas (máx. ${maximo})`}>
                  <Entrada type="number" min="0" max={maximo} value={piezas} onChange={(e) => setPiezas(e.target.value)} className="w-28" />
                </Campo>
                <Boton type="submit" disabled={enviando || !mesCompleto(caducidad) || piezas === ""}>
                  Guardar
                </Boton>
              </form>
            ) : (
              <form
                className="flex flex-wrap items-end gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void enviar(
                    `/productos/lotes/${l.id}/baja`,
                    "POST",
                    { cantidad: Number(piezas), motivo },
                    `Se sacaron ${piezas} del inventario.`,
                  );
                }}
              >
                <Campo etiqueta="Piezas a sacar">
                  <Entrada type="number" min="1" max={l.existencia} value={piezas} onChange={(e) => setPiezas(e.target.value)} className="w-28" />
                </Campo>
                <Campo etiqueta="Motivo">
                  <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Caducado, dañado, devuelto…" className="w-60" />
                </Campo>
                <Boton type="submit" variante="peligro" disabled={enviando || !(Number(piezas) >= 1) || motivo.trim().length < 3}>
                  Sacar del inventario
                </Boton>
              </form>
            )}
            <div className="mt-2">
              <Aviso>{error}</Aviso>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function AnotarCaducidad({
  productoId,
  libres,
  onGuardado,
}: {
  productoId: string;
  libres: number;
  onGuardado: (texto: string) => Promise<void>;
}) {
  const [cantidad, setCantidad] = useState(String(libres));
  const [caducidad, setCaducidad] = useState("");
  const [lote, setLote] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const anio = Number(hoy().slice(0, 4));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      await api(`/productos/${productoId}/lotes`, { method: "POST", body: { cantidad: Number(cantidad), caducidad, lote } });
      setCaducidad("");
      setLote("");
      await onGuardado("Caducidad anotada.");
    } catch (err) {
      setError(textoError(err, "No se pudo anotar"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="rounded-md border border-linea bg-white p-4">
      <p className="mb-3 text-[15px]">
        <span className="font-semibold text-tinta">
          {libres} {libres === 1 ? "pieza" : "piezas"} sin caducidad anotada.
        </span>{" "}
        <span className="text-grafito">Si quieres, anótala aquí (no cambia la existencia).</span>
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta="Piezas">
          <Entrada type="number" min="1" max={libres} value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="w-24" />
        </Campo>
        <SelectorMes valor={caducidad} onChange={setCaducidad} desdeAnio={anio - 3} hastaAnio={anio + 10} />
        <Campo etiqueta="Lote (opcional)">
          <Entrada value={lote} onChange={(e) => setLote(e.target.value)} className="w-36" />
        </Campo>
        <Boton type="submit" disabled={enviando || !mesCompleto(caducidad) || !(Number(cantidad) >= 1)}>
          Anotar caducidad
        </Boton>
      </div>
      <div className="mt-2">
        <Aviso>{error}</Aviso>
      </div>
    </form>
  );
}

function Ajuste({ producto: p, onCambio }: { producto: Producto; onCambio: () => Promise<void> }) {
  const [existencia, setExistencia] = useState(String(p.existencia));
  const [motivo, setMotivo] = useState("");
  const [mensaje, setMensaje] = useMensaje();
  const [enviando, setEnviando] = useState(false);
  const diferencia = Number(existencia) - p.existencia;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await api<Producto>(`/productos/${p.id}/ajustes`, {
        method: "POST",
        body: { existencia: Number(existencia), motivo },
      });
      setMotivo("");
      setMensaje({ tipo: "ok", texto: `Existencia ajustada a ${r.existencia}.` });
      await onCambio();
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo ajustar") });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-3">
      <p className="max-w-[62ch] text-[14px] text-grafito">
        Úsalo cuando cuentes los productos y no coincida con el sistema. Para mercancía nueva usa Llegó mercancía.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta="Piezas que hay de verdad">
          <Entrada type="number" min="0" step="1" value={existencia} onChange={(e) => setExistencia(e.target.value)} className="w-40" />
        </Campo>
        <Campo etiqueta="Motivo">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Conteo, caducado, roto…" className="w-72" />
        </Campo>
        <Boton type="submit" disabled={enviando || existencia === "" || diferencia === 0 || motivo.trim().length < 3}>
          {enviando ? "Guardando…" : "Guardar ajuste"}
        </Boton>
      </div>
      {existencia !== "" && diferencia !== 0 && (
        <p className="text-[14px]">
          {diferencia > 0 ? `Se sumarán ${diferencia}` : `Se restarán ${-diferencia}`} piezas.
        </p>
      )}
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
    </form>
  );
}

const NOMBRE_MOVIMIENTO: Record<string, string> = {
  ALTA: "Existencia inicial",
  ENTRADA: "Llegó mercancía",
  AJUSTE: "Ajuste",
  VENTA: "Venta",
  CANCELACION: "Venta cancelada",
  MERMA: "Baja (caducado o dañado)",
};

interface Movimiento {
  id: string;
  tipo: string;
  cantidad: number;
  existenciaDespues: number;
  motivo: string | null;
  usuario: string | null;
  creadoEn: string;
}

function Historial({ producto: p }: { producto: Producto }) {
  const { datos, error } = useLista<Movimiento>(`/productos/${p.id}/movimientos`);
  if (error) return <Aviso>{error}</Aviso>;
  if (!datos) return null;
  if (datos.length === 0) return <p className="text-[15px] text-grafito">Todavía no hay movimientos.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-[14px]">
        <thead className="text-grafito">
          <tr className="border-b border-linea">
            <th className="py-2 pr-4 font-semibold">Fecha</th>
            <th className="py-2 pr-4 font-semibold">Movimiento</th>
            <th className="py-2 pr-4 text-right font-semibold">Piezas</th>
            <th className="py-2 pr-4 text-right font-semibold">Quedaron</th>
            <th className="py-2 pr-4 font-semibold">Quién</th>
            <th className="py-2 font-semibold">Nota</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-linea">
          {datos.map((m) => (
            <tr key={m.id}>
              <td className="py-2 pr-4 whitespace-nowrap">{fechaHora(m.creadoEn)}</td>
              <td className="py-2 pr-4">{NOMBRE_MOVIMIENTO[m.tipo] ?? m.tipo}</td>
              <td className={`py-2 pr-4 text-right font-semibold ${m.cantidad < 0 ? "text-agotado" : "text-existe"}`}>
                {m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}
              </td>
              <td className="py-2 pr-4 text-right">{m.existenciaDespues}</td>
              <td className="py-2 pr-4">{m.usuario ?? ""}</td>
              <td className="py-2 text-grafito">{m.motivo !== NOMBRE_MOVIMIENTO[m.tipo] ? m.motivo : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Alta y edición de producto. Al editar no se cambia la existencia (para eso están entradas y ajustes). */
function FormularioProducto({
  producto,
  titulo,
  onCancelar,
  onGuardado,
}: {
  producto?: Producto;
  titulo: string;
  onCancelar?: () => void;
  onGuardado: (p: Producto) => Promise<void> | void;
}) {
  const inicial = {
    nombre: producto?.nombre ?? "",
    sustanciaActiva: producto?.sustanciaActiva ?? "",
    concentracion: producto?.concentracion ?? "",
    presentacion: producto?.presentacion ?? "",
    categoria: producto?.categoria ?? "",
    codigoBarras: producto?.codigoBarras ?? "",
    precio: producto ? String(Number(producto.precio)) : "",
    existencia: "",
    stockMinimo: String(producto?.stockMinimo ?? 5),
    requiereReceta: producto?.requiereReceta ?? false,
    esAntibiotico: producto?.esAntibiotico ?? false,
    ...ubicacionAForm(producto ?? { estante: null, nivel: null, espacio: null }),
    caducidad: "",
    lote: "",
  };
  const [form, setForm] = useState(inicial);
  const anio = Number(hoy().slice(0, 4));
  const [mensaje, setMensaje] = useMensaje();
  const [enviando, setEnviando] = useState(false);
  const texto = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));
  const hayCambios = JSON.stringify(form) !== JSON.stringify(inicial);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setMensaje(null);
    const cuerpo = {
      nombre: form.nombre,
      sustanciaActiva: form.sustanciaActiva,
      concentracion: form.concentracion,
      presentacion: form.presentacion,
      categoria: form.categoria,
      codigoBarras: form.codigoBarras,
      precio: Number(form.precio),
      stockMinimo: Number(form.stockMinimo),
      requiereReceta: form.requiereReceta || form.esAntibiotico,
      esAntibiotico: form.esAntibiotico,
      ...ubicacionACuerpo(form),
      ...(producto
        ? {}
        : {
            existencia: Number(form.existencia || 0),
            ...(mesCompleto(form.caducidad) && Number(form.existencia) > 0 ? { caducidad: form.caducidad, lote: form.lote } : {}),
          }),
    };
    try {
      const p = await api<Producto>(producto ? `/productos/${producto.id}` : "/productos", {
        method: producto ? "PATCH" : "POST",
        body: cuerpo,
      });
      if (producto) setMensaje({ tipo: "ok", texto: "Cambios guardados" });
      await onGuardado(p);
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar") });
    } finally {
      setEnviando(false);
    }
  }

  async function alternarActivo() {
    if (!producto) return;
    try {
      const p = await api<Producto>(`/productos/${producto.id}`, { method: "PATCH", body: { activo: !producto.activo } });
      await onGuardado(p);
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo cambiar") });
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-4 md:grid-cols-3">
      <p className="text-[17px] font-bold text-tinta md:col-span-3">{titulo}</p>
      <div className="md:col-span-2">
        <Campo etiqueta="Nombre comercial">
          <Entrada value={form.nombre} onChange={texto("nombre")} placeholder="Tempra" required autoFocus={!producto} />
        </Campo>
      </div>
      <Campo etiqueta="Sustancia activa" ayuda="Sirve para sugerir similares en recetas">
        <Entrada value={form.sustanciaActiva} onChange={texto("sustanciaActiva")} placeholder="Paracetamol" />
      </Campo>
      <Campo etiqueta="Concentración">
        <Entrada value={form.concentracion} onChange={texto("concentracion")} placeholder="500 mg" />
      </Campo>
      <Campo etiqueta="Presentación">
        <Entrada value={form.presentacion} onChange={texto("presentacion")} placeholder="Tabletas, caja con 20" />
      </Campo>
      <Campo etiqueta="Categoría (opcional)">
        <Entrada value={form.categoria} onChange={texto("categoria")} placeholder="Analgésico" />
      </Campo>
      <Campo etiqueta="Código de barras" ayuda="Puedes escanearlo con el lector">
        <Entrada
          value={form.codigoBarras}
          onChange={texto("codigoBarras")}
          inputMode="numeric"
          // El lector manda Enter al final; aquí no debe guardar el formulario.
          onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
        />
      </Campo>
      <Campo etiqueta="Precio de venta">
        <Entrada type="number" min="0.01" step="0.01" value={form.precio} onChange={texto("precio")} placeholder="0.00" required />
      </Campo>
      {!producto ? (
        <Campo etiqueta="Existencia inicial">
          <Entrada type="number" min="0" step="1" value={form.existencia} onChange={texto("existencia")} placeholder="0" />
        </Campo>
      ) : (
        <span className="hidden md:block" />
      )}
      <Campo etiqueta="Stock mínimo" ayuda="Al llegar a este número sale en Por reabastecer">
        <Entrada type="number" min="0" step="1" value={form.stockMinimo} onChange={texto("stockMinimo")} />
      </Campo>
      {!producto && Number(form.existencia) > 0 && (
        <div className="flex flex-wrap items-end gap-3 md:col-span-3">
          <SelectorMes
            valor={form.caducidad}
            onChange={(v) => setForm((f) => ({ ...f, caducidad: v }))}
            desdeAnio={anio - 3}
            hastaAnio={anio + 10}
            etiqueta="Caducidad de esa existencia (opcional)"
          />
          <Campo etiqueta="Lote (opcional)">
            <Entrada value={form.lote} onChange={texto("lote")} className="w-40" />
          </Campo>
        </div>
      )}
      <div className="md:col-span-3">
        <CamposUbicacion valor={form} onChange={(u) => setForm((f) => ({ ...f, ...u }))} productoId={producto?.id} />
      </div>
      <fieldset className="flex flex-col gap-2 md:col-span-2">
        <legend className="mb-1 text-[14px] font-semibold text-tinta">Control</legend>
        <label className="flex items-center gap-2 text-[15px]">
          <input
            type="checkbox"
            checked={form.esAntibiotico}
            onChange={(e) => setForm((f) => ({ ...f, esAntibiotico: e.target.checked }))}
          />
          Es antibiótico: al venderlo, la caja pide los datos de la receta
        </label>
        <label className="flex items-center gap-2 text-[15px]">
          <input
            type="checkbox"
            checked={form.requiereReceta || form.esAntibiotico}
            disabled={form.esAntibiotico}
            onChange={(e) => setForm((f) => ({ ...f, requiereReceta: e.target.checked }))}
          />
          Requiere receta
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3 md:col-span-3">
        <Boton type="submit" disabled={enviando || (producto && !hayCambios)}>
          {enviando ? "Guardando…" : producto ? "Guardar cambios" : "Agregar producto"}
        </Boton>
        {onCancelar && (
          <Boton type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        )}
        {producto && (
          <Boton type="button" variante={producto.activo ? "peligro" : "secundario"} onClick={alternarActivo}>
            {producto.activo ? "Desactivar producto" : "Volver a activar"}
          </Boton>
        )}
        {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
      </div>
      {producto?.activo && (
        <p className="text-[13px] text-grafito md:col-span-3">
          Desactivar lo quita de la caja y del inventario sin borrar su historial de ventas.
        </p>
      )}
    </form>
  );
}
