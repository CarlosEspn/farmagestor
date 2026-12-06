"use client";

import { useSyncExternalStore } from "react";

/**
 * Imprimir el ticket solo al cobrar. Se guarda en cada computadora (la de la caja con su impresora),
 * no en la cuenta, para que el celular del dueño no mande tickets.
 */
const CLAVE = "fg-ticket-auto";
const oyentes = new Set<() => void>();

export function ticketAutomatico(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

export function ponerTicketAutomatico(activo: boolean) {
  try {
    if (activo) localStorage.setItem(CLAVE, "1");
    else localStorage.removeItem(CLAVE);
  } catch {
    // Sin permiso para guardar: no se queda prendido.
  }
  oyentes.forEach((avisar) => avisar());
}

export function useTicketAutomatico(): boolean {
  return useSyncExternalStore(
    (avisar) => {
      oyentes.add(avisar);
      return () => oyentes.delete(avisar);
    },
    ticketAutomatico,
    () => false,
  );
}

/**
 * Manda el ticket a la impresora sin abrir otra pestaña: lo carga en un marco escondido y el ticket
 * se imprime solo. Si Chrome se abrió con la impresión directa (--kiosk-printing), no pregunta nada.
 * Termina cuando el ticket ya se mandó; falla si no se pudo cargar.
 */
export function imprimirTicketAqui(ventaId: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const marco = document.createElement("iframe");
    marco.src = `/ticket/${ventaId}`;
    marco.title = "Ticket";
    marco.tabIndex = -1;
    marco.setAttribute("aria-hidden", "true");
    // Transparente y detrás de todo, pero dentro de la pantalla: si está oculto (display:none) o fuera
    // de la pantalla, el navegador lo deja en pausa y el ticket tarda o sale en blanco.
    marco.style.cssText =
      "position:fixed;left:0;top:0;width:320px;height:800px;border:0;opacity:0;pointer-events:none;z-index:-1;";

    let listo = false;
    const terminar = (bien: boolean) => {
      if (listo) return;
      listo = true;
      window.removeEventListener("message", alAvisar);
      clearTimeout(espera);
      // Un momento más para que el navegador termine de mandarlo a la impresora.
      setTimeout(() => marco.remove(), 1000);
      if (bien) resolve();
      else reject(new Error("No se pudo imprimir el ticket"));
    };
    const alAvisar = (e: MessageEvent) => {
      if (e.source !== marco.contentWindow || e.origin !== window.location.origin) return;
      if (e.data?.tipo === "ticket-impreso") terminar(true);
      if (e.data?.tipo === "ticket-error") terminar(false);
    };
    window.addEventListener("message", alAvisar);
    const espera = setTimeout(() => terminar(false), 60_000);
    document.body.appendChild(marco);
  });
}
