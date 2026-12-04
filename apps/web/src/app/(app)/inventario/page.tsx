"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { InventarioConsulta } from "@/components/inventario-consulta";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Encabezado, Entrada, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { fechaHora, pesos } from "@/lib/dinero";
import { descripcion, estadoExistencia, type Producto } from "@/lib/productos";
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
  const { datos, error, recargar } = useLista<Producto>(ruta);

  return (
    <>
      <Encabezado
        titulo="Inventario"
        descripcion="Tus medicamentos, cuántos hay de cada uno y lo que hay que volver a pedir."
        accion={
          <div className="flex flex-wrap gap-2">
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
        <Entrada
          type="search"
          placeholder="Buscar por nombre, sustancia o código"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="w-full max-w-sm"
          aria-label="Buscar producto"
        />
      </div>

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">
          {buscar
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
        </div>
        <span className="text-[14px] text-grafito">{p.codigoBarras ?? "Sin código"}</span>
        <span className="text-[15px] md:text-right">{pesos(p.precio)}</span>
        <div>
          <p className="flex items-baseline gap-2">
            <span className="text-[18px] font-bold">{p.existencia}</span>
            <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
          </p>
          <p className="text-[13px] text-grafito">Mínimo {p.stockMinimo}</p>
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
  const [seccion, setSeccion] = useState<"entrada" | "editar" | "ajuste" | "historial">("entrada");
  const secciones = [
    { valor: "entrada", nombre: "Llegó mercancía" },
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
  const [motivo, setMotivo] = useState("");
  const [mensaje, setMensaje] = useMensaje();
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    try {
      const r = await api<Producto>(`/productos/${p.id}/entradas`, {
        method: "POST",
        body: { cantidad: Number(cantidad), motivo },
      });
      setCantidad("");
      setMotivo("");
      setMensaje({ tipo: "ok", texto: `Entrada guardada. Ahora hay ${r.existencia}.` });
      await onCambio();
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar la entrada") });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-wrap items-end gap-3">
      <Campo etiqueta="Piezas que llegaron">
        <Entrada type="number" min="1" step="1" value={cantidad} onChange={(e) => setCantidad(e.target.value)} className="w-40" autoFocus />
      </Campo>
      <Campo etiqueta="Nota (opcional)">
        <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Proveedor, factura…" className="w-72" />
      </Campo>
      <Boton type="submit" disabled={enviando || !(Number(cantidad) >= 1)}>
        {enviando ? "Guardando…" : "Sumar al inventario"}
      </Boton>
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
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
  };
  const [form, setForm] = useState(inicial);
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
      ...(producto ? {} : { existencia: Number(form.existencia || 0) }),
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
