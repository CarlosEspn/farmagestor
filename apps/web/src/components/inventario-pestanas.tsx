"use client";

import { useEffect, useState } from "react";
import { claseOpcion, Contador } from "@/components/ui";
import { api } from "@/lib/api";
import type { Contadores } from "@/lib/productos";

export type Filtro = "activos" | "inactivos" | "sincosto";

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
 * Todos / Desactivados / Sin costo (si hay): solo filtran la lista de productos.
 * Por reabastecer y Por caducar son pantallas aparte, en el menú.
 */
export function PestanasInventario({
  actual,
  contadores: c,
  onFiltro,
}: {
  actual: Filtro;
  contadores: Contadores | null;
  onFiltro: (f: Filtro) => void;
}) {
  const opciones: { valor: Filtro; nombre: string; n?: number; tono?: "neutro" | "alerta" }[] = [
    { valor: "activos", nombre: "Todos", n: c?.activos },
    { valor: "inactivos", nombre: "Desactivados", n: c?.inactivos },
    // Solo aparece si hay productos sin costo (o si ya se está viendo).
    ...(c?.sinCosto || actual === "sincosto"
      ? [{ valor: "sincosto" as const, nombre: "Sin costo", n: c?.sinCosto, tono: "alerta" as const }]
      : []),
  ];

  return (
    <div className="vidrio flex w-fit flex-wrap gap-1 rounded-2xl p-1" role="group" aria-label="Qué productos ver">
      {opciones.map((o) => {
        const elegida = actual === o.valor;
        return (
          <button key={o.valor} type="button" aria-pressed={elegida} onClick={() => onFiltro(o.valor)} className={claseOpcion(elegida)}>
            {o.nombre}
            {o.n !== undefined && (o.n > 0 || o.valor === "activos") && (
              <span className={elegida ? "opacity-90" : ""}>
                <Contador n={o.n} tono={elegida ? "neutro" : (o.tono ?? "neutro")} />
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
