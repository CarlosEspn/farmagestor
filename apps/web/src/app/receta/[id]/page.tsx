"use client";

import JsBarcode from "jsbarcode";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { imc } from "@/components/consultorio";
import { api, urlLogo } from "@/lib/api";
import { codigoReceta, edad, instruccion, nombreSexo, type Consulta } from "@/lib/consultorio";
import { fechaDeMomento } from "@/lib/suscripcion";
import { textoError } from "@/lib/use-mensaje";

/**
 * Receta en media carta (horizontal). Se abre en otra pestaña y manda a imprimir sola.
 * Lleva el código de barras del folio para que la caja la cargue al escanearla.
 */
export default function RecetaPage() {
  const { id } = useParams<{ id: string }>();
  const [consulta, setConsulta] = useState<Consulta | null>(null);
  const [error, setError] = useState("");
  const [logoListo, setLogoListo] = useState(false);
  const codigo = useRef<SVGSVGElement>(null);
  const impreso = useRef(false);

  useEffect(() => {
    api<Consulta>(`/consultorio/consultas/${id}`)
      .then(setConsulta)
      .catch((e) => setError(textoError(e, "No se pudo cargar la receta")));
  }, [id]);

  const folio = consulta?.receta?.folio;
  useEffect(() => {
    if (folio === undefined || !codigo.current) return;
    JsBarcode(codigo.current, codigoReceta(folio), {
      format: "CODE128",
      displayValue: false,
      height: 38,
      width: 1.6,
      margin: 0,
    });
  }, [folio]);

  // Espera al logo (si hay) para que salga impreso; si tarda, imprime de todos modos.
  useEffect(() => {
    if (!consulta?.receta || impreso.current) return;
    if (consulta.farmacia.logoVersion && !logoListo) {
      const t = setTimeout(() => setLogoListo(true), 1500);
      return () => clearTimeout(t);
    }
    impreso.current = true;
    const t = setTimeout(() => window.print(), 200);
    return () => clearTimeout(t);
  }, [consulta, logoListo]);

  if (error) return <p className="p-8 text-center text-agotado">{error}</p>;
  if (!consulta) return <p className="p-8 text-center text-grafito">Cargando receta…</p>;
  if (!consulta.receta) return <p className="p-8 text-center text-grafito">Esta consulta no tiene receta.</p>;

  const { farmacia, doctor, paciente, receta } = consulta;
  const version = receta.versiones[0];
  const signos = [
    consulta.pesoKg && `Peso ${Number(consulta.pesoKg)} kg`,
    consulta.tallaCm && `Talla ${consulta.tallaCm} cm`,
    imc(consulta.pesoKg, consulta.tallaCm) && `IMC ${imc(consulta.pesoKg, consulta.tallaCm)}`,
    consulta.temperaturaC && `Temp. ${Number(consulta.temperaturaC)} °C`,
    consulta.presionArterial && `T/A ${consulta.presionArterial}`,
    consulta.frecuenciaCardiaca && `FC ${consulta.frecuenciaCardiaca}`,
    consulta.frecuenciaRespiratoria && `FR ${consulta.frecuenciaRespiratoria}`,
    consulta.saturacionOxigeno && `SpO₂ ${consulta.saturacionOxigeno}%`,
  ].filter(Boolean);

  return (
    <div className="siempre-claro flex min-h-screen flex-col items-center gap-4 bg-papel py-8 print:block print:bg-white print:p-0">
      {/* Margen 0 en la hoja para que el navegador no imprima la fecha ni la dirección de la página; el margen lo da la receta. */}
      <style>{`@page { size: 8.5in 5.5in; margin: 0; }`}</style>

      <div className="no-imprimir flex gap-2">
        <button
          onClick={() => window.print()}
          className="h-10 rounded-xl bg-acento px-4 text-[15px] font-semibold text-sobre-color hover:bg-acento-2"
        >
          Imprimir
        </button>
        <button
          onClick={() => window.close()}
          className="h-10 rounded-xl border border-linea bg-superficie px-4 text-[15px] font-semibold text-tinta"
        >
          Cerrar
        </button>
      </div>

      <article className="flex min-h-[5.5in] w-[8.5in] flex-col bg-superficie px-[0.45in] py-[0.35in] text-[12px] leading-snug text-black shadow-sm print:min-h-0 print:w-full print:box-decoration-clone print:px-[0.45in] print:py-[0.35in] print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b-2 border-tinta pb-2.5">
          <div className="flex items-center gap-3">
            {farmacia.logoVersion && (
              <img
                src={urlLogo(farmacia.id, farmacia.logoVersion)}
                alt=""
                className="h-14 w-auto max-w-[1.3in] object-contain"
                onLoad={() => setLogoListo(true)}
                onError={() => setLogoListo(true)}
              />
            )}
            <div>
              <p className="text-[15px] font-bold text-tinta">{farmacia.nombre}</p>
              {farmacia.direccion && <p>{farmacia.direccion}</p>}
              {farmacia.telefono && <p>Tel. {farmacia.telefono}</p>}
            </div>
          </div>
          <div className="text-right">
            <p className="text-[15px] font-bold text-tinta">Dr(a). {doctor.nombre}</p>
            {doctor.especialidad && <p>{doctor.especialidad}</p>}
            <p>
              Cédula profesional {doctor.cedula}
              {doctor.institucionCedula && `, ${doctor.institucionCedula}`}
            </p>
            {(doctor.domicilioConsultorio || doctor.telefonoConsultorio) && (
              <p>
                {[doctor.domicilioConsultorio, doctor.telefonoConsultorio && `Tel. ${doctor.telefonoConsultorio}`]
                  .filter(Boolean)
                  .join(". ")}
              </p>
            )}
          </div>
        </header>

        <section className="grid grid-cols-[1fr_auto] gap-x-6 border-b border-black/30 py-2">
          <p>
            <span className="text-black/60">Paciente: </span>
            <span className="font-bold">{paciente.nombre}</span>
            {paciente.fechaNacimiento && (
              <>
                <span className="text-black/60">, edad: </span>
                {edad(paciente.fechaNacimiento)}
              </>
            )}
            {paciente.sexo && (
              <>
                <span className="text-black/60">, sexo: </span>
                {nombreSexo(paciente.sexo)}
              </>
            )}
          </p>
          <p className="text-right">
            <span className="text-black/60">Fecha: </span>
            <span className="font-bold">{fechaDeMomento(version.creadoEn)}</span>
          </p>
          {signos.length > 0 && <p className="col-span-2 text-[11px]">{signos.join(", ")}</p>}
          {paciente.alergias && <p className="col-span-2 font-bold">Alergias: {paciente.alergias}</p>}
        </section>

        <section className="flex-1 py-3">
          <p className="mb-1.5 font-serif text-[22px] leading-none font-bold text-tinta italic">Rx</p>
          <ol className="flex flex-col gap-2">
            {version.items.map((item, i) => (
              <li key={i} className="flex gap-2 break-inside-avoid">
                <span className="w-4 shrink-0 font-bold">{i + 1}.</span>
                <div>
                  <p className="text-[13px] font-bold">
                    {item.medicamento}
                    <span className="font-normal">
                      {" "}
                      ({item.cantidad} {item.cantidad === 1 ? "caja" : "cajas"})
                    </span>
                  </p>
                  {instruccion(item) && <p>{instruccion(item)}</p>}
                  {item.indicaciones && <p>{item.indicaciones}</p>}
                </div>
              </li>
            ))}
          </ol>
          {version.indicaciones && (
            <p className="mt-3 whitespace-pre-line break-inside-avoid">
              <span className="font-bold">Indicaciones: </span>
              {version.indicaciones}
            </p>
          )}
        </section>

        <footer className="flex items-end justify-between gap-6 border-t border-black/30 pt-2 break-inside-avoid">
          <div>
            <svg ref={codigo} aria-label={`Código ${codigoReceta(receta.folio)}`} />
            <p className="mt-0.5 text-[11px]">
              Folio {receta.folio}
              {receta.version > 1 && `, versión ${receta.version} (reemplaza a las anteriores)`}
            </p>
          </div>
          <div className="w-[2.6in] text-center">
            <div className="h-10 border-b border-black" />
            <p className="mt-1">Firma del médico</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
