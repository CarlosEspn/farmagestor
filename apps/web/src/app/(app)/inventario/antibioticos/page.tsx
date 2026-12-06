"use client";

import { useState } from "react";
import { SoloPara } from "@/components/permiso";
import { BarraFiltros, Cifra, momento, textoRango, useDatosSupervision, useFiltros } from "@/components/supervision";
import { Aviso, Boton, Panel, Selector } from "@/components/ui";
import {
  descargarLibroExcel,
  detalleMovimiento,
  NOMBRE_MOVIMIENTO,
  nombreAntibiotico,
  type Libro,
  type MovimientoLibro,
} from "@/lib/libro-antibioticos";
import { useSesion } from "@/lib/sesion";
import { textoError } from "@/lib/use-mensaje";

const TIPOS = [
  { valor: "", nombre: "Todos los movimientos" },
  { valor: "ventas", nombre: "Ventas con receta" },
  { valor: "entradas", nombre: "Entradas (compras)" },
  { valor: "bajas", nombre: "Bajas y ajustes" },
];

export default function LibroAntibioticosPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <LibroAntibioticos />
    </SoloPara>
  );
}

function LibroAntibioticos() {
  const { perfil } = useSesion();
  const { filtros, cambiar, consulta } = useFiltros("tipo");
  const [producto, setProducto] = useState("");
  const { datos, error } = useDatosSupervision<Libro>(
    "/productos/antibioticos/libro",
    consulta === null ? null : `${consulta}${producto ? `&producto=${producto}` : ""}`,
  );
  const [errorExcel, setErrorExcel] = useState("");
  const variosDias = !!datos && datos.desde !== datos.hasta;
  const cuando = (iso: string) => momento(iso, true);

  const ventas = datos?.movimientos.filter((m) => m.tipo === "VENTA") ?? [];
  const recetas = new Set(ventas.map((m) => m.numero)).size;
  const vendidas = ventas.reduce((n, m) => n - m.cantidad, 0);
  const entraron = (datos?.movimientos ?? []).filter((m) => m.tipo === "ENTRADA" || m.tipo === "ALTA").reduce((n, m) => n + m.cantidad, 0);
  const periodo = datos ? textoRango(datos.desde, datos.hasta) : "";

  async function excel() {
    if (!datos) return;
    setErrorExcel("");
    try {
      await descargarLibroExcel(perfil.farmacia?.nombre ?? "", periodo, `${datos.desde}_${datos.hasta}`, datos.movimientos, cuando);
    } catch (e) {
      setErrorExcel(textoError(e, "No se pudo hacer el Excel"));
    }
  }

  return (
    <>
      <style>{`@media print { @page { size: landscape; margin: 10mm; } }`}</style>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-[30px] leading-tight font-bold text-tinta">Libro de antibióticos</h1>
          <p className="mt-1.5 max-w-[70ch] text-[15px] text-grafito">
            Lo que entra y sale de cada antibiótico, con los datos de la receta. Se llena solo con cada venta, entrada
            de mercancía y baja. Imprímelo o descárgalo cuando te lo pidan.
          </p>
        </div>
        {datos && datos.movimientos.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <Boton variante="secundario" onClick={() => window.print()}>
              Imprimir
            </Boton>
            <Boton variante="secundario" onClick={excel}>
              Descargar Excel
            </Boton>
          </div>
        )}
      </header>

      {filtros && (
        <BarraFiltros filtros={filtros} cambiar={cambiar}>
          <Selector value={producto} onChange={(e) => setProducto(e.target.value)} aria-label="Antibiótico" className="w-64">
            <option value="">Todos los antibióticos</option>
            {(datos?.antibioticos ?? []).map((a) => (
              <option key={a.id} value={a.id}>
                {nombreAntibiotico(a)}
                {a.activo ? "" : " (desactivado)"}
              </option>
            ))}
          </Selector>
          <Selector value={filtros.extra} onChange={(e) => cambiar({ extra: e.target.value })} aria-label="Movimiento" className="w-56">
            {TIPOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.nombre}
              </option>
            ))}
          </Selector>
        </BarraFiltros>
      )}
      <Aviso>{error || errorExcel}</Aviso>

      {datos && (
        <>
          {/* Encabezado que solo sale al imprimir. */}
          <div className="mb-4 hidden print:block">
            <p className="text-[18px] font-bold">Libro de control de antibióticos</p>
            <p className="text-[13px]">
              {perfil.farmacia?.nombre}. Periodo: {periodo}.
            </p>
          </div>

          <p className="mb-3 text-[16px] font-semibold text-tinta first-letter:uppercase print:hidden">{periodo}</p>
          {datos.antibioticos.length === 0 ? (
            <Panel className="px-6 py-10 text-center text-[15px] text-grafito">
              No tienes productos marcados como antibióticos. En Inventario, abre el producto, entra a Editar datos y marca
              &quot;Es antibiótico&quot;.
            </Panel>
          ) : (
            <>
              <div className="mb-5 grid gap-3 sm:grid-cols-3 print:hidden">
                <Cifra titulo="Recetas surtidas" valor={recetas} detalle={`${vendidas} ${vendidas === 1 ? "pieza vendida" : "piezas vendidas"}`} />
                <Cifra titulo="Piezas que entraron" valor={entraron} />
                <Cifra titulo="Antibióticos en tu inventario" valor={datos.antibioticos.filter((a) => a.activo).length} />
              </div>

              {datos.movimientos.length === 0 ? (
                <Panel className="px-6 py-10 text-center text-[15px] text-grafito">
                  No hubo movimientos de antibióticos {variosDias ? "en esos días" : "ese día"}.
                </Panel>
              ) : (
                <Panel className="overflow-x-auto print:overflow-visible print:rounded-none print:border-0">
                  <table className="encabezado-fijo w-full min-w-[980px] text-left text-[14px] print:min-w-0 print:text-[10px]">
                    <thead>
                      <tr className="text-[13px] text-grafito print:text-[10px]">
                        <th className="px-4 py-3 font-semibold">Registro</th>
                        <th className="px-3 py-3 font-semibold">Fecha</th>
                        <th className="px-3 py-3 font-semibold">Movimiento</th>
                        <th className="px-3 py-3 font-semibold">Antibiótico</th>
                        <th className="px-3 py-3 text-right font-semibold">Cantidad</th>
                        <th className="px-3 py-3 text-right font-semibold">Quedan</th>
                        <th className="px-3 py-3 font-semibold">Receta o detalle</th>
                        <th className="px-4 py-3 font-semibold">Lo registró</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-linea">
                      {datos.movimientos.map((m) => (
                        <Renglon key={m.id} m={m} cuando={cuando} />
                      ))}
                    </tbody>
                  </table>
                </Panel>
              )}
              {datos.mas && (
                <p className="mt-3 text-[14px] text-grafito">Se muestran los primeros 2,000 movimientos. Elige menos días o un solo antibiótico.</p>
              )}
              <p className="mt-4 text-[13px] text-grafito print:text-[10px]">
                Cuando la receta se queda, se anota en ella su número de registro y se guarda por lo menos un año. Cuando se
                regresa, se sella con la cantidad surtida y la fecha.
              </p>
            </>
          )}
        </>
      )}
    </>
  );
}

function Renglon({ m, cuando }: { m: MovimientoLibro; cuando: (iso: string) => string }) {
  const sale = m.cantidad < 0;
  return (
    <tr className="align-top print:break-inside-avoid">
      <td className="px-4 py-3 font-bold text-tinta">{m.numero ?? ""}</td>
      <td className="px-3 py-3 whitespace-nowrap text-grafito">{cuando(m.fecha)}</td>
      <td className={`px-3 py-3 font-semibold ${m.tipo === "CANCELACION" ? "text-agotado" : "text-tinta"}`}>{NOMBRE_MOVIMIENTO[m.tipo]}</td>
      <td className="px-3 py-3">
        <span className="block font-semibold text-tinta">{nombreAntibiotico(m)}</span>
        {m.presentacion && <span className="block text-[13px] text-grafito print:text-[10px]">{m.presentacion}</span>}
      </td>
      <td className={`px-3 py-3 text-right font-bold ${sale ? "text-tinta" : "text-existe"}`}>
        {m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}
      </td>
      <td className="px-3 py-3 text-right text-grafito">{m.existenciaDespues}</td>
      <td className="max-w-[340px] px-3 py-3 text-texto">{detalleMovimiento(m)}</td>
      <td className="px-4 py-3 text-grafito">{m.usuario ?? ""}</td>
    </tr>
  );
}
