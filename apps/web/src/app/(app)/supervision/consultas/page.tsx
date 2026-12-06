"use client";

import Link from "next/link";
import { datosPaciente } from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import {
  AvisoLimite,
  BarraFiltros,
  EncabezadoSupervision,
  momento,
  textoRango,
  useDatosSupervision,
  useEmpleados,
  useFiltros,
  type ConsultaSupervision,
} from "@/components/supervision";
import { Aviso, Etiqueta, Panel } from "@/components/ui";

interface Respuesta {
  desde: string;
  hasta: string;
  consultas: ConsultaSupervision[];
  mas: boolean;
}

export default function ConsultasSupervisionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Consultas />
    </SoloPara>
  );
}

function Consultas() {
  const { filtros, cambiar, consulta } = useFiltros();
  const empleados = useEmpleados();
  const { datos, error } = useDatosSupervision<Respuesta>("/supervision/consultas", consulta);
  const variosDias = !!filtros && filtros.desde !== filtros.hasta;
  // Cuántas dio cada doctor en la lista.
  const porDoctor = Object.values(
    (datos?.consultas ?? []).reduce<Record<string, { nombre: string; n: number }>>((acc, c) => {
      acc[c.doctor.id] ??= { nombre: c.doctor.nombre, n: 0 };
      acc[c.doctor.id].n += 1;
      return acc;
    }, {}),
  );

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision/consultas"
        titulo="Consultas"
        descripcion="A quién atendió cada doctor, a qué hora y si su receta se surtió aquí. Toca una consulta para verla completa."
        filtros={filtros}
      />
      {filtros && (
        <BarraFiltros
          filtros={filtros}
          cambiar={cambiar}
          empleados={empleados}
          roles={["DOCTOR"]}
          etiquetaEmpleado="Doctor"
        />
      )}
      <Aviso>{error}</Aviso>

      {datos && (
        <>
          <p className="mb-3 text-[16px] font-semibold text-tinta first-letter:uppercase">
            {textoRango(datos.desde, datos.hasta)}: {datos.consultas.length}{" "}
            {datos.consultas.length === 1 ? "consulta" : "consultas"}
            {porDoctor.length > 1 && ` (${porDoctor.map((d) => `${d.nombre}: ${d.n}`).join(", ")})`}
          </p>
          {datos.consultas.length === 0 ? (
            <Panel className="px-6 py-10 text-center text-[15px] text-grafito">No hay consultas con estos filtros.</Panel>
          ) : (
            <Panel>
              <ul className="divide-y divide-linea">
                {datos.consultas.map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/supervision/consultas/${c.id}`}
                      className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-5 py-3.5 hover:bg-tinta-suave/40"
                    >
                      <span className="w-24 text-[14px] font-semibold text-grafito">{momento(c.creadoEn, variosDias)}</span>
                      <span className="min-w-0">
                        <span className="block truncate text-[16px] font-semibold text-tinta">{c.paciente.nombre}</span>
                        <span className="block truncate text-[14px] text-grafito">
                          {[datosPaciente(c.paciente), c.motivo].filter(Boolean).join(". ")}
                        </span>
                        <span className="block text-[13px] text-grafito">Lo atendió {c.doctor.nombre}</span>
                      </span>
                      <span className="text-right text-[14px]">
                        {c.recetaFolio ? (
                          <>
                            <span className="block font-semibold text-tinta">Receta {c.recetaFolio}</span>
                            {c.surtida ? (
                              <Etiqueta tono="ok">Surtida aquí</Etiqueta>
                            ) : (
                              <Etiqueta tono="neutro">Sin surtir aquí</Etiqueta>
                            )}
                          </>
                        ) : (
                          <span className="text-grafito">Sin receta</span>
                        )}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <AvisoLimite mas={datos.mas} />
        </>
      )}
    </>
  );
}
