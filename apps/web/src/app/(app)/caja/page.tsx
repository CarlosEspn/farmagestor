"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Icono, type NombreIcono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Entrada, Panel, Selector } from "@/components/ui";
import { api, ApiError } from "@/lib/api";
import { imprimirTicket, vendibles, type ArticuloCaja, type MedicosCaja, type Ticket, type Turno } from "@/lib/caja";
import { folioDeCodigo, type RecetaCaja } from "@/lib/consultorio";
import { aCentavos, FORMAS_PAGO, fechaHora, hora, pesos, type FormaPago } from "@/lib/dinero";
import { descripcion, ubicacion } from "@/lib/productos";
import { fechaLarga, hoy } from "@/lib/suscripcion";
import { useAjustes, type Ajustes } from "@/lib/configuracion";
import { imprimirTicketAqui, ponerTicketAutomatico, ticketAutomatico, useTicketAutomatico } from "@/lib/ticket-automatico";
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
  const { ajustes, cargada } = useAjustes();
  // Si la farmacia tiene un fondo sugerido, ya viene escrito (se puede cambiar).
  const sugerido = useRef(false);
  useEffect(() => {
    if (cargada && !sugerido.current && ajustes.fondoSugerido !== null) {
      sugerido.current = true;
      setFondo((f) => (f === "" ? String(ajustes.fondoSugerido) : f));
    }
  }, [cargada, ajustes.fondoSugerido]);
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
  const { ajustes } = useAjustes();
  // Solo las formas de pago que acepta la farmacia; si la elegida ya no está, se usa la primera.
  const formasActivas = FORMAS_PAGO.filter((f) => ajustes.formasPago[CLAVE_PAGO[f.valor]]);
  const primeraForma = formasActivas[0]?.valor ?? "EFECTIVO";
  useEffect(() => {
    if (!formasActivas.some((f) => f.valor === formaPago)) setFormaPago(primeraForma);
  }, [formasActivas, formaPago, primeraForma]);
  // Número de autorización del voucher o referencia de la transferencia, según lo que pida la farmacia.
  const [referencia, setReferencia] = useState("");
  const pedirReferencia = pideReferencia(ajustes, formaPago);
  const [recibido, setRecibido] = useState("");
  const [receta, setReceta] = useState(recetaVacia);
  // Doctores de la farmacia y médicos que ya se anotaron, para no escribir sus datos cada vez.
  const [medicos, setMedicos] = useState<MedicosCaja>({ deLaFarmacia: [], otros: [] });
  // Receta del consultorio que se está surtiendo (se carga escaneando su código o con su folio).
  const [recetaCargada, setRecetaCargada] = useState<RecetaCaja | null>(null);
  const [noAgregados, setNoAgregados] = useState<string[]>([]);
  const [pidiendoFolio, setPidiendoFolio] = useState(false);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [cobrada, setCobrada] = useState<Ticket | null>(null);
  // Cómo va el ticket que se imprime solo al cobrar (si está prendido en esta computadora).
  const [estadoTicket, setEstadoTicket] = useState<EstadoTicket>(null);
  const cobradaRef = useRef<Ticket | null>(null);
  cobradaRef.current = cobrada;
  // Cantidad que tenía un renglón al empezar a escribirla, para saber si al final la bajaron.
  const cantidadAlEscribir = useRef<{ id: string; cantidad: number } | null>(null);

  const totalC = carrito.reduce((s, r) => s + aCentavos(r.producto.precio) * r.cantidad, 0);
  const piezas = carrito.reduce((s, r) => s + r.cantidad, 0);
  const recibidoC = recibido === "" ? 0 : aCentavos(recibido);
  const antibioticos = carrito.filter((r) => r.producto.esAntibiotico);
  const conReceta = carrito.filter((r) => r.producto.requiereReceta && !r.producto.esAntibiotico);
  const hayMedicos = medicos.deLaFarmacia.length + medicos.otros.length > 0;
  // Se escriben los datos del médico si no hay a quién elegir o si eligen "Otro médico".
  const escribirMedico = !!recetaCargada || !hayMedicos || receta.medico === "nuevo";
  const doctorElegido = medicos.deLaFarmacia.find((d) => `f:${d.id}` === receta.medico) ?? null;
  const domicilioDeCuenta = doctorElegido?.domicilio ?? null;
  const recetaCompleta =
    receta.medicoNombre.trim().length >= 3 &&
    receta.medicoCedula.trim().length >= 4 &&
    receta.fechaReceta !== "" &&
    // Si la receta se regresa, hace falta el domicilio del médico (el del consultorio lo pone la app).
    (receta.retenida || !!recetaCargada || !!domicilioDeCuenta || receta.medicoDomicilio.trim().length >= 5);
  const puedeCobrar =
    carrito.length > 0 &&
    !enviando &&
    (formaPago !== "EFECTIVO" || (recibido !== "" && recibidoC >= totalC)) &&
    (pedirReferencia !== "OBLIGATORIO" || referencia.trim() !== "") &&
    (antibioticos.length === 0 || recetaCompleta);

  const cargarMedicos = useCallback(() => {
    api<MedicosCaja>("/caja/medicos")
      .then(setMedicos)
      .catch(() => {}); // Sin la lista se pueden escribir los datos a mano.
  }, []);
  useEffect(cargarMedicos, [cargarMedicos]);

  function elegirMedico(valor: string) {
    const elegido =
      medicos.deLaFarmacia.find((d) => `f:${d.id}` === valor) ?? medicos.otros.find((m) => `o:${m.cedula}` === valor);
    setReceta((r) => ({
      ...r,
      medico: valor,
      medicoNombre: elegido?.nombre ?? "",
      medicoCedula: elegido?.cedula ?? "",
      medicoDomicilio: elegido?.domicilio ?? "",
    }));
  }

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
    setReceta({ ...recetaVacia(), medicoNombre: r.medicoNombre, medicoCedula: r.medicoCedula ?? "", fechaReceta: r.fecha });
    setPidiendoFolio(false);
    enfocarBuscador();
  }

  function quitarReceta() {
    setRecetaCargada(null);
    setNoAgregados([]);
    setReceta(recetaVacia());
    enfocarBuscador();
  }

  /**
   * Lo que se quita de una venta sin cobrarla queda en el historial del gerente.
   * Al cerrar la pestaña se usa sendBeacon, que alcanza a enviarse aunque la página ya se esté yendo.
   */
  function avisarQuitados(motivo: "QUITADO" | "VACIADA", renglones: { productoId: string; cantidad: number }[], alSalir = false) {
    const items = renglones.filter((r) => r.cantidad > 0);
    if (items.length === 0) return;
    const body = { motivo, items };
    if (alSalir && navigator.sendBeacon) {
      navigator.sendBeacon("/api/caja/quitados", new Blob([JSON.stringify(body)], { type: "application/json" }));
      return;
    }
    api("/caja/quitados", { method: "POST", body }).catch(() => {});
  }

  // Si salen de la caja (otra pantalla o cerrar la pestaña) con una venta sin cobrar, también queda anotado.
  useEffect(() => {
    const pendientes = () =>
      cobradaRef.current ? [] : carritoRef.current.map((r) => ({ productoId: r.producto.id, cantidad: r.cantidad }));
    const alCerrar = () => {
      avisarQuitados("VACIADA", pendientes(), true);
      carritoRef.current = [];
    };
    window.addEventListener("pagehide", alCerrar);
    return () => {
      window.removeEventListener("pagehide", alCerrar);
      avisarQuitados("VACIADA", pendientes());
    };
    // Solo al entrar y salir de la caja.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function cambiarCantidad(id: string, cantidad: number) {
    cambiarCarrito((actual) =>
      actual.map((r) =>
        r.producto.id === id ? { ...r, cantidad: Math.max(1, Math.min(vendibles(r.producto), cantidad || 1)) } : r,
      ),
    );
  }

  function quitar(id: string) {
    const renglon = carritoRef.current.find((r) => r.producto.id === id);
    if (renglon) avisarQuitados("QUITADO", [{ productoId: id, cantidad: renglon.cantidad }]);
    cambiarCarrito((actual) => actual.filter((r) => r.producto.id !== id));
    enfocarBuscador();
  }

  function unaMenos(id: string) {
    const renglon = carritoRef.current.find((r) => r.producto.id === id);
    if (!renglon || renglon.cantidad <= 1) return;
    avisarQuitados("QUITADO", [{ productoId: id, cantidad: 1 }]);
    cambiarCantidad(id, renglon.cantidad - 1);
  }

  /** Si escribieron una cantidad menor a la que había, se anota la diferencia. */
  function terminarDeEscribir(id: string) {
    const antes = cantidadAlEscribir.current;
    cantidadAlEscribir.current = null;
    const ahora = carritoRef.current.find((r) => r.producto.id === id)?.cantidad;
    if (antes && antes.id === id && ahora !== undefined && ahora < antes.cantidad) {
      avisarQuitados("QUITADO", [{ productoId: id, cantidad: antes.cantidad - ahora }]);
    }
  }

  function vaciarVenta() {
    avisarQuitados(
      "VACIADA",
      carritoRef.current.map((r) => ({ productoId: r.producto.id, cantidad: r.cantidad })),
    );
    nuevaVenta();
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
          referencia: pedirReferencia === "NO" ? null : referencia.trim() || null,
          receta:
            antibioticos.length > 0
              ? {
                  medicoNombre: receta.medicoNombre,
                  medicoCedula: receta.medicoCedula,
                  fechaReceta: receta.fechaReceta,
                  retenida: receta.retenida,
                  medicoDomicilio: receta.retenida ? null : receta.medicoDomicilio.trim() || null,
                  medicoId: doctorElegido?.id ?? null,
                }
              : null,
          recetaId: recetaCargada?.id ?? null,
        },
      });
      setCobrada(venta);
      if (ticketAutomatico()) mandarTicket(venta.id);
      // Un médico nuevo queda en la lista para la próxima venta.
      if (venta.antibioticos && !doctorElegido) cargarMedicos();
    } catch (err) {
      if (err instanceof ApiError && err.message.startsWith("Abre tu turno")) await onSinTurno();
      setError(textoError(err, "No se pudo cobrar"));
    } finally {
      setEnviando(false);
    }
  }

  function mandarTicket(ventaId: string) {
    setEstadoTicket("imprimiendo");
    imprimirTicketAqui(ventaId)
      .then(() => setEstadoTicket((e) => (e === null ? null : "impreso")))
      .catch(() => setEstadoTicket((e) => (e === null ? null : "error")));
  }

  /** `inicial`: lo primero que mandó el lector si escanearon estando en la pantalla de venta cobrada. */
  function nuevaVenta(inicial = "") {
    setCobrada(null);
    setEstadoTicket(null);
    cambiarCarrito(() => []);
    cambiarTexto(inicial);
    setRecibido("");
    setReferencia("");
    setFormaPago(primeraForma);
    setReceta(recetaVacia());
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

  if (cobrada)
    return (
      <VentaCobrada venta={cobrada} onNueva={nuevaVenta} estadoTicket={estadoTicket} onImprimir={() => mandarTicket(cobrada.id)} />
    );

  return (
    <>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[30px] leading-tight font-bold text-tinta">Vender</h1>
          <p className="mt-1.5 text-[15px] text-grafito">
            Turno abierto a las {hora(turno.abiertoEn)}, con {pesos(turno.fondoInicial)} de fondo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setPidiendoFolio((v) => !v)}
          aria-expanded={pidiendoFolio}
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-linea bg-superficie px-4 text-[15px] font-semibold text-tinta hover:border-acento"
        >
          <Icono nombre="receta" tamano={18} />
          Surtir receta
        </button>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_340px]">
        <div className="flex min-w-0 flex-col gap-4">
          <div>
            <label htmlFor="buscador" className="mb-2 block text-[14px] font-semibold text-tinta">
              Escanea el código o escribe el nombre
            </label>
            <div className="vidrio flex items-center gap-3 rounded-2xl px-4 shadow-[0_0_0_1px_var(--color-borde),0_14px_40px_var(--brillo-1)] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-acento">
              <Icono nombre="buscar" tamano={22} className="shrink-0 text-acento" />
              <input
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
              className="h-14 min-w-0 flex-1 bg-transparent text-[18px] text-texto outline-none placeholder:text-grafito/70"
              role="combobox"
              aria-expanded={resultados.length > 0}
              aria-controls="resultados"
              aria-activedescendant={resultados[resaltado] ? `res-${resultados[resaltado].id}` : undefined}
              />
              <kbd className="hidden shrink-0 rounded-lg border border-linea px-2 py-0.5 font-sans text-[12px] font-bold text-grafito sm:block">
                F2
              </kbd>
            </div>
            <p className="mt-2 text-[13px] text-grafito">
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
                        {donde && <Lugar donde={donde} className="mt-1" />}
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
              <div className="flex flex-col items-center gap-3 px-5 py-12 text-center">
                <span className="grid size-14 place-items-center rounded-2xl bg-tinta-suave text-acento">
                  <Icono nombre="vender" tamano={28} />
                </span>
                <p className="max-w-[36ch] text-[15px] text-grafito">
                  La venta está vacía. Busca o escanea un producto para agregarlo.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-linea">
                {carrito.map(({ producto: p, cantidad }) => (
                  <li key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                    <div className="min-w-[14rem] flex-1">
                      <p className="text-[16px] font-semibold text-tinta">{descripcion(p)}</p>
                      <p className="text-[14px] text-grafito">{pesos(p.precio)} c/u</p>
                      {(ubicacion(p) || p.esAntibiotico || p.requiereReceta) && (
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {ubicacion(p) && <Lugar donde={ubicacion(p)} />}
                          {p.esAntibiotico ? (
                            <Pastilla tono="alerta">Antibiótico: pide la receta</Pastilla>
                          ) : (
                            p.requiereReceta && <Pastilla tono="alerta">Con receta</Pastilla>
                          )}
                        </div>
                      )}
                      {p.caducadas > 0 && (
                        <p className="mt-1.5 text-[13px] font-semibold text-agotado">
                          Ojo: hay {p.caducadas} {p.caducadas === 1 ? "caducada; no la entregues" : "caducadas; no las entregues"}.
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <BotonCantidad etiqueta="Una menos" onClick={() => unaMenos(p.id)} disabled={cantidad <= 1}>
                        −
                      </BotonCantidad>
                      <input
                        type="number"
                        min={1}
                        max={vendibles(p)}
                        value={cantidad}
                        onChange={(e) => cambiarCantidad(p.id, Number(e.target.value))}
                        onFocus={() => (cantidadAlEscribir.current = { id: p.id, cantidad })}
                        onBlur={() => terminarDeEscribir(p.id)}
                        aria-label={`Cantidad de ${p.nombre}`}
                        className="h-10 w-14 rounded-xl border border-linea bg-superficie text-center text-[16px] font-semibold text-texto"
                      />
                      <BotonCantidad
                        etiqueta="Una más"
                        onClick={() => cambiarCantidad(p.id, cantidad + 1)}
                        disabled={cantidad >= vendibles(p)}
                      >
                        +
                      </BotonCantidad>
                    </div>
                    <p className="w-24 text-right text-[17px] font-bold text-tinta">{pesos((aCentavos(p.precio) * cantidad) / 100)}</p>
                    <button
                      onClick={() => quitar(p.id)}
                      aria-label={`Quitar ${p.nombre}`}
                      title="Quitar"
                      className="grid size-8 place-items-center rounded-xl text-grafito hover:bg-agotado/10 hover:text-agotado"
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

          {antibioticos.length > 0 && (
            // Va abajo de los productos y no en el panel de cobro, para que el botón Cobrar siempre se vea.
            // min-w-0: sin esto, el nombre más largo de la lista de médicos ensancha el recuadro y se sale.
            <fieldset className="grid min-w-0 gap-3 rounded-2xl border border-minimo/50 bg-superficie p-4 md:grid-cols-2">
              <legend className="px-1 text-[15px] font-semibold text-alerta">Receta del antibiótico</legend>
              <p className="text-[14px] text-alerta md:col-span-2">
                {listaNombres(antibioticos.map((r) => r.producto.nombre))}{" "}
                {antibioticos.length === 1 ? "es antibiótico: anota quién lo recetó" : "son antibióticos: anota quién los recetó"}{" "}
                para el libro de antibióticos.
              </p>
              {recetaCargada && (
                <p className="rounded-lg bg-tinta-suave/60 px-3 py-2 text-[14px] text-texto md:col-span-2">
                  Receta folio {recetaCargada.folio} del consultorio. Recetó{" "}
                  <span className="font-semibold text-tinta">{recetaCargada.medicoNombre}</span>
                  {recetaCargada.medicoCedula && `, cédula ${recetaCargada.medicoCedula}`}, el {fechaLarga(recetaCargada.fecha)}.
                </p>
              )}
              {!recetaCargada && hayMedicos && (
                <Campo
                  etiqueta="Médico que recetó"
                  ayuda={
                    receta.medico.startsWith("o:") || receta.medico === "nuevo"
                      ? "Las recetas de otros médicos y de otras farmacias no llevan folio: solo se anotan los datos del médico."
                      : undefined
                  }
                >
                  <Selector value={receta.medico} onChange={(e) => elegirMedico(e.target.value)} className="w-full min-w-0">
                    <option value="">Elige al médico</option>
                    {medicos.deLaFarmacia.length > 0 && (
                      <optgroup label="Doctores de tu farmacia">
                        {medicos.deLaFarmacia.map((d) => (
                          <option key={d.id} value={`f:${d.id}`}>
                            {d.nombre} (cédula {d.cedula})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {medicos.otros.length > 0 && (
                      <optgroup label="Médicos que ya registraste">
                        {medicos.otros.map((m) => (
                          <option key={m.cedula} value={`o:${m.cedula}`}>
                            {m.nombre} (cédula {m.cedula})
                          </option>
                        ))}
                      </optgroup>
                    )}
                    <option value="nuevo">Otro médico: escribir sus datos</option>
                  </Selector>
                </Campo>
              )}
              {doctorElegido && <FolioEnReceta onCargar={cargarReceta} />}
              {escribirMedico && !(recetaCargada?.medicoCedula) && (
                <>
                  <Campo etiqueta={hayMedicos || recetaCargada ? "Nombre del médico" : "Médico que recetó"}>
                    <Entrada value={receta.medicoNombre} onChange={(e) => setReceta((r) => ({ ...r, medicoNombre: e.target.value }))} />
                  </Campo>
                  <Campo etiqueta="Cédula profesional">
                    <Entrada value={receta.medicoCedula} onChange={(e) => setReceta((r) => ({ ...r, medicoCedula: e.target.value }))} />
                  </Campo>
                </>
              )}
              {!recetaCargada && (
                <Campo etiqueta="Fecha de la receta">
                  <Entrada
                    type="date"
                    max={hoy()}
                    value={receta.fechaReceta}
                    onChange={(e) => setReceta((r) => ({ ...r, fechaReceta: e.target.value }))}
                  />
                </Campo>
              )}
              <div role="radiogroup" aria-label="Qué se hace con la receta" className="grid gap-1.5 sm:grid-cols-2 md:col-span-2">
                <span className="text-[14px] font-semibold text-tinta sm:col-span-2">¿Qué pasa con la receta?</span>
                {(
                  [
                    [true, "Me la quedo", "Se surtió todo lo recetado"],
                    [false, "La sello y la regreso", "Le falta surtir: anota la cantidad y la fecha en la receta"],
                  ] as const
                ).map(([valor, titulo, detalle]) => (
                  <label
                    key={titulo}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2 ${
                      receta.retenida === valor ? "border-acento bg-tinta-suave/60" : "border-linea bg-superficie"
                    }`}
                  >
                    <input
                      type="radio"
                      name="receta-retenida"
                      checked={receta.retenida === valor}
                      onChange={() => setReceta((r) => ({ ...r, retenida: valor }))}
                      className="mt-1 accent-acento"
                    />
                    <span>
                      <span className="block text-[14px] font-semibold text-tinta">{titulo}</span>
                      <span className="block text-[13px] text-grafito">{detalle}</span>
                    </span>
                  </label>
                ))}
              </div>
              {!receta.retenida && domicilioDeCuenta && (
                <p className="text-[13px] text-grafito md:col-span-2">
                  Domicilio del médico: <span className="font-semibold text-tinta">{domicilioDeCuenta}</span>
                </p>
              )}
              {!receta.retenida && !recetaCargada && !domicilioDeCuenta && (
                <div className="md:col-span-2">
                  <Campo etiqueta="Domicilio del médico" ayuda="Viene impreso en la receta. Se pide cuando la receta no se queda.">
                    <Entrada
                      value={receta.medicoDomicilio}
                      onChange={(e) => setReceta((r) => ({ ...r, medicoDomicilio: e.target.value }))}
                    />
                  </Campo>
                </div>
              )}
            </fieldset>
          )}
        </div>

        <Panel className="flex flex-col gap-5 rounded-3xl p-6 lg:sticky lg:top-6">
          <div>
            <p className="text-[15px] font-semibold text-grafito">
              Total{piezas > 0 ? ` (${piezas} ${piezas === 1 ? "pieza" : "piezas"})` : ""}
            </p>
            <p className="font-titulo text-[46px] leading-tight font-bold tracking-[-0.03em] text-tinta">{pesos(totalC / 100)}</p>
          </div>

          <fieldset>
            <legend className="mb-2 text-[14px] font-semibold text-tinta">Forma de pago</legend>
            <div className={`grid gap-2 ${["grid-cols-1", "grid-cols-2", "grid-cols-3"][formasActivas.length - 1] ?? "grid-cols-3"}`}>
              {formasActivas.map((f) => (
                <button
                  key={f.valor}
                  type="button"
                  aria-pressed={formaPago === f.valor}
                  onClick={() => setFormaPago(f.valor)}
                  className={`flex h-[72px] flex-col items-center justify-center gap-1.5 rounded-2xl border text-[13px] font-semibold transition-colors ${
                    formaPago === f.valor
                      ? "border-acento bg-acento text-sobre-color shadow-[0_8px_22px_var(--brillo-1)]"
                      : "border-linea bg-superficie text-tinta hover:border-acento"
                  }`}
                >
                  <Icono nombre={ICONO_PAGO[f.valor]} tamano={22} />
                  {f.nombre}
                </button>
              ))}
            </div>
          </fieldset>

          {pedirReferencia !== "NO" && (
            <Campo
              etiqueta={`${formaPago === "TARJETA" ? "Número de autorización" : "Referencia o clave de rastreo"}${
                pedirReferencia === "OPCIONAL" ? " (opcional)" : ""
              }`}
              ayuda={formaPago === "TARJETA" ? "Viene en el voucher de la terminal." : "Viene en el comprobante de la transferencia."}
            >
              <Entrada
                value={referencia}
                onChange={(e) => setReferencia(e.target.value)}
                maxLength={40}
                autoComplete="off"
                inputMode={formaPago === "TARJETA" ? "numeric" : "text"}
                placeholder={formaPago === "TARJETA" ? "Ej. 123456" : ""}
                className="h-12 text-[18px]"
              />
            </Campo>
          )}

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
                  className="h-12 text-[18px]"
                />
              </Campo>
              {totalC > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {[totalC, ...billetesSugeridos(totalC)].map((c, i) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setRecibido((c / 100).toFixed(2))}
                      className="h-9 rounded-xl border border-linea bg-superficie px-3 text-[14px] font-semibold text-tinta hover:border-acento"
                    >
                      {i === 0 ? "Exacto" : pesos(c / 100)}
                    </button>
                  ))}
                </div>
              )}
              {recibido !== "" && totalC > 0 && (
                <p
                  className={`flex items-baseline justify-between rounded-2xl px-4 py-3 text-[16px] font-semibold ${
                    recibidoC >= totalC ? "bg-existe/10 text-existe" : "bg-agotado/10 text-agotado"
                  }`}
                >
                  {recibidoC >= totalC ? "Cambio" : "Faltan"}
                  <span className="font-titulo text-[26px] font-bold">
                    {pesos(Math.abs(recibidoC - totalC) / 100)}
                  </span>
                </p>
              )}
            </div>
          )}

          {conReceta.length > 0 && (
            <Aviso tipo="alerta">Pide la receta de {conReceta.map((r) => r.producto.nombre).join(", ")}.</Aviso>
          )}

          <Boton onClick={cobrar} disabled={!puedeCobrar} className="h-14 justify-between rounded-2xl px-5 text-[18px] font-bold">
            <span>{enviando ? "Cobrando…" : carrito.length > 0 ? `Cobrar ${pesos(totalC / 100)}` : "Cobrar"}</span>
            <kbd className="rounded-lg bg-white/20 px-2 py-0.5 font-sans text-[12px] font-bold">F9</kbd>
          </Boton>
          <Aviso>{error}</Aviso>
          {carrito.length > 0 && (
            <button
              type="button"
              onClick={vaciarVenta}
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

/** "Amoxil", "Amoxil y Cipro", "Amoxil, Cipro y Bactrim". */
function listaNombres(nombres: string[]) {
  return nombres.length <= 1 ? (nombres[0] ?? "") : `${nombres.slice(0, -1).join(", ")} y ${nombres.at(-1)}`;
}

/** Para un doctor de la farmacia: con el folio se toma la receta que hizo en el consultorio. */
function FolioEnReceta({ onCargar }: { onCargar: (folio: number) => Promise<void> }) {
  const [folio, setFolio] = useState("");
  const [cargando, setCargando] = useState(false);
  async function cargar() {
    if (!folio || cargando) return;
    setCargando(true);
    await onCargar(Number(folio));
    setCargando(false);
  }
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="folio-receta" className="text-[14px] font-semibold text-tinta">
        Folio de la receta
      </label>
      <div className="flex gap-2">
        <Entrada
          id="folio-receta"
          type="number"
          min="1"
          inputMode="numeric"
          value={folio}
          onChange={(e) => setFolio(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              cargar();
            }
          }}
          className="w-full min-w-0"
        />
        <Boton type="button" variante="secundario" onClick={cargar} disabled={!folio || cargando} className="shrink-0">
          {cargando ? "Cargando…" : "Cargar"}
        </Boton>
      </div>
      <span className="text-[13px] text-grafito">
        Viene junto al código de barras de la receta. También puedes escanear ese código en el buscador.
      </span>
    </div>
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
      className="flex flex-wrap items-end gap-2 rounded-2xl border border-linea bg-superficie p-4"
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
    <div className="flex flex-col gap-2 rounded-2xl border border-acento/30 bg-tinta-suave/70 p-4">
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
        <div className="text-[14px] text-alerta">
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
    <div className="rounded-xl bg-superficie px-3 py-2">
      <p className="mb-1 text-[13px] font-semibold text-grafito">Para surtir</p>
      <ul className="divide-y divide-linea text-[14px]">
        {lista.map((x) => (
          <li key={x.u.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-1.5">
            <span className="text-tinta">{x.nombre}</span>
            {x.donde ? <Lugar donde={x.donde} /> : <span className="text-grafito">Sin ubicación</span>}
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
      className="grid size-10 place-items-center rounded-xl border border-linea bg-superficie text-[19px] font-bold text-tinta hover:border-acento disabled:opacity-40"
      {...props}
    >
      {children}
    </button>
  );
}

/** Datos de la receta para el libro de antibióticos. */
/** `medico`: lo que se eligió en la lista ("f:id" doctor de la farmacia, "o:cédula" ya registrado, "nuevo" escribir). */
const recetaVacia = () => ({
  medico: "",
  medicoNombre: "",
  medicoCedula: "",
  fechaReceta: hoy(),
  retenida: true,
  medicoDomicilio: "",
});

/** Cómo se llama cada forma de pago en la configuración. */
const CLAVE_PAGO: Record<FormaPago, keyof Ajustes["formasPago"]> = {
  EFECTIVO: "efectivo",
  TARJETA: "tarjeta",
  TRANSFERENCIA: "transferencia",
};

/** Si con esta forma de pago se pide el número del voucher o la referencia. */
function pideReferencia(a: Ajustes, f: FormaPago) {
  return f === "TARJETA" ? a.autorizacionTarjeta : f === "TRANSFERENCIA" ? a.referenciaTransferencia : "NO";
}

const ICONO_PAGO: Record<FormaPago, NombreIcono> = {
  EFECTIVO: "efectivo",
  TARJETA: "tarjeta",
  TRANSFERENCIA: "transferencia",
};

/** Dónde está acomodado: "Estante 3, nivel 2, espacio 4". */
function Lugar({ donde, className = "" }: { donde: string; className?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full bg-tinta-suave px-2.5 py-0.5 text-[13px] font-semibold text-tinta ${className}`}
    >
      <Icono nombre="inventario" tamano={13} className="text-acento" />
      {donde}
    </span>
  );
}

function Pastilla({ tono, children }: { tono: "alerta"; children: React.ReactNode }) {
  const color = { alerta: "bg-minimo/14 text-alerta" }[tono];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${color}`}>{children}</span>;
}

type EstadoTicket = "imprimiendo" | "impreso" | "error" | null;

function VentaCobrada({
  venta,
  onNueva,
  estadoTicket,
  onImprimir,
}: {
  venta: Ticket;
  onNueva: (inicial?: string) => void;
  estadoTicket: EstadoTicket;
  /** Imprime aquí mismo (sin otra pestaña); se usa cuando el ticket sale solo al cobrar. */
  onImprimir: () => void;
}) {
  const automatico = useTicketAutomatico();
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
    <div className="vidrio mx-auto max-w-md rounded-3xl p-8 text-center">
      <p className="text-[15px] font-semibold text-existe">Venta cobrada, folio {venta.folio}</p>
      <p className="mt-1 font-titulo text-[48px] leading-tight font-bold tracking-[-0.03em] text-tinta">{pesos(venta.total)}</p>
      {venta.cambio !== null && (
        <div className="mt-6 rounded-2xl border border-existe/30 bg-existe/5 px-6 py-5">
          <p className="text-[15px] font-semibold text-existe">Cambio a entregar</p>
          <p className="font-titulo text-[42px] leading-tight font-bold text-existe">{pesos(venta.cambio)}</p>
          <p className="text-[14px] text-grafito">Pagó con {pesos(venta.efectivoRecibido!)}</p>
        </div>
      )}
      {venta.referenciaPago && (
        <p className="mt-3 text-[15px] text-grafito">
          {venta.formaPago === "TARJETA" ? "Autorización" : "Referencia"}: <span className="font-semibold text-tinta">{venta.referenciaPago}</span>
        </p>
      )}
      {venta.antibioticos && (
        <div className="mt-6 rounded-2xl border border-minimo/40 bg-minimo/10 px-5 py-4 text-left">
          <p className="text-[15px] font-bold text-alerta">Receta del antibiótico: registro {venta.antibioticos.numero}</p>
          <p className="mt-1 text-[14px] text-texto">
            {venta.antibioticos.retenida
              ? `Escribe el número ${venta.antibioticos.numero} en la receta y guárdala (se conservan un año).`
              : `Sella la receta, anota la cantidad que se surtió y la fecha, y regrésasela al cliente.`}
          </p>
        </div>
      )}
      {estadoTicket && (
        <p
          role="status"
          className={`mt-6 text-[15px] font-semibold ${estadoTicket === "error" ? "text-agotado" : "text-grafito"}`}
        >
          {
            {
              imprimiendo: "Imprimiendo el ticket…",
              impreso: "El ticket se mandó a la impresora.",
              error: "No se pudo imprimir el ticket. Dale en Imprimir otra vez.",
            }[estadoTicket]
          }
        </p>
      )}
      {automatico ? (
        // El ticket ya salió: Enter empieza la siguiente venta.
        <div className="mt-8 flex flex-col gap-2">
          <Boton onClick={() => onNueva()} className="h-12" autoFocus>
            Nueva venta
          </Boton>
          <Boton variante="secundario" onClick={onImprimir} className="h-12">
            {estadoTicket ? "Imprimir otra vez" : "Imprimir ticket"}
          </Boton>
        </div>
      ) : (
        <div className="mt-8 flex flex-col gap-2">
          <Boton onClick={() => imprimirTicket(venta.id)} className="h-12" autoFocus>
            Imprimir ticket
          </Boton>
          <Boton variante="secundario" onClick={() => onNueva()} className="h-12">
            Nueva venta
          </Boton>
        </div>
      )}
      <label className="mt-6 flex cursor-pointer items-start gap-2.5 text-left">
        <input
          type="checkbox"
          checked={automatico}
          onChange={(e) => ponerTicketAutomatico(e.target.checked)}
          className="mt-1 accent-acento"
        />
        <span>
          <span className="block text-[14px] font-semibold text-tinta">Imprimir el ticket solo en cada venta</span>
          <span className="block text-[13px] text-grafito">Se guarda en esta computadora.</span>
        </span>
      </label>
    </div>
  );
}
