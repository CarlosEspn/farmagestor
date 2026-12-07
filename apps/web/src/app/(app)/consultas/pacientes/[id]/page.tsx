"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Icono } from "@/components/iconos";
import { AvisoAlergias, datosPaciente, EncabezadoVolver, EnlaceBoton, FormPaciente } from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { nombreSexo, type FichaPaciente } from "@/lib/consultorio";
import { fechaHora } from "@/lib/dinero";
import { fechaLarga } from "@/lib/suscripcion";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export default function FichaPacientePage() {
  return (
    <SoloPara roles={["DOCTOR"]}>
      <Ficha />
    </SoloPara>
  );
}

function Ficha() {
  const { id } = useParams<{ id: string }>();
  const [ficha, setFicha] = useState<FichaPaciente | null>(null);
  const [error, setError] = useState("");
  const [editando, setEditando] = useState(false);
  const [mensaje, setMensaje] = useMensaje();

  const cargar = useCallback(async () => {
    try {
      setFicha(await api<FichaPaciente>(`/consultorio/pacientes/${id}`));
    } catch (e) {
      setError(textoError(e, "No se pudo cargar el paciente"));
    }
  }, [id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  if (error) return <Aviso>{error}</Aviso>;
  if (!ficha) return <p className="text-grafito">Cargando…</p>;

  return (
    <>
      <EncabezadoVolver
        href="/consultas/pacientes"
        etiquetaVolver="Volver a los pacientes"
        titulo={ficha.nombre}
        descripcion={datosPaciente(ficha) || "Sin edad ni sexo registrados"}
        accion={
          <EnlaceBoton href={`/consultas/nueva?paciente=${ficha.id}`} primario>
            <Icono nombre="mas" tamano={18} />
            Nueva consulta
          </EnlaceBoton>
        }
      />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,380px)_1fr]">
        <Panel className="p-5">
          {editando ? (
            <FormPaciente
              paciente={ficha}
              onGuardado={(p) => {
                setFicha((f) => (f ? { ...f, ...p } : f));
                setEditando(false);
                setMensaje({ tipo: "ok", texto: "Datos del paciente guardados." });
              }}
              onCancelar={() => setEditando(false)}
            />
          ) : (
            <>
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="text-[18px] font-bold text-tinta">Datos</h2>
                <Boton variante="secundario" onClick={() => setEditando(true)}>
                  Editar datos
                </Boton>
              </div>
              <AvisoAlergias alergias={ficha.alergias} />
              <dl className="mt-3 flex flex-col gap-3 text-[15px]">
                <Dato titulo="Sexo">{nombreSexo(ficha.sexo)}</Dato>
                <Dato titulo="Fecha de nacimiento">{ficha.fechaNacimiento && fechaLarga(ficha.fechaNacimiento)}</Dato>
                <Dato titulo="Teléfono">{ficha.telefono}</Dato>
                <Dato titulo="Domicilio">{ficha.domicilio}</Dato>
                {!ficha.alergias && <Dato titulo="Alergias">Ninguna registrada</Dato>}
                <Dato titulo="Antecedentes y notas">{ficha.notas}</Dato>
              </dl>
            </>
          )}
        </Panel>

        <Panel>
          <h2 className="border-b border-linea px-5 py-4 text-[18px] font-bold text-tinta">
            Consultas <span className="font-normal text-grafito">({ficha.consultas.length})</span>
          </h2>
          {ficha.consultas.length === 0 ? (
            <p className="px-5 py-6 text-[15px] text-grafito">Todavía no tiene consultas.</p>
          ) : (
            <ul className="divide-y divide-linea">
              {ficha.consultas.map((c) => (
                <li key={c.id}>
                  <Link href={`/consultas/${c.id}`} className="block px-5 py-3 hover:bg-tinta-suave/50">
                    <span className="flex flex-wrap justify-between gap-x-4 text-[14px] text-grafito">
                      <span>
                        {fechaHora(c.creadoEn)}, {c.doctor}
                      </span>
                      <span>{c.recetaFolio !== null ? `Receta folio ${c.recetaFolio}` : "Sin receta"}</span>
                    </span>
                    <span className="mt-0.5 block font-semibold text-tinta">{c.motivo}</span>
                    {c.diagnostico && <span className="block text-[15px]">Diagnóstico: {c.diagnostico}</span>}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] font-semibold text-grafito">{titulo}</dt>
      <dd className="whitespace-pre-line">{children || <span className="text-grafito">Sin anotar</span>}</dd>
    </div>
  );
}
