"use client";

import { SoloPara } from "@/components/permiso";
import {
  BarraFiltros,
  Diferencia,
  EncabezadoSupervision,
  momento,
  textoRango,
  useDatosSupervision,
  useEmpleados,
  useFiltros,
  type TurnoSupervision,
} from "@/components/supervision";
import { Aviso, Etiqueta, Panel } from "@/components/ui";
import { pesos } from "@/lib/dinero";

interface Respuesta {
  desde: string;
  hasta: string;
  turnos: TurnoSupervision[];
}

export default function CortesSupervisionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Cortes />
    </SoloPara>
  );
}

function Cortes() {
  const { filtros, cambiar, consulta } = useFiltros();
  const empleados = useEmpleados();
  const { datos, error } = useDatosSupervision<Respuesta>("/supervision/cortes", consulta);

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision/cortes"
        titulo="Cortes de caja"
        descripcion="Cada turno: a qué hora abrió y cerró, cuánto vendió, cuánto efectivo debía haber y cuánto contó el cajero, y si la terminal cuadró con lo cobrado con tarjeta."
        filtros={filtros}
      />
      {filtros && <BarraFiltros filtros={filtros} cambiar={cambiar} empleados={empleados} roles={["GERENTE", "CAJERO"]} />}
      <Aviso>{error}</Aviso>

      {datos && (
        <>
          <p className="mb-3 text-[16px] font-semibold text-tinta first-letter:uppercase">{textoRango(datos.desde, datos.hasta)}</p>
          {datos.turnos.length === 0 ? (
            <Panel className="px-6 py-10 text-center text-[15px] text-grafito">Nadie abrió caja en esos días.</Panel>
          ) : (
            <div className="flex flex-col gap-4">
              {datos.turnos.map((t) => (
                <Panel key={t.id} className="flex flex-col gap-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-[17px] font-bold text-tinta">{t.cajero}</p>
                      <p className="text-[14px] text-grafito">
                        Abrió {momento(t.abiertoEn, true)} con {pesos(t.fondoInicial)} de fondo
                        {t.cerradoEn ? `. Cerró ${momento(t.cerradoEn, true)}` : ""}
                      </p>
                    </div>
                    {t.cerradoEn ? (
                      t.diferencia !== null && <Diferencia valor={t.diferencia} />
                    ) : (
                      <Etiqueta tono="ok">Sigue abierto</Etiqueta>
                    )}
                  </div>
                  <dl className="grid grid-cols-2 gap-2 text-[14px] sm:grid-cols-3 lg:grid-cols-6">
                    {(
                      [
                        ["Ventas", String(t.ventas)],
                        ["Vendido", pesos(t.totalVendido)],
                        ["Efectivo", pesos(t.efectivo)],
                        ["Tarjeta", pesos(t.tarjeta)],
                        ["Transferencia", pesos(t.transferencia)],
                        [t.cerradoEn ? "Debía haber en efectivo" : "Debe haber en efectivo", pesos(t.efectivoEsperado)],
                      ] as const
                    ).map(([titulo, valor]) => (
                      <div key={titulo} className="rounded-xl bg-tinta-suave/60 px-3 py-2">
                        <dt className="text-[12px] text-grafito">{titulo}</dt>
                        <dd className="font-semibold text-tinta">{valor}</dd>
                      </div>
                    ))}
                  </dl>
                  {t.cerradoEn && t.efectivoContado !== null && (
                    <p className="text-[15px]">
                      Contó <b className="text-tinta">{pesos(t.efectivoContado)}</b> en efectivo.
                      {t.nota && <span className="text-grafito"> Nota: {t.nota}</span>}
                    </p>
                  )}
                  {t.tarjetaTerminal !== null && t.diferenciaTarjeta !== null && (
                    <p className={`text-[15px] ${Number(t.diferenciaTarjeta) === 0 ? "text-texto" : "font-semibold text-agotado"}`}>
                      La terminal dijo <b>{pesos(t.tarjetaTerminal)}</b> con tarjeta
                      {Number(t.diferenciaTarjeta) === 0
                        ? ": cuadró con la app."
                        : `: ${pesos(Math.abs(Number(t.diferenciaTarjeta)))} ${Number(t.diferenciaTarjeta) > 0 ? "más" : "menos"} de lo que se cobró con tarjeta en la app.`}
                    </p>
                  )}
                </Panel>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
