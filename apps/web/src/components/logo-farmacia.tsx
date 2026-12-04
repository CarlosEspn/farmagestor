"use client";

import { urlLogo } from "@/lib/api";

/** Logo de la farmacia, o sus iniciales si todavía no tiene. */
export function LogoFarmacia({
  farmacia,
  tamano = 48,
  claro = false,
}: {
  farmacia: { id: string; nombre: string; logoVersion: string | null };
  tamano?: number;
  claro?: boolean;
}) {
  const estilo = { width: tamano, height: tamano };
  if (farmacia.logoVersion) {
    return (
      <img
        src={urlLogo(farmacia.id, farmacia.logoVersion)}
        alt={`Logo de ${farmacia.nombre}`}
        style={estilo}
        className="shrink-0 rounded-md bg-white object-contain p-0.5"
      />
    );
  }
  const iniciales = farmacia.nombre
    .replace(/^farmacias?\s+/i, "")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
  return (
    <span
      aria-hidden
      style={{ ...estilo, fontSize: tamano * 0.38 }}
      className={`grid shrink-0 place-items-center rounded-md font-bold ${
        claro ? "bg-white/15 text-white" : "bg-tinta-suave text-tinta"
      }`}
    >
      {iniciales}
    </span>
  );
}
