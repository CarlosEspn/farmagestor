"use client";

import { SoloPara } from "@/components/permiso";
import { Encabezado, Panel } from "@/components/ui";
import { SECCIONES } from "@/lib/navegacion";

/** Pantalla provisional para los módulos que se programan en etapas siguientes. */
export function EnConstruccion({ href, pendientes }: { href: string; pendientes: string[] }) {
  const seccion = SECCIONES.find((s) => s.href === href)!;
  return (
    <SoloPara roles={seccion.roles}>
      <Encabezado titulo={seccion.nombre} descripcion={seccion.descripcion} />
      <Panel className="p-6">
        <p className="text-[16px] font-semibold text-tinta">Este módulo se programa en la etapa {seccion.etapa}.</p>
        <p className="mt-1 text-[15px] text-grafito">Cuando esté listo vas a poder:</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px]">
          {pendientes.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </Panel>
    </SoloPara>
  );
}
