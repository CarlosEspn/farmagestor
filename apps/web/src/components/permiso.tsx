"use client";

import type { Rol } from "@/lib/api";
import { useSesion } from "@/lib/sesion";

/** Muestra la pantalla solo a los roles indicados. El servidor también lo revisa. */
export function SoloPara({ roles, children }: { roles: Rol[]; children: React.ReactNode }) {
  const { perfil } = useSesion();
  if (!roles.includes(perfil.rol)) {
    return (
      <div className="py-16">
        <h1 className="text-[24px] font-bold text-tinta">Esta sección no es para tu rol</h1>
        <p className="mt-2 text-grafito">Usa el menú de la izquierda para ir a lo que te toca.</p>
      </div>
    );
  }
  return <>{children}</>;
}
