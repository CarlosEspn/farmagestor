"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Entrada, Panel } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { imprimirTicket, vendibles, type ArticuloCaja, type Ticket, type Turno } from "@/lib/caja";
import { folioDeCodigo, type RecetaCaja } from "@/lib/consultorio";
import { aCentavos, FORMAS_PAGO, fechaHora, hora, pesos, type FormaPago } from "@/lib/dinero";
import { descripcion, ubicacion } from "@/lib/productos";
import { fechaLarga, hoy } from "@/lib/suscripcion";
import { textoError } from "@/lib/use-mensaje";

export default function CajaPage() {
  return (
    <SoloPara roles={["GERENTE", "CAJERO"]}>
      <Caja />
    </SoloPara>
  );
}

function Caja() {
  // undefined = cargando, null = sin turno abierto
  const [turno, setTurno] = useState<Turno | null | undefined>(undefined);
  const [error, setError] = useState("");

  const cargarTurno = useCallback(async () => {
    try {
      setTurno(await api<Turno | null>("/caja/turno"));
      setError("");
    } catch (e) {
      setError(textoError(e, "No se pudo revisar tu turno"));
    }
  }, []);

  useEffect(() => {
    void cargarTurno();
  }, [cargarTurno]);

  if (error) return <Aviso>{error}</Aviso>;
  if (turno === undefined) return <p className="text-grafito">Cargando…</p>;
  if (turno === null) return <AbrirTurno onAbierto={setTurno} />;
  return <PuntoDeVenta turno={turno} onSinTurno={cargarTurno} />;
}

function AbrirTurno({ onAbierto }: { onAbierto: (t: Turno) => void }) {
  const [fondo, setFondo] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function abrir(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      onAbierto(await api<Turno>("/caja/turno", { method: "POST", body: { fondoInicial: Number(fondo) } }));
    } catch (err) {
      setError(textoError(err, "No se pudo abrir el turno"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="mx-auto max-w-md py-6">
      <h1 className="text-[28px] leading-tight font-bold text-tinta">Abre tu turno</h1>
      <p className="mt-2 text-[15px] text-grafito">
        Cuenta el efectivo con el que empieza la caja para dar cambio. Al final del turno se compara con lo que haya.
      </p>
      <Panel className="mt-6 p-6">
        <form onSubmit={abrir} className="flex flex-col gap-4">
          <Campo etiqueta="Efectivo en caja al empezar">
            <Entrada
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              value={fondo}
              onChange={(e) => setFondo(e.target.value)}
              placeholder="0.00"
              autoFocus
              required
            />
          </Campo>
          <Boton type="submit" disabled={enviando || fondo === ""} className="h-12">
            {enviando ? "Abriendo…" : "Abrir turno"}
          </Boton>
          <Aviso>{error}</Aviso>
        </form>
      </Panel>
    </div>
  );
}

interface Renglon {
  producto: ArticuloCaja;
  cantidad: number;
}

/** Montos con los que probablemente paguen (redondeando a billetes de 20 a 1000), arriba del total. */
function billetesSugeridos(totalC: number): number[] {
  const sugeridos = new Set<number>();
  for (const billete of [2000, 5000, 10000, 20000, 50000, 100000]) {
    const monto = Math.ceil(totalC / billete) * billete;
    if (monto > totalC) sugeridos.add(monto);
  }
  // Ejemplo: para $1,530 sugiere $1,540, $1,550, $1,600 y $2,000.
  return [...sugeridos].sort((a, b) => a - b).slice(0, 4);
}

function PuntoDeVenta({ turno, onSinTurno }: { turno: Turno; onSinTurno: () => Promise<void> }) {
  const buscador = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<ArticuloCaja[]>([]);
  const [resaltado, setResaltado] = useState(0);
  const [avisoBusqueda, setAvisoBusqueda] = useState("");

  const [carrito, setCarrito] = useState<Renglon[]>([]);
  // Copia al día del carrito: con el lector llegan varios códigos casi juntos y cada uno debe ver lo que agregó el anterior.
  const carritoRef = useRef<Renglon[]>([]);
  const [formaPago, setFormaPago] = useState<FormaPago>("EFECTIVO");
  const [recibido, setRecibido] = useState("");
  const [receta, setReceta] = useState({ medicoNombre: "", medicoCedula: "", fechaReceta: hoy() });
  // Receta del consultorio que se está surtiendo (se carga escaneando su código o con su folio).
  const [recetaCargada, setRecetaCargada] = useState<RecetaCaja | null>(null);
  const [noAgregados, setNoAgregados] = useState<string[]>([]);
  const [pidiendoFolio, setPidiendoFolio] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cobrada, setCobrada] = useState<Ticket | null>(null);

  const totalC = carrito.reduce((s, r) => s + aCentavos(r.producto.precio) * r.cantidad, 0);
  const piezas = carrito.reduce((s, r) => s + r.cantidad, 0);
  const recibidoC = recibido === "" ? 0 : aCentavos(recibido);
  const antibioticos = carrito.filter((r) => r.producto.esAntibiotico);
  const conReceta = carrito.filter((r) => r.producto.requiereReceta && !r.producto.esAntibiotico);
  const recetaCompleta =
    receta.medicoNombre.trim().length >= 3 && receta.medicoCedula.trim().length >= 4 && receta.fechaReceta !== "";
  const puedeCobrar =
    carrito.length > 0 &&
    !enviando &&
    (formaPago !== "EFECTIVO" || (recibido !== "" && recibidoC >= totalC)) &&
    (antibioticos.length === 0 || recetaCompleta);

  const buscar = useCallback((q: string) => api<ArticuloCaja[]>(`/caja/productos?buscar=${encodeURIComponent(q)}`), []);

  // Resultados mientras escriben (con una pequeña espera).
  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setResultados([]);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      buscar(q)
        .then((r) => {
          if (!vigente) return;
          setResultados(r);
          // Se marca el primero que sí hay, para que Enter no elija uno agotado.
          setResaltado(Math.max(0, r.findIndex((p) => vendibles(p) > 0)));
        })
        .catch(() => {});
    }, 200);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto, buscar]);

  function enfocarBuscador() {
    requestAnimationFrame(() => buscador.current?.focus());
  }

  const cambiarTexto = setTexto;

  function limpiarBuscador() {
    cambiarTexto("");
    setResultados([]);
    enfocarBuscador();
  }

  function cambiarCarrito(cambio: (actual: Renglon[]) => Renglon[]) {
    carritoRef.current = cambio(carritoRef.current);
    setCarrito(carritoRef.current);
  }

  function agregar(p: ArticuloCaja) {
    setError("");
    const ya = carritoRef.current.find((r) => r.producto.id === p.id);
    const hay = vendibles(p);
    if (p.existencia <= 0) {
      setAvisoBusqueda(`${descripcion(p)} está agotado.`);
    } else if (hay <= 0) {
      setAvisoBusqueda(`Todo lo que queda de ${descripcion(p)} está caducado; no se puede vender.`);
    } else if (ya && ya.cantidad >= hay) {
      setAvisoBusqueda(`Solo hay ${hay} de ${descripcion(p)}${p.caducadas > 0 ? " sin caducar" : ""}.`);
    } else {
      setAvisoBusqueda("");
      // Se guarda la existencia más reciente que dio la búsqueda.
      cambiarCarrito((actual) =>
        ya
          ? actual.map((r) => (r.producto.id === p.id ? { producto: p, cantidad: r.cantidad + 1 } : r))
          : [...actual, { producto: p, cantidad: 1 }],
      );
    }
  }

  // Enter agrega: primero el código exacto (lector de barras), si no el que está marcado.
  async function alPresionarTecla(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (resultados.length === 0) return;
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setResaltado((i) => (i + paso + resultados.length) % resultados.length);
      return;
    }
    if (e.key === "Escape") {
      limpiarBuscador();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = texto.trim();
    if (!q) return;
    const idMarcado = resultados[resaltado]?.id;
    // Se limpia de inmediato para que el siguiente escaneo empiece en blanco aunque la búsqueda tarde.
    limpiarBuscador();
    const folio = folioDeCodigo(q);
    if (folio !== null) {
      await cargarReceta(folio);
      return;
    }
    try {
      const lista = await buscar(q);
      if (lista.length === 0) {
        // No se regresa al buscador: si fue con el lector, el siguiente código se pegaría a este.
        setAvisoBusqueda(`No se encontró «${q}».`);
        return;
      }
      const codigo = q.replace(/\s+/g, "");
      const exacto = lista.find((p) => p.codigoBarras === codigo);
      const marcado = lista.find((p) => p.id === idMarcado);
      agregar(exacto ?? marcado ?? lista.find((p) => vendibles(p) > 0) ?? lista[0]);
    } catch (err) {
      setAvisoBusqueda(textoError(err, "No se pudo buscar"));
    }
  }

  /** Pasa al carrito lo que hay de la receta y llena los datos del médico para los antibióticos. */
  async function cargarReceta(folio: number) {
    setAvisoBusqueda("");
    setError("");
    let r: RecetaCaja;
    try {
      r = await api<RecetaCaja>(`/caja/recetas/${folio}`);
    } catch (err) {
      setAvisoBusqueda(textoError(err, "No se pudo cargar la receta"));
      return;
    }
    const faltan: string[] = [];
    for (const item of r.items) {
      const p = item.producto;
      if (!p) {
        faltan.push(`${item.medicamento}: no está en el inventario`);
        continue;
      }
      const hay = vendibles(p);
      if (hay <= 0) {
        faltan.push(`${item.medicamento}: ${p.existencia > 0 ? "lo que queda está caducado" : "agotado"}`);
        continue;
      }
      const cantidad = Math.min(item.cantidad, hay);
      if (cantidad < item.cantidad) faltan.push(`${item.medicamento}: solo había ${hay} de ${item.cantidad}`);
      cambiarCarrito((actual) =>
        actual.some((x) => x.producto.id === p.id)
          ? actual.map((x) => (x.producto.id === p.id ? { producto: p, cantidad: Math.max(x.cantidad, cantidad) } : x))
          : [...actual, { producto: p, cantidad }],
      );
    }
    setRecetaCargada(r);
    setNoAgregados(faltan);
    setReceta({ medicoNombre: r.medicoNombre, medicoCedula: r.medicoCedula ?? "", fechaReceta: r.fecha });
    setPidiendoFolio(false);
    enfocarBuscador();
  }

  function quitarReceta() {
    setRecetaCargada(null);
    setNoAgregados([]);
    setReceta({ medicoNombre: "", medicoCedula: "", fechaReceta: hoy() });
    enfocarBuscador();
  }

  function cambiarCantidad(id: string, cantidad: number) {
    cambiarCarrito((actual) =>
      actual.map((r) =>
        r.producto.id === id ? { ...r, cantidad: Math.max(1, Math.min(vendibles(r.producto), cantidad || 1)) } : r,
      ),
    );
  }

  function quitar(id: string) {
    cambiarCarrito((actual) => actual.filter((r) => r.producto.id !== id));
    enfocarBuscador();
  }

  async function cobrar() {
    // Con la venta ya cobrada en pantalla, F9 no debe volver a cobrar.
    if (!puedeCobrar || cobrada) return;
    setEnviando(true);
    setError("");
    try {
      const venta = await api<Ticket>("/caja/ventas", {
        method: "POST",
        body: {
          items: carrito.map((r) => ({ productoId: r.producto.id, cantidad: r.cantidad })),
          formaPago,
          efectivoRecibido: formaPago === "EFECTIVO" ? recibidoC / 100 : null,
          receta: antibioticos.length > 0 ? receta : null,
          recetaId: recetaCargada?.id ?? null,
        },
      });
      setCobrada(venta);
    } catch (err) {
      if (err instanceof ApiError && err.message.startsWith("Abre tu turno")) await onSinTurno();
      setError(textoError(err, "No se pudo cobrar"));
    } finally {
      setEnviando(false);
    }
  }

  /** `inicial`: lo primero que mandó el lector si escanearon estando en la pantalla de venta cobrada. */
  function nuevaVenta(inicial = "") {
    setCobrada(null);
    cambiarCarrito(() => []);
    cambiarTexto(inicial);
    setRecibido("");
    setFormaPago("EFECTIVO");
    setReceta({ medicoNombre: "", medicoCedula: "", fechaReceta: hoy() });
    setRecetaCargada(null);
    setNoAgregados([]);
    setPidiendoFolio(false);
    setError("");
    setAvisoBusqueda("");
    enfocarBuscador();
  }

  // Atajos de teclado: F2 vuelve al buscador, F9 cobra.
  const cobrarRef = useRef(cobrar);
  cobrarRef.current = cobrar;
  useEffect(() => {
    function atajo(e: globalThis.KeyboardEvent) {
      // Si escanean (o escriben) sin estar en un campo de texto, lo que llega se manda al buscador.
      const el = document.activeElement;
      const enCampo =
        (el instanceof HTMLInputElement && !["checkbox", "radio", "button", "submit"].includes(el.type)) ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement;
      if (!enCampo && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buscador.current?.focus();
        return;
      }
      if (e.key === "F2") {
        e.preventDefault();
        buscador.current?.focus();
      } else if (e.key === "F9") {
        e.preventDefault();
        void cobrarRef.current();
      }
    }
    window.addEventListener("keydown", atajo);
    return () => window.removeEventListener("keydown", atajo);
  }, []);

  // Al volver de la venta cobrada, el cursor queda al final de lo que ya trae el buscador.
  useLayoutEffect(() => {
    const el = buscador.current;
    if (cobrada || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [cobrada]);

  if (cobrada) return <VentaCobrada venta={cobrada} onNueva={nuevaVenta} />;

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] leading-tight font-bold text-tinta">Caja</h1>
          <p className="mt-1 text-[15px] text-grafito">
            Turno abierto a las {hora(turno.abiertoEn)}, con {pesos(turno.fondoInicial)} de fondo.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPidiendoFolio((v) => !v)}
            aria-expanded={pidiendoFolio}
            className="inline-flex h-10 items-center rounded-md border border-linea bg-white px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
          >
            Surtir receta
          </button>
          <EnlaceBoton href="/caja/ventas">Ventas de hoy</EnlaceBoton>
          <EnlaceBoton href="/caja/corte">Corte de caja</EnlaceBoton>
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <label htmlFor="buscador" className="mb-1.5 block text-[14px] font-semibold text-tinta">
              Escanea el código o escribe el nombre
            </label>
            <Entrada
              id="buscador"
              ref={buscador}
              value={texto}
              onChange={(e) => {
                cambiarTexto(e.target.value);
                setAvisoBusqueda("");
              }}
              onKeyDown={alPresionarTecla}
              placeholder="Paracetamol, amoxicilina, 7501…"
              autoFocus
              autoComplete="off"
              className="h-12 w-full text-[17px]"
              role="combobox"
              aria-expanded={resultados.length > 0}
              aria-controls="resultados"
              aria-activedescendant={resultados[resaltado] ? `res-${resultados[resaltado].id}` : undefined}
            />
            <p className="mt-1.5 text-[13px] text-grafito">
              Enter agrega el producto. Si escaneas el código de una receta del consultorio, se cargan sus medicamentos. F2
              regresa aquí, F9 cobra.
            </p>
          </div>

          {pidiendoFolio && <PedirFolio onCargar={cargarReceta} onCancelar={() => setPidiendoFolio(false)} />}

          {recetaCargada && (
            <RecetaEnVenta receta={recetaCargada} noAgregados={noAgregados} onQuitar={quitarReceta} />
          )}

          {avisoBusqueda && <Aviso tipo="alerta">{avisoBusqueda}</Aviso>}

          {resultados.length > 0 && (
            <Panel>
              <ul id="resultados" role="listbox" className="divide-y divide-linea">
                {resultados.slice(0, 8).map((p, i) => {
                  const agotado = vendibles(p) <= 0;
                  const donde = ubicacion(p);
                  return (
                    <li
                      key={p.id}
                      id={`res-${p.id}`}
                      role="option"
                      aria-selected={i === resaltado}
                      aria-disabled={agotado}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        agregar(p);
                        limpiarBuscador();
                      }}
                      onMouseEnter={() => setResaltado(i)}
                      className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 ${
                        i === resaltado ? "bg-tinta-suave" : ""
                      } ${agotado ? "opacity-60" : ""}`}
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-tinta">{descripcion(p)}</span>
                        <span className="block truncate text-[13px] text-grafito">
                          {[p.sustanciaActiva, p.codigoBarras].filter(Boolean).join(", ")}
                        </span>
                        {donde && <span className="block truncate text-[13px] font-semibold text-tinta-2">{donde}</span>}
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block font-semibold">{pesos(p.precio)}</span>
                        <span className={`block text-[13px] ${agotado ? "text-agotado" : "text-grafito"}`}>
                          {p.existencia <= 0
                            ? "Agotado"
                            : agotado
                              ? "Caducado"
                              : `Quedan ${vendibles(p)}`}
                        </span>
                        {p.caducadas > 0 && !agotado && (
                          <span className="block text-[12px] font-semibold text-agotado">{p.caducadas} caducadas</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Panel>
          )}

          <Panel>
            {carrito.length === 0 ? (
              <p className="px-5 py-10 text-center text-[15px] text-grafito">
                La venta está vacía. Busca o escanea un producto para agregarlo.
              </p>
            ) : (
              <ul className="divide-y divide-linea">
                {carrito.map(({ producto: p, cantidad }) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-tinta">{descripcion(p)}</p>
                      <p className="text-[13px] text-grafito">
                        {pesos(p.precio)} c/u
                        {p.esAntibiotico ? ", antibiótico" : p.requiereReceta ? ", con receta" : ""}
                      </p>
                      {ubicacion(p) && <p className="text-[13px] font-semibold text-tinta-2">{ubicacion(p)}</p>}
                      {p.caducadas > 0 && (
                        <p className="text-[13px] font-semibold text-agotado">
                          Ojo: hay {p.caducadas} {p.caducadas === 1 ? "caducada; no la entregues" : "caducadas; no las entregues"}.
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <BotonCantidad etiqueta="Una menos" onClick={() => cambiarCantidad(p.id, cantidad - 1)} disabled={cantidad <= 1}>
                        −
                      </BotonCantidad>
                      <input
                        type="number"
                        min={1}
                        max={vendibles(p)}
                        value={cantidad}
                        onChange={(e) => cambiarCantidad(p.id, Number(e.target.value))}
                        aria-label={`Cantidad de ${p.nombre}`}
                        className="h-9 w-14 rounded-md border border-linea text-center text-[16px] font-semibold"
                      />
                      <BotonCantidad
                        etiqueta="Una más"
                        onClick={() => cambiarCantidad(p.id, cantidad + 1)}
                        disabled={cantidad >= vendibles(p)}
                      >
                        +
                      </BotonCantidad>
                    </div>
                    <p className="w-24 text-right text-[16px] font-bold">{pesos((aCentavos(p.precio) * cantidad) / 100)}</p>
                    <button
                      onClick={() => quitar(p.id)}
                      aria-label={`Quitar ${p.nombre}`}
                      title="Quitar"
                      className="grid size-8 place-items-center rounded-md text-grafito hover:bg-agotado/10 hover:text-agotado"
                    >
                      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
                        <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <Panel className="flex flex-col gap-5 p-5 lg:sticky lg:top-6">
          <div>
            <p className="text-[14px] font-semibold text-grafito">
              Total{piezas > 0 ? ` (${piezas} ${piezas === 1 ? "pieza" : "piezas"})` : ""}
            </p>
            <p className="text-[40px] leading-tight font-bold text-tinta">{pesos(totalC / 100)}</p>
          </div>

          <fieldset>
            <legend className="mb-2 text-[14px] font-semibold text-tinta">Forma de pago</legend>
            <div className="grid grid-cols-3 gap-1.5">
              {FORMAS_PAGO.map((f) => (
                <button
                  key={f.valor}
                  type="button"
                  aria-pressed={formaPago === f.valor}
                  onClick={() => setFormaPago(f.valor)}
                  className={`h-10 rounded-md border text-[14px] font-semibold ${
                    formaPago === f.valor ? "border-tinta bg-tinta text-white" : "border-linea bg-white text-tinta"
                  }`}
                >
                  {f.nombre}
                </button>
              ))}
            </div>
          </fieldset>

          {formaPago === "EFECTIVO" && (
            <div className="flex flex-col gap-2">
              <Campo etiqueta="Con cuánto pagan">
                <Entrada
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={recibido}
                  onChange={(e) => setRecibido(e.target.value)}
                  placeholder="0.00"
                  className="h-11 text-[17px]"
                />
              </Campo>
              {totalC > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[totalC, ...billetesSugeridos(totalC)].map((c, i) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setRecibido((c / 100).toFixed(2))}
                      className="rounded-md border border-linea bg-white px-2.5 py-1 text-[14px] font-semibold text-tinta hover:border-tinta-2"
                    >
                      {i === 0 ? "Exacto" : pesos(c / 100)}
                    </button>
                  ))}
                </div>
              )}
              {recibido !== "" && totalC > 0 && (
                <p className={`text-[18px] font-bold ${recibidoC >= totalC ? "text-existe" : "text-agotado"}`}>
                  {recibidoC >= totalC ? `Cambio: ${pesos((recibidoC - totalC) / 100)}` : `Faltan ${pesos((totalC - recibidoC) / 100)}`}
                </p>
              )}
            </div>
          )}

          {antibioticos.length > 0 && (
            <fieldset className="flex flex-col gap-3 rounded-md border border-minimo/40 bg-minimo/5 p-3">
              <legend className="px-1 text-[14px] font-semibold text-[#6b4409]">Receta del antibiótico</legend>
              <p className="text-[13px] text-[#6b4409]">
                Es obligatorio registrar la receta de {antibioticos.map((r) => r.producto.nombre).join(", ")}.
                {recetaCargada && ` Los datos se tomaron de la receta folio ${recetaCargada.folio}.`}
              </p>
              <Campo etiqueta="Médico que recetó">
                <Entrada value={receta.medicoNombre} onChange={(e) => setReceta((r) => ({ ...r, medicoNombre: e.target.value }))} />
              </Campo>
              <Campo etiqueta="Cédula profesional">
                <Entrada value={receta.medicoCedula} onChange={(e) => setReceta((r) => ({ ...r, medicoCedula: e.target.value }))} />
              </Campo>
              <Campo etiqueta="Fecha de la receta">
                <Entrada
                  type="date"
                  max={hoy()}
                  value={receta.fechaReceta}
                  onChange={(e) => setReceta((r) => ({ ...r, fechaReceta: e.target.value }))}
                />
              </Campo>
            </fieldset>
          )}

          {conReceta.length > 0 && (
            <Aviso tipo="alerta">Pide la receta de {conReceta.map((r) => r.producto.nombre).join(", ")}.</Aviso>
          )}

          <Boton onClick={cobrar} disabled={!puedeCobrar} className="h-13 text-[17px]">
            {enviando ? "Cobrando…" : carrito.length > 0 ? `Cobrar ${pesos(totalC / 100)}` : "Cobrar"}
          </Boton>
          <Aviso>{error}</Aviso>
          {carrito.length > 0 && (
            <button
              type="button"
              onClick={() => nuevaVenta()}
              className="self-center text-[14px] text-grafito underline underline-offset-4 hover:text-agotado"
            >
              Vaciar venta
            </button>
          )}
        </Panel>
      </div>
    </>
  );
}

function PedirFolio({ onCargar, onCancelar }: { onCargar: (folio: number) => Promise<void>; onCancelar: () => void }) {
  const [folio, setFolio] = useState("");
  const [cargando, setCargando] = useState(false);
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (!folio) return;
        setCargando(true);
        await onCargar(Number(folio));
        setCargando(false);
      }}
      className="flex flex-wrap items-end gap-2 rounded-[10px] border border-linea bg-white p-4"
    >
      <Campo etiqueta="Folio de la receta" ayuda="Viene abajo, junto al código de barras.">
        <Entrada
          type="number"
          min="1"
          inputMode="numeric"
          value={folio}
          onChange={(e) => setFolio(e.target.value)}
          autoFocus
          className="w-40"
        />
      </Campo>
      <div className="mb-6 flex gap-2">
        <Boton type="submit" disabled={!folio || cargando}>
          {cargando ? "Cargando…" : "Cargar receta"}
        </Boton>
        <Boton type="button" variante="secundario" onClick={onCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

function RecetaEnVenta({ receta: r, noAgregados, onQuitar }: { receta: RecetaCaja; noAgregados: string[]; onQuitar: () => void }) {
  return (
    <div className="flex flex-col gap-2 rounded-[10px] border border-tinta-2/30 bg-tinta-suave/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-tinta">Surtiendo la receta folio {r.folio}</p>
          <p className="text-[14px] text-grafito">
            {r.paciente}. Recetó {r.medicoNombre} el {fechaLarga(r.fecha)}.
          </p>
        </div>
        <button type="button" onClick={onQuitar} className="text-[14px] text-grafito underline underline-offset-4 hover:text-agotado">
          Quitar receta
        </button>
      </div>
      {r.surtida.length > 0 && (
        <Aviso tipo="alerta">
          Esta receta ya se surtió: {r.surtida.map((v) => `venta ${v.folio} (${fechaHora(v.creadoEn)})`).join(", ")}. Revisa
          con el cliente antes de cobrarla otra vez.
        </Aviso>
      )}
      <ParaSurtir receta={r} />
      {noAgregados.length > 0 && (
        <div className="text-[14px] text-[#6b4409]">
          <p className="font-semibold">No se agregó todo:</p>
          <ul className="list-disc pl-5">
            {noAgregados.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Lo que hay que ir a traer, en orden de estante para juntarlo en una sola vuelta. */
function ParaSurtir({ receta }: { receta: RecetaCaja }) {
  const lista = receta.items
    .filter((i) => i.producto && vendibles(i.producto) > 0)
    .map((i) => ({ nombre: descripcion(i.producto!), donde: ubicacion(i.producto!), u: i.producto! }))
    .sort((a, b) => {
      if (!a.donde !== !b.donde) return a.donde ? -1 : 1;
      return (
        (a.u.estante ?? "").localeCompare(b.u.estante ?? "", "es", { numeric: true }) ||
        (a.u.nivel ?? 0) - (b.u.nivel ?? 0) ||
        (a.u.espacio ?? 0) - (b.u.espacio ?? 0)
      );
    });
  if (lista.length === 0) return null;
  return (
    <div className="rounded-md bg-white px-3 py-2">
      <p className="mb-1 text-[13px] font-semibold text-grafito">Para surtir</p>
      <ul className="divide-y divide-linea text-[14px]">
        {lista.map((x) => (
          <li key={x.u.id} className="flex flex-wrap justify-between gap-x-4 py-1">
            <span className="text-tinta">{x.nombre}</span>
            <span className={x.donde ? "font-semibold text-tinta-2" : "text-grafito"}>{x.donde || "Sin ubicación"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BotonCantidad({
  etiqueta,
  children,
  ...props
}: { etiqueta: string; children: React.ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={etiqueta}
      className="grid size-9 place-items-center rounded-md border border-linea bg-white text-[18px] font-bold text-tinta hover:border-tinta-2 disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  );
}

function EnlaceBoton({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex h-10 items-center rounded-md border border-linea bg-white px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
    >
      {children}
    </Link>
  );
}

function VentaCobrada({ venta, onNueva }: { venta: Ticket; onNueva: (inicial?: string) => void }) {
  // Si escanean el siguiente producto sin dar clic en Nueva venta, la venta nueva empieza con ese código.
  useEffect(() => {
    function alTeclear(e: globalThis.KeyboardEvent) {
      if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      onNueva(e.key);
    }
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [onNueva]);

  return (
    <div className="mx-auto max-w-md py-6 text-center">
      <p className="text-[15px] font-semibold text-existe">Venta cobrada, folio {venta.folio}</p>
      <p className="mt-1 text-[44px] leading-tight font-bold text-tinta">{pesos(venta.total)}</p>
      {venta.cambio !== null && (
        <div className="mt-6 rounded-[10px] border border-existe/30 bg-existe/5 px-6 py-5">
          <p className="text-[15px] font-semibold text-existe">Cambio a entregar</p>
          <p className="text-[40px] leading-tight font-bold text-existe">{pesos(venta.cambio)}</p>
          <p className="text-[14px] text-grafito">Pagó con {pesos(venta.efectivoRecibido!)}</p>
        </div>
      )}
      <div className="mt-8 flex flex-col gap-2">
        <Boton onClick={() => imprimirTicket(venta.id)} className="h-12" autoFocus>
          Imprimir ticket
        </Boton>
        <Boton variante="secundario" onClick={() => onNueva()} className="h-12">
          Nueva venta
        </Boton>
      </div>
    </div>
  );
}
