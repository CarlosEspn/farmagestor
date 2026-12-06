"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Panel } from "@/components/ui";
import { api } from "@/lib/api";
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

      {perfil.rol === "GERENTE" && <AvisoCaducidades />}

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

interface ResumenCaducidades {
  caducados: number;
  piezasCaducadas: number;
  porCaducar: number;
}

/** Aviso para el gerente si hay algo caducado o que caduca en los próximos 3 meses. */
function AvisoCaducidades() {
  const [r, setR] = useState<ResumenCaducidades | null>(null);
  useEffect(() => {
    api<ResumenCaducidades>("/productos/caducidades/resumen")
      .then(setR)
      .catch(() => {});
  }, []);
  if (!r || (r.caducados === 0 && r.porCaducar === 0)) return null;
  const partes = [
    r.caducados > 0 &&
      `${r.piezasCaducadas} ${r.piezasCaducadas === 1 ? "pieza caducada" : "piezas caducadas"} que hay que sacar`,
    r.porCaducar > 0 && `${r.porCaducar} ${r.porCaducar === 1 ? "lote caduca" : "lotes caducan"} en los próximos 3 meses`,
  ].filter(Boolean);
  return (
    <Link
      href="/inventario/caducidades"
      className={`mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[10px] border px-5 py-4 ${
        r.caducados > 0 ? "border-agotado/30 bg-agotado/5" : "border-minimo/40 bg-minimo/10"
      }`}
    >
      <span className={`text-[16px] font-semibold ${r.caducados > 0 ? "text-agotado" : "text-[#6b4409]"}`}>
        Tienes {partes.join(" y ")}.
      </span>
      <span className="text-[15px] font-semibold text-tinta underline underline-offset-4">Ver por caducar</span>
    </Link>
  );
}
