"use client";

import { useSyncExternalStore } from "react";

export type Tema = "claro" | "oscuro";

const oyentes = new Set<() => void>();

const leer = (): Tema => (document.documentElement.dataset.tema === "oscuro" ? "oscuro" : "claro");

/** Cambia el modo de la pantalla y lo guarda en este navegador. */
export function ponerTema(tema: Tema) {
  if (tema === "oscuro") document.documentElement.dataset.tema = "oscuro";
  else delete document.documentElement.dataset.tema;
  try {
    localStorage.setItem("fg-tema", tema);
  } catch {
    // Sin permiso para guardar: solo dura mientras no se recargue.
  }
  oyentes.forEach((avisar) => avisar());
}

export function useTema(): Tema {
  return useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
    leer,
    () => "claro",
  );
}
