"use client";

import { useEffect, useState } from "react";

export type Mensaje = { tipo: "ok" | "error"; texto: string } | null;

/**
 * Mensaje para mostrar junto al botón que se usó.
 * Los de éxito se quitan solos después de unos segundos; los de error se quedan hasta el siguiente intento.
 */
export function useMensaje(duracion = 4000) {
  const [mensaje, setMensaje] = useState<Mensaje>(null);
  useEffect(() => {
    if (mensaje?.tipo !== "ok") return;
    const t = setTimeout(() => setMensaje(null), duracion);
    return () => clearTimeout(t);
  }, [mensaje, duracion]);
  return [mensaje, setMensaje] as const;
}

/** Texto de un error para mostrarlo en pantalla. */
export const textoError = (err: unknown, porDefecto: string) => (err instanceof Error ? err.message : porDefecto);
