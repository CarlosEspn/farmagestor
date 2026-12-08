"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type DependencyList, type RefObject } from "react";

/**
 * Movimientos de la app: el resaltado del menú que se desliza, el subrayado de las pestañas
 * y los números que suben. Todo dura menos de un segundo y no se mueve nada si la
 * computadora tiene activado "reducir movimiento".
 */

export const reducirMovimiento = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Arranca rápido y frena suave. */
const salida = (x: number) => 1 - Math.pow(1 - x, 3);
/** Arranca suave, acelera y frena suave. */
const entradaSalida = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const mezcla = (a: number, b: number, k: number) => a + (b - a) * k;

/** Distancia de cada orilla del elemento a la orilla de su contenedor, en píxeles. */
export type Bordes = { t: number; b: number; l: number; r: number };

/** Posición medida desde la esquina de arriba a la izquierda del contenedor (no cambia si el contenedor crece). */
type Caja = { y1: number; y2: number; x1: number; x2: number };

// Dónde se quedó cada resaltado, para que siga desde ahí aunque la pantalla se vuelva a armar.
const memoria = new Map<string, Caja>();

/**
 * Hace que un resaltado se deslice hasta el elemento marcado como activo.
 * La orilla de enfrente llega primero y la de atrás la alcanza después:
 * por un momento se estira, como si fuera líquido.
 *
 * - contenedor: se mueve junto con el contenido (si hay scroll, va adentro de lo que se recorre).
 * - selector: cómo encontrar el elemento activo dentro del contenedor.
 * - pintar: pone el resaltado en esas orillas (null = no hay nada activo, se esconde).
 * - eje: si las opciones están una debajo de otra o una junto a otra.
 * - clave: para recordar la posición entre pantallas distintas (por ejemplo, las pestañas de Supervisión).
 */
export function usePildora(
  contenedor: RefObject<HTMLElement | null>,
  selector: string,
  pintar: (b: Bordes | null) => void,
  { eje = "vertical", clave, deps = [] }: { eje?: "vertical" | "horizontal"; clave?: string; deps?: DependencyList },
) {
  const actual = useRef<Caja | null>(clave ? (memoria.get(clave) ?? null) : null);
  const ultimoContenedor = useRef<HTMLElement | null>(null);
  const cuadro = useRef(0);
  const animando = useRef(false);

  const medir = useCallback((): Caja | null => {
    const caja = contenedor.current;
    const el = caja?.querySelector<HTMLElement>(selector);
    if (!caja || !el) return null;
    const c = caja.getBoundingClientRect();
    const e = el.getBoundingClientRect();
    if (e.height === 0 || e.width === 0) return null; // escondido (menú cerrado en el celular)
    return { y1: e.top - c.top, y2: e.bottom - c.top, x1: e.left - c.left, x2: e.right - c.left };
  }, [contenedor, selector]);

  const fijar = useCallback(
    (p: Caja | null) => {
      actual.current = p;
      if (clave && p) memoria.set(clave, p);
      const caja = contenedor.current;
      if (!p || !caja) {
        pintar(null);
        return;
      }
      // Se convierte a distancias a cada orilla con el tamaño de este momento.
      const ancho = caja.offsetWidth;
      const alto = caja.offsetHeight;
      pintar({ t: p.y1, b: alto - p.y2, l: p.x1, r: ancho - p.x2 });
    },
    [clave, contenedor, pintar],
  );

  useLayoutEffect(() => {
    const destino = medir();
    // Si es otra lista (por ejemplo, las opciones de otra sección), aparece directo, sin deslizarse.
    const mismaLista = ultimoContenedor.current === null || ultimoContenedor.current === contenedor.current;
    ultimoContenedor.current = contenedor.current;
    const desde = mismaLista || clave ? actual.current : null;
    if (!destino || !desde || reducirMovimiento()) {
      fijar(destino);
      return;
    }
    const igual = (["y1", "y2", "x1", "x2"] as const).every((k) => Math.abs(desde[k] - destino[k]) < 0.5);
    if (igual) {
      fijar(destino);
      return;
    }

    const adelante = eje === "vertical" ? destino.y1 > desde.y1 : destino.x1 > desde.x1;
    const inicio = performance.now();
    animando.current = true;
    const paso = (ahora: number) => {
      const ms = ahora - inicio;
      const rapido = salida(Math.min(ms / 360, 1));
      const lento = entradaSalida(Math.min(ms / 550, 1));
      // Hacia abajo (o a la derecha) la orilla de abajo (o derecha) va primero; hacia arriba, al revés.
      const [k1y, k2y, k1x, k2x] =
        eje === "vertical"
          ? adelante
            ? [lento, rapido, lento, lento]
            : [rapido, lento, lento, lento]
          : adelante
            ? [lento, lento, lento, rapido]
            : [lento, lento, rapido, lento];
      fijar({
        y1: mezcla(desde.y1, destino.y1, k1y),
        y2: mezcla(desde.y2, destino.y2, k2y),
        x1: mezcla(desde.x1, destino.x1, k1x),
        x2: mezcla(desde.x2, destino.x2, k2x),
      });
      if (ms < 550) cuadro.current = requestAnimationFrame(paso);
      else animando.current = false;
    };
    cuadro.current = requestAnimationFrame(paso);
    return () => {
      cancelAnimationFrame(cuadro.current);
      animando.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  // Si cambia el tamaño (se abre el menú en el celular, se hace más angosta la ventana), se acomoda sin animar.
  useEffect(() => {
    const caja = contenedor.current;
    if (!caja || typeof ResizeObserver === "undefined") return;
    const observador = new ResizeObserver(() => {
      if (!animando.current) fijar(medir());
    });
    observador.observe(caja);
    return () => observador.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

/**
 * Un número que sube hasta su valor al aparecer (y que pasa suave de un valor a otro cuando cambia).
 * Los lectores de pantalla solo oyen el valor final.
 */
export function NumeroAnimado({
  valor,
  formato = (n) => Math.round(n).toLocaleString("es-MX"),
}: {
  valor: number;
  formato?: (n: number) => string;
}) {
  const [mostrado, setMostrado] = useState(0);
  const previo = useRef(0);

  useEffect(() => {
    if (reducirMovimiento()) {
      previo.current = valor;
      setMostrado(valor);
      return;
    }
    const desde = previo.current;
    const inicio = performance.now();
    let id = 0;
    const paso = (ahora: number) => {
      const k = Math.min((ahora - inicio) / 700, 1);
      const v = mezcla(desde, valor, salida(k));
      previo.current = v;
      setMostrado(k === 1 ? valor : v);
      if (k < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [valor]);

  return (
    <>
      <span aria-hidden="true" className="tabular-nums">
        {formato(mostrado)}
      </span>
      <span className="sr-only">{formato(valor)}</span>
    </>
  );
}

/** Retraso para que las barras de una gráfica crezcan una tras otra (sin pasar de medio segundo en total). */
export const escalonado = (i: number, total: number) => ({
  animationDelay: `${Math.round(Math.min(i * 30, (400 / Math.max(total, 1)) * i))}ms`,
});
