"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { claseOpcion, Contador } from "@/components/ui";
import { api } from "@/lib/api";
import type { Contadores } from "@/lib/productos";

export type Filtro = "activos" | "reabastecer" | "inactivos" | "sincosto";
export type Pestana = Filtro | "caducidades";

/** Cuántos productos hay en cada pestaña. Se vuelve a pedir cuando cambia `recargar`. */
export function useContadores(recargar: unknown) {
  const [c, setC] = useState<Contadores | null>(null);
  useEffect(() => {
    api<Contadores>("/productos/contadores")
      .then(setC)
      .catch(() => {});
  }, [recargar]);
  return c;
}

/**
 * Todos / Por reabastecer / Por caducar / Desactivados / Sin costo (si hay).
 * En la pantalla de Inventario las tres de productos solo filtran la lista (onFiltro);
 * Por caducar abre su propia pantalla. Fuera de Inventario todas son enlaces.
 */
export function PestanasInventario({
  actual,
  contadores: c,
  onFiltro,
}: {
  actual: Pestana;
  contadores: Contadores | null;
  onFiltro?: (f: Filtro) => void;
}) {
  const caducidades = c ? c.caducados + c.porCaducar : 0;
  const opciones: { valor: Pestana; nombre: string; n?: number; tono?: "neutro" | "alerta" | "peligro" }[] = [
    { valor: "activos", nombre: "Todos", n: c?.activos },
    { valor: "reabastecer", nombre: "Por reabastecer", n: c?.reabastecer, tono: c?.reabastecer ? "alerta" : "neutro" },
    { valor: "caducidades", nombre: "Por caducar", n: caducidades, tono: c?.caducados ? "peligro" : caducidades ? "alerta" : "neutro" },
    { valor: "inactivos", nombre: "Desactivados", n: c?.inactivos },
    // Solo aparece si hay productos sin costo (o si ya se está viendo).
    ...(c?.sinCosto || actual === "sincosto"
      ? [{ valor: "sincosto" as const, nombre: "Sin costo", n: c?.sinCosto, tono: "alerta" as const }]
      : []),
  ];

  return (
    <div className="vidrio flex flex-wrap gap-1 rounded-2xl p-1" role="group" aria-label="Qué productos ver">
      {opciones.map((o) => {
        const elegida = actual === o.valor;
        const contenido = (
          <>
            {o.nombre}
            {o.n !== undefined && (o.n > 0 || o.valor === "activos") && (
              <span className={elegida ? "opacity-90" : ""}>
                <Contador n={o.n} tono={elegida ? "neutro" : (o.tono ?? "neutro")} />
              </span>
            )}
          </>
        );
        if (onFiltro && o.valor !== "caducidades") {
          const filtro = o.valor;
          return (
            <button key={o.valor} type="button" aria-pressed={elegida} onClick={() => onFiltro(filtro)} className={claseOpcion(elegida)}>
              {contenido}
            </button>
          );
        }
        const href = o.valor === "caducidades" ? "/inventario/caducidades" : o.valor === "activos" ? "/inventario" : `/inventario?filtro=${o.valor}`;
        return (
          <Link key={o.valor} href={href} aria-current={elegida ? "page" : undefined} className={claseOpcion(elegida)}>
            {contenido}
          </Link>
        );
      })}
    </div>
  );
}
