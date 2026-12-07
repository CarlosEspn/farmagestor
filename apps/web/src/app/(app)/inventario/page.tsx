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
import { PestanasInventario, useContadores, type Filtro } from "@/components/inventario-pestanas";
import { ElegirProveedor } from "@/components/pedidos";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Encabezado, Entrada, Etiqueta, Panel, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import { fechaHora, pesos } from "@/lib/dinero";
import { useAjustes } from "@/lib/configuracion";
import type { Proveedor } from "@/lib/pedidos";
import {
  costoPromedio,
  descripcion,
  estadoCaducidad,
  estadoExistencia,
  gananciaPieza,
  limiteMeses,
  ubicacion,
  type Producto,
} from "@/lib/productos";
import { hoy } from "@/lib/suscripcion";
import { useSesion } from "@/lib/sesion";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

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
  // Si llegan con ?filtro=reabastecer (desde otra pantalla), abre esa pestaña.
  useEffect(() => {
    const f = new URLSearchParams(window.location.search).get("filtro");
    if (f === "reabastecer" || f === "inactivos" || f === "sincosto") setFiltro(f);
  }, []);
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
  const { datos: delServidor, error, recargar } = useLista<Producto>(ruta);

  // Lo que se vuelve a activar desde "Desactivados" se queda a la vista (marcado) hasta cambiar de pestaña
  // o recargar la página, por si fue un error y hay que desactivarlo otra vez.
  const [reactivados, setReactivados] = useState<Producto[]>([]);
  useEffect(() => setReactivados([]), [filtro, buscar]);
  function alCambiarActivo(p: Producto) {
    if (filtro !== "inactivos") return;
    setReactivados((r) => {
      const sin = r.filter((x) => x.id !== p.id);
      if (!p.activo) return sin;
      const antes = delServidor?.find((x) => x.id === p.id) ?? r.find((x) => x.id === p.id);
      return [...sin, { ...(antes ?? p), ...p }];
    });
  }
  const todos =
    delServidor && reactivados.length > 0
      ? [...delServidor.filter((p) => !reactivados.some((r) => r.id === p.id)), ...reactivados].sort((a, b) =>
          a.nombre.localeCompare(b.nombre, "es"),
        )
      : delServidor;

  const [estante, setEstante] = useState("");
  // Estantes que hay en la lista, para filtrar por uno ("todo lo del estante 3").
  const estantes = [...new Set((todos ?? []).map((p) => p.estante).filter((e): e is string => !!e))].sort((a, b) =>
    a.localeCompare(b, "es", { numeric: true }),
  );
  const datos = todos && estante ? todos.filter((p) => (estante === "-" ? !p.estante : p.estante === estante)) : todos;
  const contadores = useContadores(delServidor);

  return (
    <>
      <Encabezado
        titulo="Inventario"
        descripcion="Tus medicamentos, cuántos hay de cada uno y dónde están acomodados."
        accion={
          !creando && (
            <Boton onClick={() => setCreando(true)}>
              <Icono nombre="mas" tamano={18} />
              Nuevo producto
            </Boton>
          )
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

      <div className="mb-4 flex flex-col gap-3">
        <PestanasInventario actual={filtro} contadores={contadores} onFiltro={setFiltro} />
        <div className="flex flex-wrap gap-2">
          <label className="vidrio flex min-w-0 flex-1 basis-72 items-center gap-2.5 rounded-xl px-3.5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-acento">
            <Icono nombre="buscar" tamano={18} className="shrink-0 text-grafito" />
            <input
              type="search"
              placeholder="Buscar por nombre, sustancia o código"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] text-texto outline-none placeholder:text-grafito/70"
              aria-label="Buscar producto"
            />
          </label>
          {estantes.length > 0 && (
            <Selector value={estante} onChange={(e) => setEstante(e.target.value)} aria-label="Filtrar por estante" className="w-52">
              <option value="">Todos los estantes</option>
              {estantes.map((e) => (
                <option key={e} value={e}>
                  {/^\d+$/.test(e) ? `Estante ${e}` : e}
                </option>
              ))}
              <option value="-">Sin ubicación</option>
            </Selector>
          )}
        </div>
      </div>

      <Aviso>{error}</Aviso>

      {filtro === "reabastecer" && datos && datos.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-minimo/40 bg-minimo/10 px-5 py-3.5">
          <p className="text-[15px] font-semibold text-alerta">
            Estos productos llegaron a su mínimo. Arma el pedido con lo que te recomienda la app.
          </p>
          <Link
            href="/inventario/reabastecer"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-acento px-4 text-[15px] font-semibold text-sobre-color hover:bg-acento-2"
          >
            Armar el pedido
            <Icono nombre="flecha" tamano={16} />
          </Link>
        </div>
      )}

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
                : filtro === "sincosto"
                  ? "Todos tus productos ya tienen costo."
                  : "Todavía no hay productos. Agrega el primero con Nuevo producto."}
        </Panel>
      )}

      {datos && datos.length > 0 && (
        <Panel>
          {/* Los títulos se quedan fijos arriba al hacer scroll. */}
          <div className="sticky top-0 z-10 hidden grid-cols-[1fr_120px_100px_170px_92px] gap-4 rounded-t-2xl border-b border-linea bg-superficie px-5 py-2 text-[13px] font-semibold text-grafito md:grid">
            <span>Producto</span>
            <span>Código</span>
            <span className="text-right">Precio</span>
            <span>Existencia</span>
            <span />
          </div>
          <ul className="divide-y divide-linea">
            {datos.map((p) => (
              <FilaProducto
                key={p.id}
                producto={p}
                onCambio={recargar}
                onActivo={alCambiarActivo}
                reactivado={reactivados.some((r) => r.id === p.id)}
              />
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function FilaProducto({
  producto: p,
  onCambio,
  onActivo,
  reactivado,
}: {
  producto: Producto;
  onCambio: () => Promise<void>;
  onActivo: (p: Producto) => void;
  reactivado: boolean;
}) {
  const [abierto, setAbierto] = useState(false);
  const [errorDeshacer, setErrorDeshacer] = useState("");

  async function desactivarOtraVez() {
    setErrorDeshacer("");
    try {
      const cambiado = await api<Producto>(`/productos/${p.id}`, { method: "PATCH", body: { activo: false } });
      // Primero se recarga (ya trae el producto como desactivado) y luego se quita la marca: así el renglón no parpadea.
      await onCambio();
      onActivo(cambiado);
    } catch (err) {
      setErrorDeshacer(textoError(err, "No se pudo desactivar"));
    }
  }
  const estado = estadoExistencia(p.existencia, p.stockMinimo);
  const detalle = [p.sustanciaActiva, p.concentracion, p.presentacion].filter(Boolean).join(", ");
  const donde = ubicacion(p);
  const h = hoy();
  const { ajustes } = useAjustes();
  // Ámbar si caduca dentro de los meses de aviso de la farmacia.
  const caducidad = p.proximaCaducidad ? estadoCaducidad(p.proximaCaducidad, h, limiteMeses(h, ajustes.mesesCaducidad)) : null;

  return (
    <li>
      <div className="grid grid-cols-1 items-center gap-2 px-5 py-3 md:grid-cols-[1fr_120px_100px_170px_92px] md:gap-4">
        <div className="min-w-0">
          <p className="text-[16px] font-semibold text-tinta">{p.nombre}</p>
          {detalle && <p className="text-[14px] text-grafito">{detalle}</p>}
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {donde ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-tinta-suave px-2.5 py-0.5 text-[13px] font-semibold text-tinta">
                <Icono nombre="inventario" tamano={13} className="text-acento" />
                {donde}
              </span>
            ) : (
              <span className="text-[13px] text-grafito">Sin ubicación</span>
            )}
            {(p.esAntibiotico || p.requiereReceta) && (
              <span className="inline-flex items-center rounded-full bg-minimo/14 px-2.5 py-0.5 text-[13px] font-semibold text-alerta">
                {p.esAntibiotico ? "Antibiótico: pide receta" : "Requiere receta"}
              </span>
            )}
          </div>
        </div>
        <span className="text-[14px] text-grafito">{p.codigoBarras ?? "Sin código"}</span>
        <div className="md:text-right">
          <p className="text-[15px]">{pesos(p.precio)}</p>
          {p.costo === null ? (
            <p className="text-[13px] font-semibold text-alerta">Sin costo</p>
          ) : (
            <p className="text-[13px] text-grafito">Cuesta {pesos(p.costo)}</p>
          )}
        </div>
        <div>
          <p className="flex items-baseline gap-2">
            <span className="font-titulo text-[20px] font-bold text-tinta">{p.existencia}</span>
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
      {reactivado && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-existe/25 bg-existe/8 px-5 py-3">
          <p className="text-[14px] font-semibold text-existe">
            Lo volviste a activar: ya sale en la caja y en Todos. Se quita de esta lista cuando cambies de pestaña.
          </p>
          <button
            type="button"
            onClick={desactivarOtraVez}
            className="text-[14px] font-semibold text-tinta underline underline-offset-4 hover:text-agotado"
          >
            ¿Fue un error? Desactivarlo otra vez
          </button>
          {errorDeshacer && <p className="w-full text-[14px] text-agotado">{errorDeshacer}</p>}
        </div>
      )}
      {abierto && <Administrar producto={p} onCambio={onCambio} onActivo={onActivo} />}
    </li>
  );
}

function Administrar({
  producto: p,
  onCambio,
  onActivo,
}: {
  producto: Producto;
  onCambio: () => Promise<void>;
  onActivo: (p: Producto) => void;
}) {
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
            className={`rounded-xl border px-3 py-1.5 text-[14px] font-semibold ${
              seccion === s.valor ? "border-activo bg-activo text-sobre-activo" : "border-linea bg-superficie text-tinta"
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
        <FormularioProducto producto={p} onGuardado={() => onCambio()} onActivo={onActivo} titulo="Editar datos" />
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
  const [costo, setCosto] = useState(p.costo === null ? "" : String(Number(p.costo)));
  const { datos: proveedores } = useLista<Proveedor>("/proveedores");
  const [proveedorId, setProveedorId] = useState("");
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
          costo: costo === "" ? null : Number(costo),
          proveedorId: proveedorId || null,
          motivo,
          ...(noCaduca ? { sinCaducidad: true } : { caducidad, lote }),
          ...cambiosUbicacion(p, donde),
        },
      });
      setCantidad("");
      setCaducidad("");
      setLote("");
      setMotivo("");
      setCosto(r.costo === null ? "" : String(Number(r.costo)));
      const lugar = ubicacion(r);
      setMensaje({
        tipo: "ok",
        texto: `Entrada guardada. Ahora hay ${r.existencia}.${r.costo !== null ? ` Cada pieza te cuesta ${pesos(r.costo)} en promedio.` : ""}${lugar ? ` Acomódalo en: ${lugar}.` : ""}`,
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
        <p className="w-fit rounded-xl border border-tinta-2/30 bg-tinta-suave px-3 py-2 text-[15px] font-semibold text-tinta">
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
      <div className="flex flex-col gap-1.5">
        <Campo etiqueta="Costo por pieza de esta compra" ayuda="Lo que pagaste por cada una, según la factura. Solo lo ve el gerente.">
          <Entrada type="number" min="0" step="0.01" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="0.00" className="w-36" />
        </Campo>
        <CostoDespues producto={p} cantidad={Number(cantidad)} costo={costo} />
      </div>
      <div className="grid max-w-3xl gap-4 md:grid-cols-2">
        <ElegirProveedor
          valor={proveedorId}
          onChange={setProveedorId}
          proveedores={proveedores}
          onNuevo={() => {}}
          etiqueta="Proveedor (opcional)"
          opcional
          permitirNuevo={false}
        />
        <Campo etiqueta="Nota (opcional)">
          <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Número de factura…" />
        </Campo>
      </div>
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
  const { ajustes } = useAjustes();
  const tres = limiteMeses(h, ajustes.mesesCaducidad);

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
          <td colSpan={4} className="bg-superficie px-3 py-3">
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
    <form onSubmit={guardar} className="rounded-xl border border-linea bg-superficie p-4">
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

/** "Ganas $10.00 por pieza (50% del precio)", o el aviso si se vende por debajo del costo. */
function GananciaPorPieza({ costo, precio }: { costo: string; precio: string }) {
  const g = gananciaPieza(costo, precio);
  if (!g) return null;
  if (g.ganancia < 0) {
    return (
      <p className="text-[14px] font-semibold text-agotado">
        Lo vendes por debajo de lo que te cuesta: pierdes {pesos(-g.ganancia)} por pieza.
      </p>
    );
  }
  return (
    <p className="text-[14px] text-grafito">
      Ganas <span className="font-semibold text-existe">{pesos(g.ganancia)}</span> por pieza ({g.margen}% del precio).
    </p>
  );
}

/** Al dar entrada con otro costo: en cuánto queda el costo promedio. */
function CostoDespues({ producto: p, cantidad, costo }: { producto: Producto; cantidad: number; costo: string }) {
  if (costo === "" || !(cantidad >= 1) || p.costo === null || Number(costo) === Number(p.costo)) return null;
  const nuevo = costoPromedio(p.costo, p.existencia, cantidad, Number(costo));
  return (
    <p className="text-[13px] text-grafito">
      Con esta compra, cada pieza te cuesta {pesos(nuevo)} en promedio (antes {pesos(p.costo)}).
    </p>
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
  costoUnitario: string | null;
  motivo: string | null;
  proveedor: string | null;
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
            <th className="py-2 pr-4 text-right font-semibold">Costo c/u</th>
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
              <td className="py-2 pr-4 text-right">{m.costoUnitario !== null ? pesos(m.costoUnitario) : ""}</td>
              <td className="py-2 pr-4">{m.usuario ?? ""}</td>
              <td className="py-2 text-grafito">
                {[m.proveedor && `Proveedor: ${m.proveedor}`, m.motivo !== NOMBRE_MOVIMIENTO[m.tipo] && m.motivo].filter(Boolean).join(". ")}
              </td>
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
  onActivo,
}: {
  producto?: Producto;
  titulo: string;
  onCancelar?: () => void;
  onGuardado: (p: Producto) => Promise<void> | void;
  /** Avisa que se activó o desactivó (para dejarlo a la vista en Desactivados). */
  onActivo?: (p: Producto) => void;
}) {
  const inicial = {
    nombre: producto?.nombre ?? "",
    sustanciaActiva: producto?.sustanciaActiva ?? "",
    concentracion: producto?.concentracion ?? "",
    presentacion: producto?.presentacion ?? "",
    categoria: producto?.categoria ?? "",
    codigoBarras: producto?.codigoBarras ?? "",
    precio: producto ? String(Number(producto.precio)) : "",
    costo: producto?.costo != null ? String(Number(producto.costo)) : "",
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
      // El costo solo se manda si lo cambiaron (con las entradas de mercancía se recalcula solo).
      ...(form.costo !== inicial.costo && form.costo !== "" ? { costo: Number(form.costo) } : {}),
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
      // Al activarlo se marca antes de recargar y al desactivarlo después, para que el renglón no desaparezca un momento.
      if (p.activo) {
        onActivo?.(p);
        await onGuardado(p);
      } else {
        await onGuardado(p);
        onActivo?.(p);
      }
      setMensaje({
        tipo: "ok",
        texto: p.activo ? "Volvió a estar activo: ya sale en la caja." : "Quedó desactivado: ya no sale en la caja.",
      });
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
      <Campo
        etiqueta="Costo por pieza"
        ayuda={producto ? "Se recalcula solo al llegar mercancía; aquí lo puedes corregir." : "Lo que te cuesta cada pieza. Solo lo ve el gerente."}
      >
        <Entrada type="number" min="0" step="0.01" value={form.costo} onChange={texto("costo")} placeholder="0.00" />
      </Campo>
      <div className="flex flex-col gap-1.5">
        <Campo etiqueta="Precio de venta">
          <Entrada type="number" min="0.01" step="0.01" value={form.precio} onChange={texto("precio")} placeholder="0.00" required />
        </Campo>
        <GananciaPorPieza costo={form.costo} precio={form.precio} />
      </div>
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
