"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import {
  ArmadorReceta,
  AvisoAlergias,
  CamposConsulta,
  consultaVacia,
  cuerpoConsulta,
  cuerpoReceta,
  datosPaciente,
  EncabezadoVolver,
  errorReceta,
  FormPaciente,
  recetaVacia,
  usePacientes,
  type DatosConsulta,
  type Receta,
} from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Entrada, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { errorSignos, type Paciente } from "@/lib/consultorio";
import { fechaDeMomento } from "@/lib/suscripcion";
import { textoError } from "@/lib/use-mensaje";

export default function NuevaConsultaPage() {
  return (
    <SoloPara roles={["DOCTOR"]}>
      <Suspense>
        <NuevaConsulta />
      </Suspense>
    </SoloPara>
  );
}

function NuevaConsulta() {
  const router = useRouter();
  const parametros = useSearchParams();
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [datos, setDatos] = useState<DatosConsulta>(consultaVacia);
  const [receta, setReceta] = useState<Receta>(recetaVacia);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  // Si viene de la ficha del paciente, ya trae quién es.
  const pacienteId = parametros.get("paciente");
  useEffect(() => {
    if (!pacienteId) return;
    api<Paciente>(`/consultorio/pacientes/${pacienteId}`)
      .then(setPaciente)
      .catch((e) => setError(textoError(e, "No se pudo cargar el paciente")));
  }, [pacienteId]);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!paciente) return;
    const problema = errorSignos(datos) || errorReceta(receta);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/consultorio/consultas", {
        method: "POST",
        body: {
          pacienteId: paciente.id,
          ...cuerpoConsulta(datos),
          receta: receta.renglones.length > 0 ? cuerpoReceta(receta) : null,
        },
      });
      router.push(`/consultas/${id}?nueva=1`);
    } catch (err) {
      setError(textoError(err, "No se pudo guardar la consulta"));
      setEnviando(false);
    }
  }

  return (
    <>
      <EncabezadoVolver href="/consultas" etiquetaVolver="Volver a las consultas" titulo="Nueva consulta" />

      {!paciente ? (
        <ElegirPaciente onElegido={setPaciente} />
      ) : (
        <form onSubmit={guardar} className="grid items-start gap-6 2xl:grid-cols-[1fr_1.15fr]">
          <div className="flex flex-col gap-6">
            <Panel className="p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-semibold text-grafito">Paciente</p>
                  <p className="text-[20px] font-bold text-tinta">{paciente.nombre}</p>
                  <p className="text-[15px] text-grafito">{datosPaciente(paciente) || "Sin edad ni sexo registrados"}</p>
                </div>
                {!pacienteId && (
                  <Boton type="button" variante="secundario" onClick={() => setPaciente(null)}>
                    Cambiar paciente
                  </Boton>
                )}
              </div>
              {paciente.notas && <p className="mt-3 text-[14px] text-grafito">Antecedentes: {paciente.notas}</p>}
              {paciente.alergias && (
                <div className="mt-3">
                  <AvisoAlergias alergias={paciente.alergias} />
                </div>
              )}
            </Panel>
            <Panel className="p-5">
              <h2 className="mb-4 text-[18px] font-bold text-tinta">Nota de la consulta</h2>
              <CamposConsulta datos={datos} onChange={setDatos} />
            </Panel>
          </div>

          <div className="flex flex-col gap-4">
            <Panel className="p-5">
              <h2 className="mb-4 text-[18px] font-bold text-tinta">Receta</h2>
              <ArmadorReceta receta={receta} onChange={setReceta} alergias={paciente.alergias} />
            </Panel>
            <Aviso>{error}</Aviso>
            <Boton type="submit" disabled={enviando} className="h-12 text-[16px]">
              {enviando ? "Guardando…" : receta.renglones.length > 0 ? "Guardar consulta y receta" : "Guardar consulta sin receta"}
            </Boton>
          </div>
        </form>
      )}
      {!paciente && error && <Aviso>{error}</Aviso>}
    </>
  );
}

/** Primero se busca al paciente; si no existe, se da de alta ahí mismo. */
function ElegirPaciente({ onElegido }: { onElegido: (p: Paciente) => void }) {
  const [texto, setTexto] = useState("");
  const [nuevo, setNuevo] = useState(false);
  const { lista, error } = usePacientes(texto);
  const [cargando, setCargando] = useState("");

  async function elegir(id: string) {
    setCargando(id);
    try {
      onElegido(await api<Paciente>(`/consultorio/pacientes/${id}`));
    } finally {
      setCargando("");
    }
  }

  if (nuevo) {
    return (
      <Panel className="max-w-2xl p-6">
        <h2 className="mb-4 text-[20px] font-bold text-tinta">Paciente nuevo</h2>
        <FormPaciente nombreInicial={texto} onGuardado={onElegido} onCancelar={() => setNuevo(false)} />
      </Panel>
    );
  }

  return (
    <div className="max-w-2xl">
      <label htmlFor="buscar-paciente" className="mb-1.5 block text-[14px] font-semibold text-tinta">
        ¿A quién vas a atender?
      </label>
      <div className="flex flex-wrap gap-2">
        <Entrada
          id="buscar-paciente"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="Nombre o teléfono del paciente"
          autoFocus
          autoComplete="off"
          className="h-12 min-w-0 flex-1 text-[17px]"
        />
        <Boton type="button" variante="secundario" onClick={() => setNuevo(true)} className="h-12">
          Paciente nuevo
        </Boton>
      </div>
      <Aviso>{error}</Aviso>

      {lista && (
        <Panel className="mt-4">
          {lista.length === 0 ? (
            <div className="px-5 py-6 text-[15px] text-grafito">
              {texto.trim() ? (
                <>
                  No hay ningún paciente con «{texto.trim()}».{" "}
                  <button type="button" onClick={() => setNuevo(true)} className="font-semibold text-tinta-2 underline underline-offset-4">
                    Darlo de alta
                  </button>
                </>
              ) : (
                "Todavía no hay pacientes. Da de alta al primero con «Paciente nuevo»."
              )}
            </div>
          ) : (
            <ul className="divide-y divide-linea">
              {lista.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => elegir(p.id)}
                    disabled={!!cargando}
                    className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-tinta-suave/50"
                  >
                    <span className="min-w-0">
                      <span className="block font-semibold text-tinta">{p.nombre}</span>
                      <span className="block text-[14px] text-grafito">
                        {[datosPaciente(p), p.telefono].filter(Boolean).join(", ") || "Sin datos"}
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[13px] text-grafito">
                      {cargando === p.id
                        ? "Abriendo…"
                        : p.ultimaConsulta
                          ? `Última consulta: ${fechaDeMomento(p.ultimaConsulta)}`
                          : "Sin consultas"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      )}
    </div>
  );
}
