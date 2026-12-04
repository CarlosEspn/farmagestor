"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Panel } from "@/components/ui";
import { pantallaInicial, seccionesDe } from "@/lib/navegacion";
import { useSesion } from "@/lib/sesion";

export default function InicioPage() {
  const { perfil } = useSesion();
  const router = useRouter();
  const destino = pantallaInicial(perfil.rol);

  // El admin no tiene Inicio: su primera pantalla es Farmacias.
  useEffect(() => {
    if (destino !== "/inicio") router.replace(destino);
  }, [destino, router]);
  if (destino !== "/inicio") return null;

  const secciones = seccionesDe(perfil.rol).filter((s) => s.href !== "/inicio");
  const primerNombre = perfil.nombre.split(" ")[0];

  return (
    <div>
      <h1 className="text-[30px] leading-tight font-bold text-tinta">Hola, {primerNombre}</h1>
      <p className="mt-1 text-[16px] text-grafito">{perfil.farmacia?.nombre}</p>

      <Panel className="mt-8">
        <ul className="divide-y divide-linea">
          {secciones.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-tinta-suave/50">
                <span>
                  <span className="block text-[17px] font-semibold text-tinta">{s.nombre}</span>
                  <span className="block text-[15px] text-grafito">{s.descripcion}</span>
                </span>
                <span className="shrink-0 text-[13px] text-grafito">
                  {s.etapa ? `En construcción (etapa ${s.etapa})` : "Disponible"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
