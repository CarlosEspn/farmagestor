"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { datosPaciente, EnlaceBoton } from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Entrada, Panel } from "@/components/ui";
import type { ConsultaDelDia } from "@/lib/consultorio";
import { hora } from "@/lib/dinero";
import { useSesion } from "@/lib/sesion";
import { fechaLarga, hoy } from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";

export default function ConsultasPage() {
  return (
    <SoloPara roles={["DOCTOR"]}>
      <RegistroDiario />
    </SoloPara>
  );
}

/** Registro diario de pacientes: las consultas que dio el doctor en un día. Se puede imprimir. */
function RegistroDiario() {
  const { perfil } = useSesion();
  const router = useRouter();
  const [dia, setDia] = useState(hoy());
  const { datos, error } = useLista<ConsultaDelDia>(`/consultorio/consultas?dia=${dia}`);
  const conReceta = datos?.filter((c) => c.recetaFolio !== null).length ?? 0;
  const esHoy = dia === hoy();

  return (
    <div className="print:p-[14mm]">
      {/* Sin margen en la hoja para que el navegador no imprima la fecha ni la dirección; el margen lo da este bloque. */}
      <style>{`@media print { @page { size: letter; margin: 0; } }`}</style>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div>
          <h1 className="text-[28px] leading-tight font-bold text-tinta">{esHoy ? "Consultas de hoy" : "Consultas"}</h1>
          <p className="mt-1 text-[15px] text-grafito">Registro diario de pacientes, {fechaLarga(dia)}.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <EnlaceBoton href="/consultas/pacientes">Pacientes</EnlaceBoton>
          <EnlaceBoton href="/consultas/nueva" primario>
            Nueva consulta
          </EnlaceBoton>
        </div>
      </header>

      {/* Encabezado que solo sale al imprimir */}
      <div className="mb-4 hidden print:block">
        <p className="text-[18px] font-bold">Registro diario de pacientes</p>
        <p className="text-[13px]">
          {perfil.farmacia?.nombre}. Médico: {perfil.nombre}. Fecha: {fechaLarga(dia)}.
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <label className="flex items-center gap-2 text-[14px] font-semibold text-tinta">
          Día
          <Entrada type="date" max={hoy()} value={dia} onChange={(e) => e.target.value && setDia(e.target.value)} />
        </label>
        {datos && datos.length > 0 && (
          <div className="flex items-center gap-4">
            <p className="text-[15px] text-grafito">
              {datos.length} {datos.length === 1 ? "consulta" : "consultas"}, {conReceta} con receta
            </p>
            <Boton variante="secundario" onClick={() => window.print()}>
              Imprimir registro
            </Boton>
          </div>
        )}
      </div>

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="px-6 py-10 text-center">
          <p className="text-[16px] font-semibold text-tinta">{esHoy ? "Todavía no hay consultas hoy" : "No hubo consultas este día"}</p>
          {esHoy && (
            <p className="mt-1 text-[15px] text-grafito">Empieza con «Nueva consulta»: ahí buscas al paciente o lo das de alta.</p>
          )}
        </Panel>
      )}

      {datos && datos.length > 0 && (
        <Panel className="overflow-x-auto print:overflow-visible print:border-0">
          <table className="w-full min-w-[720px] text-left text-[15px] print:min-w-0 print:text-[11px]">
            <thead className="encabezado-fijo text-[13px] text-grafito print:text-[10px]">
              <tr>
                <th className="px-4 py-3 font-semibold">Hora</th>
                <th className="px-4 py-3 font-semibold">Paciente</th>
                <th className="px-4 py-3 font-semibold">Motivo</th>
                <th className="px-4 py-3 font-semibold">Diagnóstico</th>
                <th className="px-4 py-3 font-semibold">Receta</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-linea">
              {datos.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => router.push(`/consultas/${c.id}`)}
                  className="cursor-pointer align-top hover:bg-tinta-suave/50"
                >
                  <td className="px-4 py-3 whitespace-nowrap text-grafito">{hora(c.creadoEn)}</td>
                  <td className="px-4 py-3">
                    <Link href={`/consultas/${c.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-tinta">
                      {c.paciente.nombre}
                    </Link>
                    <span className="block text-[13px] text-grafito">{datosPaciente(c.paciente)}</span>
                  </td>
                  <td className="max-w-[24ch] px-4 py-3">{c.motivo}</td>
                  <td className="max-w-[24ch] px-4 py-3">{c.diagnostico ?? <span className="text-grafito">Sin anotar</span>}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {c.recetaFolio !== null ? (
                      <>
                        Folio {c.recetaFolio}
                        {c.recetaVersion! > 1 && <span className="block text-[13px] text-grafito">Versión {c.recetaVersion}</span>}
                      </>
                    ) : (
                      <span className="text-grafito">Sin receta</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      )}
    </div>
  );
}
