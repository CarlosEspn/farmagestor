"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";

/** Carga una lista del servidor y permite recargarla después de un cambio. */
export function useLista<T>(path: string) {
  const [datos, setDatos] = useState<T[] | null>(null);
  const [error, setError] = useState("");

  const recargar = useCallback(async () => {
    try {
      setDatos(await api<T[]>(path));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la lista");
    }
  }, [path]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  return { datos, error, recargar };
}
