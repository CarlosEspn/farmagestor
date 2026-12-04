"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArmadorReceta,
  AvisoAlergias,
  CamposConsulta,
  cuerpoConsulta,
  cuerpoReceta,
  datosDeConsulta,
  datosPaciente,
  EncabezadoVolver,
  errorReceta,
  estadoRecetado,
  imc,
  nombreParaReceta,
  recetaVacia,
  renglonesDeItems,
  type DatosConsulta,
  type Receta,
} from "@/components/consultorio";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import {
  errorSignos,
  imprimirReceta,
  instruccion,
  posibleAlergia,
  type Consulta,
  type Medicamento,
  type VersionReceta,
} from "@/lib/consultorio";
import { fechaHora } from "@/lib/dinero";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export default function ConsultaPage() {
  return (
    <SoloPara roles={["DOCTOR"]}>
      <Suspense>
        <DetalleConsulta />
      </Suspense>
    </SoloPara>
  );
}

function DetalleConsulta() {
  const { id } = useParams<{ id: string }>();
  const nueva = useSearchParams().get("nueva") === "1";
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useMensaje(8000);
  // Al editar la receta se usa todo el ancho para que quepan los campos.
  const [editandoReceta, setEditandoReceta] = useState(false);

  const cargar = useCallback(async () => {
    try {
      setConsulta(await api<Consulta>(`/consultorio/consultas/${id}`));
    } catch (e) {
      setError(textoError(e, "No se pudo cargar la consulta"));
    }
  }, [id]);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (nueva) setMensaje({ tipo: "ok", texto: "Consulta guardada." });
  }, [nueva, setMensaje]);

  if (error) return <Aviso>{error}</Aviso>;
  if (!consulta) return <p className="text-grafito">Cargando…</p>;

  const { paciente, receta } = consulta;

  return (
    <>
      <EncabezadoVolver
        href="/consultas"
        etiquetaVolver="Volver a las consultas"
        titulo={paciente.nombre}
        descripcion={`Consulta del ${fechaHora(consulta.creadoEn)}, ${consulta.doctor.nombre}`}
        accion={
          receta && (
            <Boton onClick={() => imprimirReceta(consulta.id)} autoFocus={nueva}>
              Imprimir receta
            </Boton>
          )
        }
      />

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>
            {mensaje.texto} {nueva && receta ? "Ya puedes imprimir la receta para el paciente." : ""}
          </Aviso>
        </div>
      )}
      {!consulta.esMia && (
        <div className="mb-4">
          <Aviso tipo="alerta">Esta consulta la dio {consulta.doctor.nombre}. Solo puedes verla; los cambios los hace quien la dio.</Aviso>
        </div>
      )}

      <div className={`grid items-start gap-6 ${editandoReceta ? "" : "xl:grid-cols-[1fr_1.15fr]"}`}>
        <div className="flex flex-col gap-6">
          <Panel className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-semibold text-grafito">Paciente</p>
                <p className="text-[18px] font-bold text-tinta">{paciente.nombre}</p>
                <p className="text-[15px] text-grafito">
                  {[datosPaciente(paciente), paciente.telefono].filter(Boolean).join(", ") || "Sin datos"}
                </p>
              </div>
              <Link href={`/consultas/pacientes/${paciente.id}`} className="text-[15px] font-semibold text-tinta-2 underline underline-offset-4">
                Ver expediente
              </Link>
            </div>
            {paciente.alergias && (
              <div className="mt-3">
                <AvisoAlergias alergias={paciente.alergias} />
              </div>
            )}
          </Panel>
          <NotaMedica consulta={consulta} onGuardada={setConsulta} avisar={setMensaje} />
        </div>

        <div className={`flex flex-col gap-6 ${editandoReceta ? "order-first" : ""}`}>
          <PanelReceta consulta={consulta} onGuardada={setConsulta} avisar={setMensaje} onEditando={setEditandoReceta} />
          {receta && receta.versiones.length > 1 && <VersionesAnteriores versiones={receta.versiones.slice(1)} />}
        </div>
      </div>
    </>
  );
}

type Avisar = (m: { tipo: "ok" | "error"; texto: string }) => void;

function NotaMedica({ consulta, onGuardada, avisar }: { consulta: Consulta; onGuardada: (c: Consulta) => void; avisar: Avisar }) {
  const [editando, setEditando] = useState(false);
  const [datos, setDatos] = useState<DatosConsulta>(() => datosDeConsulta(consulta));
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const problema = errorSignos(datos);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    setError("");
    try {
      onGuardada(await api<Consulta>(`/consultorio/consultas/${consulta.id}`, { method: "PATCH", body: cuerpoConsulta(datos) }));
      setEditando(false);
      avisar({ tipo: "ok", texto: "Nota de la consulta guardada." });
    } catch (err) {
      setError(textoError(err, "No se pudo guardar la nota"));
    } finally {
      setEnviando(false);
    }
  }

  if (editando) {
    return (
      <Panel className="p-5">
        <h2 className="mb-4 text-[18px] font-bold text-tinta">Nota de la consulta</h2>
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <CamposConsulta datos={datos} onChange={setDatos} />
          <Aviso>{error}</Aviso>
          <div className="flex gap-2">
            <Boton type="submit" disabled={enviando}>
              {enviando ? "Guardando…" : "Guardar nota"}
            </Boton>
            <Boton
              type="button"
              variante="secundario"
              onClick={() => {
                setDatos(datosDeConsulta(consulta));
                setEditando(false);
              }}
            >
              Cancelar
            </Boton>
          </div>
        </form>
      </Panel>
    );
  }

  const signos = [
    ["Peso", consulta.pesoKg && `${Number(consulta.pesoKg)} kg`],
    ["Talla", consulta.tallaCm && `${consulta.tallaCm} cm`],
    ["IMC", imc(consulta.pesoKg, consulta.tallaCm)],
    ["Temperatura", consulta.temperaturaC && `${Number(consulta.temperaturaC)} °C`],
    ["Presión", consulta.presionArterial && `${consulta.presionArterial} mmHg`],
    ["Frec. cardiaca", consulta.frecuenciaCardiaca && `${consulta.frecuenciaCardiaca} lpm`],
    ["Frec. respiratoria", consulta.frecuenciaRespiratoria && `${consulta.frecuenciaRespiratoria} rpm`],
    ["Oxigenación", consulta.saturacionOxigeno && `${consulta.saturacionOxigeno} %`],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <Panel className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[18px] font-bold text-tinta">Nota de la consulta</h2>
        {consulta.esMia && (
          <Boton variante="secundario" onClick={() => setEditando(true)}>
            Editar nota
          </Boton>
        )}
      </div>
      <dl className="flex flex-col gap-4 text-[15px]">
        <Dato titulo="Motivo">{consulta.motivo}</Dato>
        {signos.length > 0 && (
          <div>
            <dt className="text-[13px] font-semibold text-grafito">Signos vitales</dt>
            <dd className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
              {signos.map(([t, v]) => (
                <span key={t}>
                  <span className="block text-[12px] text-grafito">{t}</span>
                  <span className="font-semibold text-tinta">{v}</span>
                </span>
              ))}
            </dd>
          </div>
        )}
        <Dato titulo="Exploración física">{consulta.exploracion}</Dato>
        <Dato titulo="Diagnóstico">{consulta.diagnostico}</Dato>
        <Dato titulo="Plan y notas">{consulta.notas}</Dato>
      </dl>
    </Panel>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] font-semibold text-grafito">{titulo}</dt>
      <dd className="mt-0.5 whitespace-pre-line">{children || <span className="text-grafito">Sin anotar</span>}</dd>
    </div>
  );
}

function PanelReceta({
  consulta,
  onGuardada,
  avisar,
  onEditando,
}: {
  consulta: Consulta;
  onGuardada: (c: Consulta) => void;
  avisar: Avisar;
  onEditando: (v: boolean) => void;
}) {
  const { receta } = consulta;
  const [editando, setEditandoLocal] = useState(false);
  const setEditando = (v: boolean) => {
    setEditandoLocal(v);
    onEditando(v);
  };
  const [borrador, setBorrador] = useState<Receta>(recetaVacia);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  function empezar() {
    const actual = receta?.versiones[0];
    setBorrador(
      actual
        ? { indicaciones: actual.indicaciones ?? "", renglones: renglonesDeItems(actual.items, receta!.productosActuales) }
        : recetaVacia,
    );
    setError("");
    setEditando(true);
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const problema = borrador.renglones.length === 0 ? "Agrega al menos un medicamento" : errorReceta(borrador);
    if (problema) {
      setError(problema);
      return;
    }
    setEnviando(true);
    setError("");
    try {
      const nueva = await api<Consulta>(`/consultorio/consultas/${consulta.id}/receta`, {
        method: "PUT",
        body: cuerpoReceta(borrador),
      });
      onGuardada(nueva);
      setEditando(false);
      avisar({
        tipo: "ok",
        texto: receta
          ? `Receta guardada como versión ${nueva.receta!.version}. La anterior queda en el historial.`
          : `Receta folio ${nueva.receta!.folio} guardada.`,
      });
    } catch (err) {
      setError(textoError(err, "No se pudo guardar la receta"));
    } finally {
      setEnviando(false);
    }
  }

  if (editando) {
    return (
      <Panel className="p-5">
        <h2 className="mb-1 text-[18px] font-bold text-tinta">{receta ? `Editar receta folio ${receta.folio}` : "Hacer receta"}</h2>
        {receta && (
          <p className="mb-4 text-[14px] text-grafito">
            Se guardará como versión {receta.version + 1}. La versión {receta.version} no se borra.
          </p>
        )}
        <form onSubmit={guardar} className="flex flex-col gap-4">
          <ArmadorReceta receta={borrador} onChange={setBorrador} alergias={consulta.paciente.alergias} />
          <Aviso>{error}</Aviso>
          <div className="flex gap-2">
            <Boton type="submit" disabled={enviando}>
              {enviando ? "Guardando…" : "Guardar receta"}
            </Boton>
            <Boton type="button" variante="secundario" onClick={() => setEditando(false)}>
              Cancelar
            </Boton>
          </div>
        </form>
      </Panel>
    );
  }

  if (!receta) {
    return (
      <Panel className="p-5">
        <h2 className="text-[18px] font-bold text-tinta">Receta</h2>
        <p className="mt-2 text-[15px] text-grafito">Esta consulta no tiene receta.</p>
        {consulta.esMia && (
          <Boton className="mt-4" onClick={empezar}>
            Hacer receta
          </Boton>
        )}
      </Panel>
    );
  }

  const actual = receta.versiones[0];
  return (
    <Panel className="p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[18px] font-bold text-tinta">Receta folio {receta.folio}</h2>
          <p className="text-[14px] text-grafito">
            {receta.version > 1 ? `Versión ${receta.version}, cambiada el ${fechaHora(actual.creadoEn)}` : `Hecha el ${fechaHora(actual.creadoEn)}`}
          </p>
        </div>
        {consulta.esMia && (
          <Boton variante="secundario" onClick={empezar}>
            Editar receta
          </Boton>
        )}
      </div>

      <ListaMedicamentos
        version={actual}
        productos={receta.productosActuales}
        alergias={consulta.paciente.alergias}
        conExistencia
      />

      <div className="mt-4 border-t border-linea pt-3 text-[14px]">
        {receta.surtida.length > 0 ? (
          <p className="text-existe">
            Surtida en la farmacia:{" "}
            {receta.surtida.map((v) => `venta ${v.folio} (${fechaHora(v.creadoEn)})`).join(", ")}.
          </p>
        ) : (
          <p className="text-grafito">Todavía no se surte en la caja de esta farmacia.</p>
        )}
      </div>
    </Panel>
  );
}

function ListaMedicamentos({
  version,
  productos = [],
  alergias = null,
  conExistencia = false,
}: {
  version: VersionReceta;
  alergias?: string | null;
  productos?: (Medicamento & { activo: boolean })[];
  conExistencia?: boolean;
}) {
  return (
    <>
      <ol className="flex flex-col gap-3">
        {version.items.map((item, i) => {
          const p = productos.find((x) => x.id === item.productoId) ?? null;
          const estado = estadoRecetado(p && p.activo ? p : null, item.cantidad);
          const alergia = posibleAlergia(alergias, p ? nombreParaReceta(p) : item.medicamento);
          return (
            <li key={i} className="flex gap-3">
              <span className="w-5 shrink-0 font-bold text-grafito">{i + 1}.</span>
              <div className="min-w-0">
                <p className="font-semibold text-tinta">
                  {item.medicamento}{" "}
                  <span className="font-normal text-grafito">
                    ({item.cantidad} {item.cantidad === 1 ? "caja" : "cajas"})
                  </span>
                </p>
                {instruccion(item) && <p className="text-[15px]">{instruccion(item)}</p>}
                {item.indicaciones && <p className="text-[15px]">{item.indicaciones}</p>}
                {alergia && <p className="text-[14px] font-semibold text-agotado">Revisa: alergia a {alergia}</p>}
                {conExistencia && (
                  <p className="mt-0.5">
                    <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {version.indicaciones && (
        <p className="mt-3 text-[15px] whitespace-pre-line">
          <span className="font-semibold text-tinta">Indicaciones: </span>
          {version.indicaciones}
        </p>
      )}
    </>
  );
}

function VersionesAnteriores({ versiones }: { versiones: VersionReceta[] }) {
  return (
    <Panel className="p-5">
      <h2 className="text-[16px] font-bold text-tinta">Versiones anteriores</h2>
      <p className="mb-3 text-[14px] text-grafito">Así estaba la receta antes de cada cambio. No se pueden borrar.</p>
      <ul className="flex flex-col gap-2">
        {versiones.map((v) => (
          <li key={v.version}>
            <details className="rounded-md border border-linea">
              <summary className="cursor-pointer px-3 py-2 text-[15px] font-semibold text-tinta">
                Versión {v.version}, {fechaHora(v.creadoEn)}, {v.creadoPor}
              </summary>
              <div className="border-t border-linea px-3 py-3">
                <ListaMedicamentos version={v} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
