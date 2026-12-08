"use client";

import Link from "next/link";
import { useState } from "react";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { escalonado } from "@/components/movimiento";
import { BarraFiltros, Cifra, EncabezadoSupervision, textoRango, useDatosSupervision, useFiltros } from "@/components/supervision";
import { Aviso, Panel } from "@/components/ui";
import { aCentavos, pesos } from "@/lib/dinero";
import { descripcion } from "@/lib/productos";

interface Cuentas {
  vendido: string;
  vendidoConCosto: string;
  costo: string;
  ganancia: string;
  /** De cada $100 vendidos (de lo que tiene costo), cuánto queda. */
  margen: number | null;
  piezas: number;
  piezasSinCosto: number;
}

interface ProductoGanancia extends Cuentas {
  productoId: string;
  nombre: string;
  concentracion: string | null;
  presentacion: string | null;
}

interface Respuesta {
  desde: string;
  hasta: string;
  agrupado: "hora" | "dia" | "mes";
  totales: Cuentas & { ventas: number };
  serie: { clave: string; vendido: string; ganancia: string }[];
  productos: ProductoGanancia[];
  cajeros: (Cuentas & { id: string; nombre: string; ventas: number })[];
  conPerdida: { id: string; nombre: string; concentracion: string | null; presentacion: string | null; precio: string; costo: string }[];
  inventario: { valorCosto: string; valorVenta: string; valorVentaConCosto: string; piezas: number; sinCosto: number };
}

export default function GananciasPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Ganancias />
    </SoloPara>
  );
}

function Ganancias() {
  const { filtros, cambiar, consulta } = useFiltros();
  const { datos, error } = useDatosSupervision<Respuesta>("/supervision/ganancias", consulta);

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision/ganancias"
        titulo="Ganancias"
        descripcion="Cuánto vendiste, cuánto te costó lo que vendiste y cuánto te quedó. Solo cuentan las ventas cobradas; las canceladas no."
        filtros={filtros}
      />
      {filtros && <BarraFiltros filtros={filtros} cambiar={cambiar} />}
      <Aviso>{error}</Aviso>
      {datos && <Contenido datos={datos} />}
    </>
  );
}

function Contenido({ datos }: { datos: Respuesta }) {
  const t = datos.totales;
  const perdida = aCentavos(t.ganancia) < 0;
  return (
    <div className="flex flex-col gap-6">
      <p className="text-[16px] font-semibold text-tinta first-letter:uppercase">{textoRango(datos.desde, datos.hasta)}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        <Cifra
          titulo="Ganancia"
          dinero={t.ganancia}
          tono={perdida ? "peligro" : "neutro"}
          detalle={
            t.margen === null
              ? "Todavía no hay ventas con costo"
              : perdida
                ? "Vendiste por debajo de lo que te costó"
                : `Te quedan ${pesos(t.margen)} de cada $100 que vendes`
          }
        />
        <Cifra
          titulo="Vendido"
          dinero={t.vendido}
          detalle={`${t.ventas} ${t.ventas === 1 ? "venta" : "ventas"}, ${t.piezas} ${t.piezas === 1 ? "pieza" : "piezas"}`}
        />
        <Cifra titulo="Lo que te costó lo vendido" dinero={t.costo} detalle="Lo que pagaste por esas piezas" />
      </div>

      {t.piezasSinCosto > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-minimo/40 bg-minimo/10 px-5 py-3.5">
          <p className="max-w-[70ch] text-[15px] text-alerta">
            Se vendieron <strong>{t.piezasSinCosto}</strong> {t.piezasSinCosto === 1 ? "pieza" : "piezas"} de productos sin
            costo ({pesos(aCentavos(t.vendido) / 100 - aCentavos(t.vendidoConCosto) / 100)}). Eso no cuenta en la ganancia.
            Al ponerles costo, sus ventas pasadas también lo toman.
          </p>
          <Link
            href="/inventario?filtro=sincosto"
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-acento px-4 text-[15px] font-semibold text-sobre-color hover:bg-acento-2"
          >
            Ponerles costo
            <Icono nombre="flecha" tamano={16} />
          </Link>
        </div>
      )}

      <GraficaGanancia datos={datos} />

      {/* minmax(0,…): sin esto, en el celular la tabla ancha estira la página hacia un lado. */}
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <TablaProductos productos={datos.productos} />
        <TablaCajeros cajeros={datos.cajeros} />
      </div>

      {/* Va a lo ancho: con una lista larga a un lado quedaba un hueco grande. */}
      {datos.conPerdida.length > 0 && <ConPerdida lista={datos.conPerdida} />}

      <Inventario inv={datos.inventario} />
    </div>
  );
}

// ---------- Gráfica ----------

const diaSemana = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const diaCorto = new Intl.DateTimeFormat("es-MX", { day: "numeric", timeZone: "UTC" });
const mesCorto = new Intl.DateTimeFormat("es-MX", { month: "short", timeZone: "UTC" });
const mesLargo = new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric", timeZone: "UTC" });

function etiquetaHora(h: number) {
  const ampm = h < 12 ? "a.m." : "p.m.";
  return `${h % 12 === 0 ? 12 : h % 12} ${ampm}`;
}

/** Nombre completo (para el recuadro al pasar el mouse) y corto (para abajo de la barra). */
function nombres(clave: string, agrupado: Respuesta["agrupado"]) {
  if (agrupado === "hora") {
    const h = Number(clave);
    return { largo: `De ${etiquetaHora(h)} a ${etiquetaHora((h + 1) % 24)}`, corto: etiquetaHora(h) };
  }
  if (agrupado === "dia") {
    const fecha = new Date(`${clave}T12:00:00Z`);
    return { largo: diaSemana.format(fecha), corto: diaCorto.format(fecha) };
  }
  const fecha = new Date(`${clave}-15T12:00:00Z`);
  return { largo: mesLargo.format(fecha), corto: mesCorto.format(fecha).replace(".", "") };
}

/** Un tope "redondo" para el eje: 1, 2 o 5 por una potencia de 10. */
function tope(valor: number) {
  if (valor <= 0) return 0;
  const base = 10 ** Math.floor(Math.log10(valor));
  return ([1, 2, 5, 10].find((m) => m * base >= valor) ?? 10) * base;
}

function GraficaGanancia({ datos }: { datos: Respuesta }) {
  const [encima, setEncima] = useState<number | null>(null);
  const puntos = datos.serie.map((s) => ({ ...s, centavos: aCentavos(s.ganancia), ...nombres(s.clave, datos.agrupado) }));
  const max = tope(Math.max(0, ...puntos.map((p) => p.centavos)));
  const min = -tope(-Math.min(0, ...puntos.map((p) => p.centavos)));
  const alto = max - min || 1;
  // Dónde queda el cero, en % desde arriba.
  const cero = (max / alto) * 100;
  const conVentas = puntos.filter((p) => aCentavos(p.vendido) > 0);
  const mejor = conVentas.reduce<(typeof puntos)[number] | null>((a, b) => (!a || b.centavos > a.centavos ? b : a), null);
  const titulo = { hora: "Ganancia por hora", dia: "Ganancia por día", mes: "Ganancia por mes" }[datos.agrupado];
  const cada = Math.ceil(puntos.length / 8); // cuántas etiquetas se saltan abajo para que no se encimen
  const lineas = [max, ...(min < 0 ? [0, min] : [max / 2, 0])];

  return (
    <Panel className="flex flex-col gap-4 p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-[18px] font-bold text-tinta">{titulo}</h2>
        {mejor && mejor.centavos > 0 && (
          <p className="text-[14px] text-grafito">
            {datos.agrupado === "hora" ? "La mejor hora" : datos.agrupado === "dia" ? "El mejor día" : "El mejor mes"}:{" "}
            <span className="font-semibold text-tinta">
              {datos.agrupado === "hora" ? mejor.corto : mejor.largo}, {pesos(mejor.centavos / 100)}
            </span>
          </p>
        )}
      </div>

      {conVentas.length === 0 ? (
        <p className="py-8 text-center text-[15px] text-grafito">No hubo ventas cobradas en esos días.</p>
      ) : (
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
          {/* Eje: solo unas cuantas líneas tenues. */}
          <div className="relative h-56 w-16 text-right text-[12px] text-grafito" aria-hidden="true">
            {lineas.map((v) => (
              <span key={v} className="absolute right-0 -translate-y-1/2" style={{ top: `${((max - v) / alto) * 100}%` }}>
                {pesos(v / 100).replace(".00", "")}
              </span>
            ))}
          </div>
          <div
            className="relative h-56"
            role="img"
            aria-label={`${titulo}. ${mejor && mejor.centavos > 0 ? `Lo más alto: ${mejor.largo}, ${pesos(mejor.centavos / 100)}.` : ""} El detalle está en la tabla de abajo.`}
            onMouseLeave={() => setEncima(null)}
          >
            {lineas.map((v) => (
              <span
                key={v}
                aria-hidden="true"
                className={`absolute inset-x-0 border-t ${v === 0 ? "border-borde" : "border-dashed border-linea"}`}
                style={{ top: `${((max - v) / alto) * 100}%` }}
              />
            ))}
            <div className="absolute inset-0 flex gap-[2px]">
              {puntos.map((p, i) => {
                const negativa = p.centavos < 0;
                const tamano = (Math.abs(p.centavos) / alto) * 100;
                return (
                  // Toda la columna recibe el mouse, no solo la barra (más fácil de atinarle).
                  <div key={p.clave} className="relative flex-1" onMouseEnter={() => setEncima(i)}>
                    {p.centavos !== 0 && (
                      // Crecen al aparecer y, si cambias los días, pasan suave a su nueva altura.
                      <span
                        className={`crece-alto absolute inset-x-[12%] transition-[height,top,bottom,opacity] duration-500 ease-out ${
                          negativa ? "origin-top rounded-b-[4px] bg-agotado" : "origin-bottom rounded-t-[4px] bg-acento"
                        } ${encima === i ? "opacity-100" : encima === null ? "opacity-90" : "opacity-55"}`}
                        style={{
                          ...(negativa ? { top: `${cero}%`, height: `${tamano}%` } : { bottom: `${100 - cero}%`, height: `${tamano}%` }),
                          ...escalonado(i, puntos.length),
                        }}
                      />
                    )}
                    {encima === i && <Recuadro punto={p} izquierda={i < puntos.length / 2} />}
                  </div>
                );
              })}
            </div>
          </div>
          <span />
          <div className="mt-2 flex gap-[2px] text-[12px] text-grafito" aria-hidden="true">
            {puntos.map((p, i) => (
              <span key={p.clave} className="flex-1 text-center whitespace-nowrap">
                {i % cada === 0 ? p.corto : ""}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* La misma información en tabla, para lectores de pantalla. */}
      <table className="sr-only">
        <caption>{titulo}</caption>
        <thead>
          <tr>
            <th>Periodo</th>
            <th>Vendido</th>
            <th>Ganancia</th>
          </tr>
        </thead>
        <tbody>
          {puntos.map((p) => (
            <tr key={p.clave}>
              <td>{p.largo}</td>
              <td>{pesos(p.vendido)}</td>
              <td>{pesos(p.ganancia)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function Recuadro({
  punto: p,
  izquierda,
}: {
  punto: { largo: string; vendido: string; ganancia: string; centavos: number };
  izquierda: boolean;
}) {
  return (
    <div
      className={`pointer-events-none absolute top-0 z-10 w-52 rounded-xl border border-linea bg-superficie px-3 py-2.5 text-[13px] shadow-lg ${
        izquierda ? "left-full ml-1" : "right-full mr-1"
      }`}
    >
      <p className="font-semibold text-tinta first-letter:uppercase">{p.largo}</p>
      <p className="mt-1 flex justify-between gap-3 text-texto">
        <span>Ganancia</span>
        <span className={`font-bold ${p.centavos < 0 ? "text-agotado" : "text-tinta"}`}>{pesos(p.ganancia)}</span>
      </p>
      <p className="flex justify-between gap-3 text-grafito">
        <span>Vendido</span>
        <span>{pesos(p.vendido)}</span>
      </p>
    </div>
  );
}

// ---------- Tablas ----------

/** "50%" o un guion si no se puede saber. */
const textoMargen = (m: number | null) => (m === null ? "—" : `${m}%`);

function TablaProductos({ productos }: { productos: ProductoGanancia[] }) {
  const [todos, setTodos] = useState(false);
  const lista = todos ? productos : productos.slice(0, 10);
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <div>
        <h2 className="text-[18px] font-bold text-tinta">Lo que más ganancia te deja</h2>
        <p className="text-[14px] text-grafito">Margen: qué parte del precio te queda después de pagar el producto.</p>
      </div>
      {productos.length === 0 ? (
        <p className="text-[15px] text-grafito">No se vendió nada en esos días.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[14px]">
            <thead className="text-grafito">
              <tr className="border-b border-linea">
                <th className="py-2 pr-3 font-semibold">Producto</th>
                {/* En el celular, piezas y vendido van abajo del nombre para que se vea la ganancia sin moverse de lado. */}
                <th className="hidden py-2 pr-3 text-right font-semibold sm:table-cell">Piezas</th>
                <th className="hidden py-2 pr-3 text-right font-semibold sm:table-cell">Vendido</th>
                <th className="py-2 pr-3 text-right font-semibold">Ganancia</th>
                <th className="py-2 text-right font-semibold">Margen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {lista.map((p) => {
                const sinCosto = p.piezasSinCosto === p.piezas;
                const perdida = aCentavos(p.ganancia) < 0;
                return (
                  <tr key={p.productoId}>
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-tinta">{descripcion(p)}</span>
                      {p.piezasSinCosto > 0 && (
                        <span className="ml-2 inline-flex rounded-full bg-minimo/14 px-2 py-0.5 text-[12px] font-semibold text-alerta">
                          {sinCosto ? "Sin costo" : `${p.piezasSinCosto} sin costo`}
                        </span>
                      )}
                      <span className="block text-[13px] text-grafito sm:hidden">
                        {p.piezas} {p.piezas === 1 ? "pieza" : "piezas"}, {pesos(p.vendido)} vendido
                      </span>
                    </td>
                    <td className="hidden py-2 pr-3 text-right sm:table-cell">{p.piezas}</td>
                    <td className="hidden py-2 pr-3 text-right sm:table-cell">{pesos(p.vendido)}</td>
                    <td className={`py-2 pr-3 text-right font-semibold ${perdida ? "text-agotado" : "text-tinta"}`}>
                      {sinCosto ? "—" : pesos(p.ganancia)}
                    </td>
                    <td className={`py-2 text-right ${perdida ? "text-agotado" : ""}`}>{textoMargen(p.margen)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {productos.length > 10 && (
        <button
          type="button"
          onClick={() => setTodos((v) => !v)}
          className="self-start text-[14px] font-semibold text-acento hover:underline"
        >
          {todos ? "Ver solo los primeros 10" : `Ver los ${productos.length} productos`}
        </button>
      )}
    </Panel>
  );
}

function TablaCajeros({ cajeros }: { cajeros: Respuesta["cajeros"] }) {
  return (
    <Panel className="flex flex-col gap-3 p-5">
      <h2 className="text-[18px] font-bold text-tinta">Por cajero</h2>
      {cajeros.length === 0 ? (
        <p className="text-[15px] text-grafito">Nadie cobró en esos días.</p>
      ) : (
        <table className="w-full text-left text-[14px]">
          <thead className="text-grafito">
            <tr className="border-b border-linea">
              <th className="py-2 pr-3 font-semibold">Cajero</th>
              <th className="py-2 pr-3 text-right font-semibold">Vendido</th>
              <th className="py-2 text-right font-semibold">Ganancia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {cajeros.map((c) => (
              <tr key={c.id}>
                <td className="py-2 pr-3">
                  <span className="font-semibold text-tinta">{c.nombre}</span>
                  <span className="block text-[13px] text-grafito">
                    {c.ventas} {c.ventas === 1 ? "venta" : "ventas"}
                  </span>
                </td>
                <td className="py-2 pr-3 text-right">{pesos(c.vendido)}</td>
                <td className={`py-2 text-right font-semibold ${aCentavos(c.ganancia) < 0 ? "text-agotado" : "text-tinta"}`}>
                  {pesos(c.ganancia)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}

function ConPerdida({ lista }: { lista: Respuesta["conPerdida"] }) {
  return (
    <Panel className="flex flex-col gap-3 border-agotado/30 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-[18px] font-bold text-agotado">
          <Icono nombre="alerta" tamano={18} />
          Se venden con pérdida
        </h2>
        <p className="text-[14px] text-grafito">Hoy te cuestan más de lo que los vendes. Revisa su precio en Inventario.</p>
      </div>
      <ul className="grid gap-x-8 text-[14px] lg:grid-cols-2">
        {lista.map((p) => (
          <li key={p.id} className="flex flex-col gap-0.5 border-t border-linea py-2">
            <span className="font-semibold text-tinta">{descripcion(p)}</span>
            <span className="text-grafito">
              Cuesta {pesos(p.costo)}, se vende en {pesos(p.precio)}:{" "}
              <span className="font-semibold text-agotado">pierdes {pesos(Number(p.costo) - Number(p.precio))}</span>
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Inventario({ inv }: { inv: Respuesta["inventario"] }) {
  const ganancia = aCentavos(inv.valorVentaConCosto) - aCentavos(inv.valorCosto);
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="text-[18px] font-bold text-tinta">Tu inventario hoy</h2>
        <p className="text-[14px] text-grafito">
          Lo que hay ahorita en la farmacia ({inv.piezas} {inv.piezas === 1 ? "pieza" : "piezas"}); no depende de los días elegidos.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Cifra
          titulo="Lo que pagaste por él"
          dinero={inv.valorCosto}
          detalle={
            inv.sinCosto > 0
              ? `Sin contar ${inv.sinCosto} ${inv.sinCosto === 1 ? "producto" : "productos"} sin costo`
              : "Lo que te costó lo que hay"
          }
        />
        <Cifra titulo="Si lo vendes todo" dinero={inv.valorVenta} detalle="A tus precios de hoy" />
        <Cifra
          titulo="Te quedaría de ganancia"
          dinero={ganancia / 100}
          detalle={inv.sinCosto > 0 ? "Solo de los productos con costo" : "Vendiéndolo todo a tus precios de hoy"}
        />
      </div>
    </section>
  );
}
