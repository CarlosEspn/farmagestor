"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { LogoFarmacia } from "@/components/logo-farmacia";
import { Marca } from "@/components/marca";
import { Aviso } from "@/components/ui";
import { NOMBRE_ROL } from "@/lib/api";
import { seccionesDe } from "@/lib/navegacion";
import { cuandoVence, fechaLarga } from "@/lib/suscripcion";
import { SesionProvider, useSesion } from "@/lib/sesion";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <SesionProvider>
      <Estructura>{children}</Estructura>
    </SesionProvider>
  );
}

function Estructura({ children }: { children: React.ReactNode }) {
  const { perfil, salir } = useSesion();
  const pathname = usePathname();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const secciones = seccionesDe(perfil.rol);

  return (
    <div className="min-h-screen md:grid md:grid-cols-[248px_1fr] print:block">
      <aside className="bg-tinta text-white print:hidden md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between px-5 py-5">
          <Marca claro />
          <button
            className="rounded-md border border-white/30 px-3 py-1.5 text-[14px] md:hidden"
            onClick={() => setMenuAbierto((v) => !v)}
            aria-expanded={menuAbierto}
            aria-controls="menu-principal"
          >
            Menú
          </button>
        </div>

        <nav id="menu-principal" className={`${menuAbierto ? "block" : "hidden"} px-3 pb-4 md:block md:flex-1`}>
          <ul className="flex flex-col gap-1">
            {secciones.map((s) => {
              const actual = pathname === s.href || pathname.startsWith(`${s.href}/`);
              return (
                <li key={s.href}>
                  <Link
                    href={s.href}
                    onClick={() => setMenuAbierto(false)}
                    aria-current={actual ? "page" : undefined}
                    className={`flex items-center justify-between rounded-md px-3 py-2.5 text-[16px] ${
                      actual ? "bg-white font-semibold text-tinta" : "text-white/85 hover:bg-white/10"
                    }`}
                  >
                    {s.nombre}
                    {s.etapa && (
                      <span className={`text-[12px] ${actual ? "text-grafito" : "text-white/50"}`}>Pronto</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className={`${menuAbierto ? "block" : "hidden"} border-t border-white/15 px-5 py-4 md:block`}>
          {perfil.farmacia && (
            <div className="mb-3 flex items-center gap-3">
              <LogoFarmacia farmacia={perfil.farmacia} tamano={36} claro />
              <span className="text-[14px] leading-tight font-semibold">{perfil.farmacia.nombre}</span>
            </div>
          )}
          <p className="text-[15px] font-semibold">{perfil.nombre}</p>
          <p className="text-[13px] text-white/70">
            {NOMBRE_ROL[perfil.rol]}
            {perfil.farmacia ? "" : " de la plataforma"}
          </p>
          <button onClick={salir} className="mt-3 text-[14px] text-white/85 underline underline-offset-4 hover:text-white">
            Cerrar sesión
          </button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-[1040px] px-5 py-8 md:px-10 md:py-10 print:max-w-none print:p-0">
        {perfil.rol === "GERENTE" && perfil.farmacia?.suscripcion.estado === "POR_VENCER" && (
          <div className="mb-6 print:hidden">
            <Aviso tipo="alerta">
              La suscripción de {perfil.farmacia.nombre} vence {cuandoVence(perfil.farmacia.suscripcion.diasRestantes!)},
              el {fechaLarga(perfil.farmacia.suscripcion.venceEl!)}. Pide al administrador que la renueve para no perder
              el acceso.
            </Aviso>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
