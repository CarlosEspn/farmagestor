"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  AvisoAlergias,
  datosPaciente,
  EncabezadoVolver,
  ListaMedicamentos,
  VersionesAnteriores,
  VistaNotaConsulta,
} from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import type { Consulta } from "@/lib/consultorio";
import { fechaHora } from "@/lib/dinero";
import { textoError } from "@/lib/use-mensaje";

export default function ConsultaSupervisionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <DetalleSoloLectura />
    </SoloPara>
  );
}

/** La consulta tal como la dejó el doctor. El gerente solo la ve; abrirla queda en el historial. */
function DetalleSoloLectura() {
  const { id } = useParams<{ id: string }>();
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Consulta>(`/supervision/consultas/${id}`)
      .then(setConsulta)
      .catch((e) => setError(textoError(e, "No se pudo cargar la consulta")));
  }, [id]);

  const volver = (
    <EncabezadoVolver
      href="/supervision/consultas"
      etiquetaVolver="Volver a las consultas"
      titulo={consulta?.paciente.nombre ?? "Consulta"}
      descripcion={consulta ? `Consulta del ${fechaHora(consulta.creadoEn)}, la dio ${consulta.doctor.nombre}` : undefined}
    />
  );

  if (error) {
    return (
      <>
        {volver}
        <Aviso>{error}</Aviso>
      </>
    );
  }
  if (!consulta) return <p className="text-grafito">Cargando…</p>;
  const receta = consulta.receta;

  return (
    <>
      {volver}
      <p className="mb-5 rounded-2xl border border-linea bg-tinta-suave/60 px-4 py-3 text-[14px] text-tinta">
        Solo para ver: los cambios los hace el doctor. Que abriste esta consulta queda anotado en el historial.
      </p>
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <div className="flex flex-col gap-5">
          <Panel className="p-5">
            <p className="text-[13px] font-semibold text-grafito">Paciente</p>
            <p className="text-[18px] font-bold text-tinta">{consulta.paciente.nombre}</p>
            <p className="text-[15px] text-grafito">
              {[datosPaciente(consulta.paciente), consulta.paciente.telefono].filter(Boolean).join(", ")}
            </p>
            <div className="mt-3">
              <AvisoAlergias alergias={consulta.paciente.alergias} />
            </div>
          </Panel>
          <VistaNotaConsulta consulta={consulta} />
        </div>
        <div className="flex flex-col gap-5">
          <Panel className="p-5">
            {receta ? (
              <>
                <h2 className="text-[18px] font-bold text-tinta">Receta folio {receta.folio}</h2>
                <p className="mb-4 text-[14px] text-grafito">
                  {receta.version > 1 ? `Versión ${receta.version}, cambiada el ${fechaHora(receta.actualizadaEn)}` : `Hecha el ${fechaHora(receta.creadaEn)}`}
                </p>
                <ListaMedicamentos version={receta.versiones[0]} alergias={consulta.paciente.alergias} />
                <p className={`mt-4 border-t border-linea pt-3 text-[14px] ${receta.surtida.length ? "text-existe" : "text-grafito"}`}>
                  {receta.surtida.length
                    ? `Surtida en la farmacia: ${receta.surtida.map((s) => `venta ${s.folio} (${fechaHora(s.creadoEn)})`).join(", ")}.`
                    : "Todavía no se surte en la farmacia."}
                </p>
                {receta.surtida.length > 0 && (
                  <Link href="/supervision/ventas" className="mt-1 inline-block text-[14px] font-bold text-acento hover:underline">
                    Ver las ventas
                  </Link>
                )}
              </>
            ) : (
              <p className="text-[15px] text-grafito">En esta consulta no se hizo receta.</p>
            )}
          </Panel>
          {receta && receta.versiones.length > 1 && <VersionesAnteriores versiones={receta.versiones.slice(1)} />}
        </div>
      </div>
    </>
  );
}
