"use client";

import { useEffect, useSyncExternalStore } from "react";
import { api } from "@/lib/api";

export type Pedir = "NO" | "OPCIONAL" | "OBLIGATORIO";

/** Cómo trabaja la farmacia. Solo el gerente la cambia; la caja y el inventario la leen. */
export interface Ajustes {
  formasPago: { efectivo: boolean; tarjeta: boolean; transferencia: boolean };
  autorizacionTarjeta: Pedir;
  referenciaTransferencia: Pedir;
  cuadrarTerminal: boolean;
  fondoSugerido: number | null;
  pieTicket: string | null;
  mesesCaducidad: number;
}

/** Lo de siempre, mientras llega la de la farmacia. */
export const AJUSTES_DE_SIEMPRE: Ajustes = {
  formasPago: { efectivo: true, tarjeta: true, transferencia: true },
  autorizacionTarjeta: "OPCIONAL",
  referenciaTransferencia: "OPCIONAL",
  cuadrarTerminal: false,
  fondoSugerido: null,
  pieTicket: null,
  mesesCaducidad: 3,
};

// Una sola copia para toda la app; se vuelve a pedir al guardar cambios.
let actual: Ajustes | null = null;
let pedidaEn = 0;
let pidiendo: Promise<void> | null = null;
const oyentes = new Set<() => void>();

function pedir() {
  // Muchas pantallas (y cada renglón del inventario) la usan: se pide a lo más cada 30 segundos.
  if (actual && Date.now() - pedidaEn < 30_000) return;
  pedidaEn = Date.now();
  pidiendo ??= api<Ajustes>("/configuracion")
    .then((a) => {
      actual = a;
      oyentes.forEach((avisar) => avisar());
    })
    .catch(() => {})
    .finally(() => {
      pidiendo = null;
    });
  return pidiendo;
}

/** Para que la pantalla de Configuración deje la copia al día después de guardar. */
export function ponerAjustes(a: Ajustes) {
  actual = a;
  pedidaEn = Date.now();
  oyentes.forEach((avisar) => avisar());
}

/** La configuración de la farmacia (la de siempre mientras carga). `cargada` dice si ya llegó. */
export function useAjustes() {
  const valor = useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
    () => actual,
    () => null,
  );
  useEffect(() => {
    // Cada pantalla que la usa la pide de nuevo al abrir, por si el gerente la cambió en otra computadora.
    void pedir();
  }, []);
  return { ajustes: valor ?? AJUSTES_DE_SIEMPRE, cargada: valor !== null };
}
