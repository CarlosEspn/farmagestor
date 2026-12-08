"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icono } from "@/components/iconos";
import { LogoFarmacia } from "@/components/logo-farmacia";
import { Marca } from "@/components/marca";
import { usePildora, type Bordes } from "@/components/movimiento";
import { Aviso, Contador } from "@/components/ui";
import { api, NOMBRE_ROL } from "@/lib/api";
import { dentroDe, EVENTO_CONTADORES, seccionesDe, type ClaveContador } from "@/lib/navegacion";
import type { Contadores } from "@/lib/productos";
import { cuandoVence, fechaLarga } from "@/lib/suscripcion";
import { SesionProvider, useSesion } from "@/lib/sesion";
import { ponerTema, useTema } from "@/lib/tema";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SesionProvider>
      <Estructura>{children}</Estructura>
    </SesionProvider>
  );
}

/** Los números del menú. Se vuelven a pedir cada que cambias de pantalla o cuando una pantalla avisa que cambiaron. */
function useContadores(activo: boolean, pathname: string) {
  const [c, setC] = useState<Contadores | null>(null);
  const [aviso, setAviso] = useState(0);
  useEffect(() => {
    const alAvisar = () => setAviso((n) => n + 1);
    window.addEventListener(EVENTO_CONTADORES, alAvisar);
    return () => window.removeEventListener(EVENTO_CONTADORES, alAvisar);
  }, []);
  useEffect(() => {
    if (!activo) return;
    api<Contadores>("/productos/contadores")
      .then(setC)
      .catch(() => {});
  }, [activo, pathname, aviso]);
  return c;
}

function Estructura({ children }: { children: React.ReactNode }) {
  const { perfil, salir } = useSesion();
  const pathname = usePathname();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const secciones = seccionesDe(perfil.rol);
  const contadores = useContadores(perfil.rol === "GERENTE", pathname);

  // Al cambiar de pantalla en el celular, el menú se cierra solo.
  useEffect(() => setMenuAbierto(false), [pathname]);

  const contador = (clave?: ClaveContador) => {
    if (!clave || !contadores) return null;
    if (clave === "reabastecer") {
      return contadores.reabastecer > 0 ? <Contador n={contadores.reabastecer} tono="alerta" /> : null;
    }
    if (clave === "pedidos") {
      return contadores.pedidosPorLlegar > 0 ? <Contador n={contadores.pedidosPorLlegar} /> : null;
    }
    const n = contadores.caducados + contadores.porCaducar;
    return n > 0 ? <Contador n={n} tono={contadores.caducados > 0 ? "peligro" : "alerta"} /> : null;
  };

  /** Con la sección cerrada, un punto avisa que adentro hay algo pendiente (caducado, por caducar o por reabastecer). */
  const avisoCerrada = (hijos?: { contador?: ClaveContador }[]) => {
    if (!contadores || !hijos) return null;
    const claves = hijos.map((h) => h.contador);
    const peligro = claves.includes("caducidades") && contadores.caducados > 0;
    const alerta =
      (claves.includes("caducidades") && contadores.porCaducar > 0) || (claves.includes("reabastecer") && contadores.reabastecer > 0);
    if (!peligro && !alerta) return null;
    return (
      <span className="ml-auto flex items-center" title="Hay algo pendiente adentro">
        <span className={`size-2.5 rounded-full ${peligro ? "bg-agotado" : "bg-minimo"}`} aria-hidden />
        <span className="sr-only">Hay algo pendiente</span>
      </span>
    );
  };

  // La opción más específica que coincide (para no marcar "Inventario" y "Por caducar" a la vez como página actual).
  const todas = secciones.flatMap((s) => [s.href, ...(s.hijos ?? []).map((h) => h.href)]);
  const actual = todas.filter((href) => dentroDe(pathname, href)).sort((a, b) => b.length - a.length)[0];

  // ---- El resaltado que se desliza de una opción a otra ----
  // El de la sección es una copia del menú, en blanco sobre azul, recortada al tamaño del resaltado:
  // así las letras se ven bien aunque el resaltado vaya a medio camino.
  const menu = useRef<HTMLDivElement>(null);
  const capaPildora = useRef<HTMLDivElement>(null);
  const sombraPildora = useRef<HTMLSpanElement>(null);
  const subMenu = useRef<HTMLDivElement>(null);
  const pildoraHijo = useRef<HTMLSpanElement>(null);
  const yaPinto = useRef(false);
  const [pildoraLista, setPildoraLista] = useState(false);

  const pintarSeccion = useCallback((b: Bordes | null) => {
    const capa = capaPildora.current;
    const sombra = sombraPildora.current;
    if (!capa || !sombra) return;
    if (!b) {
      capa.style.clipPath = "inset(0 0 100% 0)";
      sombra.style.opacity = "0";
      return;
    }
    capa.style.clipPath = `inset(${b.t}px ${b.r}px ${b.b}px ${b.l}px round 14px)`;
    Object.assign(sombra.style, { top: `${b.t}px`, bottom: `${b.b}px`, left: `${b.l}px`, right: `${b.r}px`, opacity: "1" });
    if (!yaPinto.current) {
      yaPinto.current = true;
      setPildoraLista(true);
    }
  }, []);

  const pintarHijo = useCallback((b: Bordes | null) => {
    const p = pildoraHijo.current;
    if (!p) return;
    if (!b) {
      p.style.opacity = "0";
      return;
    }
    Object.assign(p.style, { top: `${b.t}px`, bottom: `${b.b}px`, left: `${b.l}px`, right: `${b.r}px`, opacity: "1" });
  }, []);

  usePildora(menu, "[data-seccion-activa]", pintarSeccion, { deps: [pathname, secciones.length, menuAbierto] });
  usePildora(subMenu, "[data-hijo-activo]", pintarHijo, { deps: [pathname, menuAbierto] });

  /** Las opciones de adentro de una sección. "copia" es la versión que va dentro del resaltado (no se ve ni se toca). */
  const filasHijos = (hijos: NonNullable<(typeof secciones)[number]["hijos"]>, copia: boolean) => (
    <div ref={copia ? undefined : subMenu} className={`relative mt-1 ${copia ? "text-sobre-activo opacity-85" : ""}`}>
      {!copia && (
        <span ref={pildoraHijo} aria-hidden="true" className="pointer-events-none absolute rounded-xl bg-tinta-suave opacity-0" />
      )}
      <ul className="relative flex flex-col gap-0.5">
        {hijos.map((h) => {
          const activo = actual === h.href;
          const clase = "flex min-h-9 items-center gap-2 rounded-xl pr-2 pl-11 text-[14px] font-semibold";
          const contenido = (
            <>
              {h.nombre}
              <span className="ml-auto">{contador(h.contador)}</span>
            </>
          );
          return (
            <li key={h.href}>
              {copia ? (
                <div className={clase}>{contenido}</div>
              ) : (
                <Link
                  href={h.href}
                  aria-current={activo ? "page" : undefined}
                  data-hijo-activo={activo ? "" : undefined}
                  className={`${clase} transition-colors ${
                    activo
                      ? pildoraLista
                        ? "text-tinta"
                        : "bg-tinta-suave text-tinta"
                      : "text-grafito hover:bg-tinta-suave hover:text-tinta"
                  }`}
                >
                  {contenido}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );

  const filaSeccion = (s: (typeof secciones)[number], copia: boolean) => {
    const enSeccion = dentroDe(pathname, s.href);
    const clase = "flex min-h-11 items-center gap-3 rounded-[14px] px-3 text-[15px] font-semibold";
    const contenido = (
      <>
        <Icono nombre={s.icono} />
        {s.nombre}
        {s.etapa && <span className="ml-auto text-[12px] opacity-70">Pronto</span>}
        {!enSeccion && avisoCerrada(s.hijos)}
      </>
    );
    // Las opciones de adentro solo se ven estando en la sección, para que el menú no sea tan largo.
    const hijos = s.hijos && enSeccion ? filasHijos(s.hijos, copia) : null;
    if (copia) {
      return (
        <>
          <div className={`${clase} text-sobre-activo`}>{contenido}</div>
          {hijos}
        </>
      );
    }
    return (
      <>
        <Link
          href={s.href}
          aria-current={actual === s.href ? "page" : undefined}
          data-seccion-activa={enSeccion ? "" : undefined}
          className={`${clase} transition-colors ${
            enSeccion
              ? pildoraLista
                ? "text-grafito"
                : "bg-activo text-sobre-activo shadow-[0_8px_24px_var(--brillo-1)]"
              : "text-grafito hover:bg-tinta-suave hover:text-tinta"
          }`}
        >
          {contenido}
        </Link>
        {hijos}
      </>
    );
  };

  return (
    <div className="min-h-screen md:grid md:grid-cols-[272px_minmax(0,1fr)] print:block">
      <aside className="sticky top-0 z-30 p-3 print:hidden md:h-screen md:p-4 md:pr-0">
        <div className="vidrio flex flex-col rounded-3xl px-3.5 py-3 md:h-full md:py-5">
          <div className="flex items-center justify-between gap-3 px-1.5 md:pb-5">
            <Link href="/inicio" aria-label="FarmaGestor, ir a Inicio">
              <Marca />
            </Link>
            <button
              className="inline-flex h-10 items-center gap-2 rounded-xl border border-linea px-3 text-[14px] font-semibold text-tinta md:hidden"
              onClick={() => setMenuAbierto((v) => !v)}
              aria-expanded={menuAbierto}
              aria-controls="menu-principal"
            >
              <Icono nombre={menuAbierto ? "cerrar" : "menu"} tamano={18} />
              Menú
            </button>
          </div>

          <div
            id="menu-principal"
            className={`${menuAbierto ? "flex" : "hidden"} max-h-[calc(100vh-110px)] flex-col overflow-y-auto pt-3 md:flex md:max-h-none md:min-h-0 md:flex-1 md:overflow-visible md:pt-0`}
          >
            {/* Si el menú no cabe, solo él se recorre: tu nombre y "Cerrar sesión" siempre se ven abajo. */}
            <nav aria-label="Menú principal" className="md:-mx-1 md:min-h-0 md:flex-1 md:overflow-y-auto md:px-1">
              <div ref={menu} className="relative">
                <span
                  ref={sombraPildora}
                  aria-hidden="true"
                  className="pointer-events-none absolute rounded-[14px] opacity-0 shadow-[0_8px_24px_var(--brillo-1)]"
                />
                <ul className="relative flex flex-col gap-1">
                  {secciones.map((s) => (
                    <li key={`${s.href}-${s.nombre}`}>{filaSeccion(s, false)}</li>
                  ))}
                </ul>
                {/* La copia en blanco sobre azul: solo se ve la parte que cubre el resaltado. */}
                <div
                  ref={capaPildora}
                  aria-hidden="true"
                  inert
                  className="pointer-events-none absolute inset-0 bg-activo"
                  style={{ clipPath: "inset(0 0 100% 0)" }}
                >
                  <ul className="flex flex-col gap-1">
                    {secciones.map((s) => (
                      <li key={`${s.href}-${s.nombre}`}>{filaSeccion(s, true)}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </nav>

            <div className="shrink-0">
              <BotonesTema />

              <div className="mt-3 flex items-center gap-3 px-1.5 pt-1">
                {perfil.farmacia ? (
                  <LogoFarmacia farmacia={perfil.farmacia} tamano={38} />
                ) : (
                  <span className="grid size-[38px] shrink-0 place-items-center rounded-full bg-tinta-suave text-[13px] font-bold text-tinta">
                    {iniciales(perfil.nombre)}
                  </span>
                )}
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-[14px] font-bold text-tinta">{perfil.nombre}</span>
                  <span className="truncate text-[13px] text-grafito">
                    {NOMBRE_ROL[perfil.rol]}
                    {perfil.farmacia ? `, ${perfil.farmacia.nombre}` : " de la plataforma"}
                  </span>
                </span>
              </div>
              <button
                onClick={salir}
                className="mt-2 flex min-h-10 items-center gap-3 rounded-xl px-3 text-[14px] font-semibold text-grafito hover:bg-tinta-suave hover:text-tinta"
              >
                <Icono nombre="salir" tamano={18} />
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[1240px] px-4 pt-3 pb-10 md:px-8 md:py-8 print:max-w-none print:p-0">
        {perfil.rol === "GERENTE" && perfil.farmacia?.suscripcion.estado === "POR_VENCER" && (
          <div className="mb-6 print:hidden">
            <Aviso tipo="alerta">
              La suscripción de {perfil.farmacia.nombre} vence {cuandoVence(perfil.farmacia.suscripcion.diasRestantes!)},
              el {fechaLarga(perfil.farmacia.suscripcion.venceEl!)}. Pide al administrador que la renueve para no perder
              el acceso.
            </Aviso>
          </div>
        )}
        {/* Cada pantalla entra con un desvanecido corto; en la caja no, para que se sienta inmediata. */}
        <div key={pathname} className={pathname.startsWith("/caja") ? undefined : "aparece"}>
          {children}
        </div>
      </main>
    </div>
  );
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

/** Claro / Oscuro: cambia cómo se ve la app en este navegador. */
function BotonesTema() {
  const tema = useTema();
  const opcion = (valor: "claro" | "oscuro", nombre: string, icono: "sol" | "luna") => (
    <button
      type="button"
      onClick={() => ponerTema(valor)}
      aria-pressed={tema === valor}
      className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-semibold transition-colors ${
        tema === valor ? "bg-superficie text-tinta shadow-sm" : "text-grafito hover:text-tinta"
      }`}
    >
      <Icono nombre={icono} tamano={16} />
      {nombre}
    </button>
  );
  return (
    <div role="group" aria-label="Cómo se ve la pantalla" className="mt-4 flex gap-1 rounded-[14px] bg-linea/60 p-1">
      {opcion("claro", "Claro", "sol")}
      {opcion("oscuro", "Oscuro", "luna")}
    </div>
  );
}
