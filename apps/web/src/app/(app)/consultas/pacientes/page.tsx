"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Icono } from "@/components/iconos";
import { datosPaciente, EncabezadoVolver, FormPaciente, usePacientes } from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Entrada, Panel } from "@/components/ui";
import { fechaDeMomento } from "@/lib/suscripcion";

export default function PacientesPage() {
  return (
    <SoloPara roles={["DOCTOR"]}>
      <Pacientes />
    </SoloPara>
  );
}

function Pacientes() {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [nuevo, setNuevo] = useState(false);
  const { lista, error } = usePacientes(texto);

  return (
    <>
      <EncabezadoVolver
        href="/consultas"
        etiquetaVolver="Volver a las consultas"
        titulo="Pacientes"
        descripcion="El expediente de cada paciente con todas sus consultas en esta farmacia."
        accion={
          !nuevo && (
            <Boton onClick={() => setNuevo(true)}>
              <Icono nombre="mas" tamano={18} />
              Paciente nuevo
            </Boton>
          )
        }
      />

      {nuevo && (
        <Panel className="mb-6 max-w-2xl p-6">
          <h2 className="mb-4 text-[20px] font-bold text-tinta">Paciente nuevo</h2>
          <FormPaciente
            nombreInicial={texto}
            onGuardado={(p) => router.push(`/consultas/pacientes/${p.id}`)}
            onCancelar={() => setNuevo(false)}
          />
        </Panel>
      )}

      <Entrada
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        placeholder="Busca por nombre o teléfono"
        aria-label="Buscar paciente"
        className="mb-4 h-11 w-full max-w-xl"
        autoFocus
      />
      <Aviso>{error}</Aviso>

      {lista && lista.length === 0 && (
        <Panel className="px-6 py-8 text-[15px] text-grafito">
          {texto.trim() ? `No hay ningún paciente con «${texto.trim()}».` : "Todavía no hay pacientes registrados."}
        </Panel>
      )}

      {lista && lista.length > 0 && (
        <Panel>
          <ul className="divide-y divide-linea">
            {lista.map((p) => (
              <li key={p.id}>
                <Link
                  href={`/consultas/pacientes/${p.id}`}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-5 py-3 hover:bg-tinta-suave/50"
                >
                  <span className="min-w-0">
                    <span className="block font-semibold text-tinta">{p.nombre}</span>
                    <span className="block text-[14px] text-grafito">
                      {[datosPaciente(p), p.telefono].filter(Boolean).join(", ") || "Sin datos"}
                    </span>
                  </span>
                  <span className="flex flex-col items-end text-[13px]">
                    {p.alergias && <span className="font-semibold text-agotado">Alergias: {p.alergias}</span>}
                    <span className="text-grafito">
                      {p.ultimaConsulta ? `Última consulta: ${fechaDeMomento(p.ultimaConsulta)}` : "Sin consultas"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {lista.length === 50 && (
            <p className="border-t border-linea px-5 py-3 text-[13px] text-grafito">Se muestran los primeros 50. Escribe el nombre para encontrar a los demás.</p>
          )}
        </Panel>
      )}
    </>
  );
}
