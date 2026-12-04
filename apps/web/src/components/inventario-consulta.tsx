"use client";

import { useEffect, useState } from "react";
import { Aviso, Encabezado, Entrada, Etiqueta, Panel } from "@/components/ui";
import { precioPorUnidad, type Medicamento } from "@/lib/consultorio";
import { pesos } from "@/lib/dinero";
import { descripcion, estadoExistencia } from "@/lib/productos";
import { useLista } from "@/lib/use-lista";

type Ver = "todos" | "hay" | "agotados";

const VISTAS: { valor: Ver; nombre: string }[] = [
  { valor: "todos", nombre: "Todos" },
  { valor: "hay", nombre: "Con existencia" },
  { valor: "agotados", nombre: "Agotados" },
];

type Fila = Medicamento & { codigoBarras: string | null };

/** "antibiótico" o "con receta", sin repetirlo si la categoría ya lo dice. */
function etiquetaReceta(p: Medicamento) {
  if (p.esAntibiotico) return /antibi/i.test(p.categoria ?? "") ? null : "antibiótico";
  return p.requiereReceta ? "con receta" : null;
}

/** El inventario como lo ve el doctor: solo para consultar, sin ningún botón para cambiar algo. */
export function InventarioConsulta() {
  const [ver, setVer] = useState<Ver>("todos");
  const [texto, setTexto] = useState("");
  const [buscar, setBuscar] = useState("");

  // Espera a que dejen de escribir para buscar.
  useEffect(() => {
    const t = setTimeout(() => setBuscar(texto.trim()), 250);
    return () => clearTimeout(t);
  }, [texto]);

  const { datos, error } = useLista<Fila>(
    `/consultorio/inventario?ver=${ver}${buscar ? `&buscar=${encodeURIComponent(buscar)}` : ""}`,
  );

  return (
    <>
      <Encabezado
        titulo="Inventario"
        descripcion="Lo que hay en la farmacia y cuánto. Es solo para consultar: los cambios los hace el gerente."
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1 rounded-md border border-linea bg-white p-1" role="tablist" aria-label="Qué mostrar">
          {VISTAS.map((v) => (
            <button
              key={v.valor}
              role="tab"
              aria-selected={ver === v.valor}
              onClick={() => setVer(v.valor)}
              className={`rounded px-3 py-1.5 text-[14px] font-semibold ${
                ver === v.valor ? "bg-tinta text-white" : "text-tinta hover:bg-tinta-suave"
              }`}
            >
              {v.nombre}
            </button>
          ))}
        </div>
        <Entrada
          type="search"
          placeholder="Nombre, sustancia o tipo (analgésico…)"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          className="w-full max-w-sm"
          aria-label="Buscar medicamento"
        />
      </div>

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">
          {buscar
            ? "No hay medicamentos que coincidan con la búsqueda."
            : ver === "agotados"
              ? "No hay nada agotado."
              : "Todavía no hay medicamentos en el inventario."}
        </Panel>
      )}

      {datos && datos.length > 0 && (
        <>
          <p className="mb-2 text-[14px] text-grafito">
            {datos.length} {datos.length === 1 ? "medicamento" : "medicamentos"}
          </p>
          <Panel>
            {/* Los títulos se quedan fijos arriba al hacer scroll. */}
            <div className="sticky top-0 z-10 hidden grid-cols-[1fr_130px_150px] gap-4 rounded-t-[10px] border-b border-linea bg-white px-5 py-2 text-[13px] font-semibold text-grafito md:grid">
              <span>Medicamento</span>
              <span className="text-right">Precio</span>
              <span>Existencia</span>
            </div>
            <ul className="divide-y divide-linea">
              {datos.map((p) => {
                const estado = estadoExistencia(p.existencia, p.stockMinimo);
                const unidad = precioPorUnidad(p);
                return (
                  <li key={p.id} className="grid gap-x-4 gap-y-1 px-5 py-3 md:grid-cols-[1fr_130px_150px] md:items-center">
                    <div className="min-w-0">
                      <p className="font-semibold text-tinta">{descripcion(p)}</p>
                      <p className="text-[13px] text-grafito">
                        {[p.sustanciaActiva, p.categoria, etiquetaReceta(p)].filter(Boolean).join(", ")}
                      </p>
                    </div>
                    <p className="md:text-right">
                      <span className="font-semibold">{pesos(p.precio)}</span>
                      {unidad && (
                        <span className="ml-2 text-[12px] text-grafito md:ml-0 md:block">
                          {pesos(unidad.precio)} por {unidad.unidad}
                        </span>
                      )}
                    </p>
                    <p>
                      <Etiqueta tono={estado.tono}>
                        {p.existencia <= 0 ? "Agotado" : `Hay ${p.existencia}`}
                        {p.existencia > 0 && p.existencia <= p.stockMinimo ? ", quedan pocos" : ""}
                      </Etiqueta>
                    </p>
                  </li>
                );
              })}
            </ul>
          </Panel>
        </>
      )}
    </>
  );
}
