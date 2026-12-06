"use client";

import { urlLogo } from "@/lib/api";

/** Logo de la farmacia, o sus iniciales si todavía no tiene. */
export function LogoFarmacia({
  farmacia,
  tamano = 48,
}: {
  farmacia: { id: string; nombre: string; logoVersion: string | null };
  tamano?: number;
}) {
  const estilo = { width: tamano, height: tamano };
  if (farmacia.logoVersion) {
    return (
      <img
        src={urlLogo(farmacia.id, farmacia.logoVersion)}
        alt={`Logo de ${farmacia.nombre}`}
        style={estilo}
        className="shrink-0 rounded-xl bg-white object-contain p-0.5"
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
      className="grid shrink-0 place-items-center rounded-xl bg-tinta-suave font-bold text-tinta"
    >
      {iniciales}
    </span>
  );
}
