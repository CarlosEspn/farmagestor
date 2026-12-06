"use client";

import { useEffect, useState } from "react";
import { Entrada, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import { descripcion, type Ubicacion } from "@/lib/productos";

const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

/** Ubicación como se escribe en el formulario (texto en cada casilla). */
export interface UbicacionForm {
  estante: string;
  nivel: string;
  espacio: string;
}

export const ubicacionAForm = (u: Ubicacion): UbicacionForm => ({
  estante: u.estante ?? "",
  nivel: u.nivel == null ? "" : String(u.nivel),
  espacio: u.espacio == null ? "" : String(u.espacio),
});

/** Lo que se manda al servidor: vacío = sin ubicación. */
export const ubicacionACuerpo = (f: UbicacionForm) => ({
  estante: f.estante.trim() || null,
  nivel: f.nivel.trim() === "" ? null : Number(f.nivel),
  espacio: f.espacio.trim() === "" ? null : Number(f.espacio),
});

/** Solo los campos que cambiaron (para no tocar lo demás). */
export function cambiosUbicacion(antes: Ubicacion, f: UbicacionForm) {
  const nueva = ubicacionACuerpo(f);
  return {
    ...(nueva.estante !== (antes.estante ?? null) ? { estante: nueva.estante } : {}),
    ...(nueva.nivel !== (antes.nivel ?? null) ? { nivel: nueva.nivel } : {}),
    ...(nueva.espacio !== (antes.espacio ?? null) ? { espacio: nueva.espacio } : {}),
  };
}

interface Ocupante {
  id: string;
  nombre: string;
  concentracion: string | null;
  presentacion: string | null;
}

/** Productos que ya están en ese lugar exacto (sin contar `productoId`). Solo avisa; no bloquea. */
function useOcupantes(valor: UbicacionForm, productoId?: string) {
  const [ocupantes, setOcupantes] = useState<Ocupante[]>([]);
  const { estante, nivel, espacio } = valor;
  useEffect(() => {
    if (!estante.trim() || !nivel || !espacio) {
      setOcupantes([]);
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      const q = new URLSearchParams({ estante: estante.trim(), nivel, espacio, ...(productoId ? { excluir: productoId } : {}) });
      api<Ocupante[]>(`/productos/ubicacion?${q}`)
        .then((r) => vigente && setOcupantes(r))
        .catch(() => {});
    }, 350);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [estante, nivel, espacio, productoId]);
  return ocupantes;
}

/** Estante, nivel y espacio. Todo opcional; el nivel 1 es la repisa de arriba. */
export function CamposUbicacion({
  valor,
  onChange,
  titulo = "Ubicación en la farmacia",
  productoId,
}: {
  valor: UbicacionForm;
  onChange: (v: UbicacionForm) => void;
  titulo?: string;
  /** El producto que se está editando, para no avisar de él mismo. */
  productoId?: string;
}) {
  const ocupantes = useOcupantes(valor, productoId);
  const cambiar = (campo: keyof UbicacionForm, soloNumeros = false) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...valor, [campo]: soloNumeros ? e.target.value.replace(/\D/g, "").slice(0, 3) : e.target.value });
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-semibold text-tinta">
        {titulo} <span className="font-normal text-grafito">(opcional)</span>
      </legend>
      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-grafito">Estante</span>
          <Entrada value={valor.estante} onChange={cambiar("estante")} maxLength={20} placeholder="3 o Refri" className="w-32" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-grafito">Nivel</span>
          <Entrada value={valor.nivel} onChange={cambiar("nivel", true)} inputMode="numeric" placeholder="1" className="w-20" />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-[13px] text-grafito">Espacio</span>
          <Entrada value={valor.espacio} onChange={cambiar("espacio", true)} inputMode="numeric" placeholder="1" className="w-20" />
        </label>
      </div>
      <p className="mt-1 text-[13px] text-grafito">El nivel 1 es la repisa de arriba; el espacio se cuenta de izquierda a derecha.</p>
      {ocupantes.length > 0 && (
        <p role="status" className="mt-2 max-w-[70ch] rounded-md border border-minimo/40 bg-minimo/10 px-3 py-2 text-[14px] text-[#6b4409]">
          <span className="font-semibold">Ese lugar ya lo ocupa {ocupantes.map((o) => descripcion(o)).join(", ")}.</span> Si van
          juntos, no pasa nada; si no, elige otro espacio.
        </p>
      )}
    </fieldset>
  );
}

/**
 * Mes y año de caducidad, como vienen impresos en la caja ("CAD 03/2027").
 * `valor` es "2027-03" o "" si falta elegir algo.
 */
export function SelectorMes({
  valor,
  onChange,
  desdeAnio,
  hastaAnio,
  etiqueta = "Caducidad",
}: {
  valor: string;
  onChange: (v: string) => void;
  desdeAnio: number;
  hastaAnio: number;
  etiqueta?: string;
}) {
  const [anio = "", mes = ""] = valor ? valor.split("-") : [];
  // Mientras falte el mes o el año se guarda a medias con "?" para no perder lo que ya eligieron.
  const armar = (a: string, m: string) => onChange(a && m ? `${a}-${m}` : a || m ? `${a || "?"}-${m || "?"}` : "");
  const anios = Array.from({ length: hastaAnio - desdeAnio + 1 }, (_, i) => String(desdeAnio + i));
  return (
    <fieldset>
      <legend className="mb-1.5 text-[14px] font-semibold text-tinta">{etiqueta}</legend>
      <div className="flex gap-2">
        <Selector value={mes === "?" ? "" : mes} onChange={(e) => armar(anio === "?" ? "" : anio, e.target.value)} aria-label="Mes de caducidad" className="w-24">
          <option value="">Mes</option>
          {MESES.map((n, i) => (
            <option key={n} value={String(i + 1).padStart(2, "0")}>
              {n}
            </option>
          ))}
        </Selector>
        <Selector value={anio === "?" ? "" : anio} onChange={(e) => armar(e.target.value, mes === "?" ? "" : mes)} aria-label="Año de caducidad" className="w-28">
          <option value="">Año</option>
          {anios.map((a) => (
            <option key={a}>{a}</option>
          ))}
        </Selector>
      </div>
    </fieldset>
  );
}

/** true si el mes está completo ("2027-03"). */
export const mesCompleto = (v: string) => /^\d{4}-\d{2}$/.test(v);
