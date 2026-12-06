"use client";

import Link from "next/link";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import {
  BarraFiltros,
  Cifra,
  Diferencia,
  EncabezadoSupervision,
  fechaLocal,
  ligaSupervision,
  momento,
  textoRango,
  useDatosSupervision,
  useFiltros,
  type Filtros,
  type Resumen,
  type ResumenCajero,
  type ResumenDoctor,
} from "@/components/supervision";
import { Aviso, Panel } from "@/components/ui";
import { NOMBRE_ROL } from "@/lib/api";
import { pesos } from "@/lib/dinero";

export default function SupervisionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <ResumenEquipo />
    </SoloPara>
  );
}

function ResumenEquipo() {
  const { filtros, cambiar, consulta } = useFiltros();
  const { datos, error } = useDatosSupervision<Resumen>("/supervision/resumen", consulta);
  const variosDias = !!filtros && filtros.desde !== filtros.hasta;

  return (
    <>
      <EncabezadoSupervision
        actual="/supervision"
        titulo="Supervisión"
        descripcion="Todo lo que hizo cada cajero y cada doctor. Es solo para ver: desde aquí no se cambia nada, y nadie puede borrar lo que quedó anotado."
        filtros={filtros}
      />
      {filtros && <BarraFiltros filtros={filtros} cambiar={cambiar} />}
      <Aviso>{error}</Aviso>

      {datos && filtros && (
        <div className="flex flex-col gap-6">
          <p className="text-[16px] font-semibold text-tinta first-letter:uppercase">{textoRango(datos.desde, datos.hasta)}</p>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Cifra
              titulo="Vendido"
              valor={pesos(datos.totales.vendido)}
              detalle={`${datos.totales.ventas} ${datos.totales.ventas === 1 ? "venta cobrada" : "ventas cobradas"}`}
            />
            <Cifra
              titulo="Ventas canceladas"
              valor={datos.totales.canceladas}
              detalle={datos.totales.canceladas > 0 ? `${pesos(datos.totales.montoCancelado)} en total` : "Ninguna"}
              tono={datos.totales.canceladas > 0 ? "peligro" : "neutro"}
            />
            <Cifra
              titulo="Quitado antes de cobrar"
              valor={datos.totales.quitados}
              detalle={
                datos.totales.quitados > 0
                  ? `${pesos(datos.totales.montoQuitado)} que se sacaron de ventas sin cobrar`
                  : "Nadie quitó productos de una venta"
              }
              tono={datos.totales.quitados > 0 ? "alerta" : "neutro"}
            />
            <Cifra titulo="Consultas" valor={datos.totales.consultas} detalle={`${datos.doctores.length} ${datos.doctores.length === 1 ? "doctor" : "doctores"}`} />
          </div>

          <section>
            <h2 className="mb-3 text-[20px] font-bold text-tinta">Caja</h2>
            {datos.cajeros.length === 0 ? (
              <Panel className="px-6 py-8 text-center text-[15px] text-grafito">Nadie abrió caja ni vendió en esos días.</Panel>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {datos.cajeros.map((c) => (
                  <TarjetaCajero key={c.id} c={c} filtros={filtros} variosDias={variosDias} />
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="mb-3 text-[20px] font-bold text-tinta">Consultorio</h2>
            {datos.doctores.length === 0 ? (
              <Panel className="px-6 py-8 text-center text-[15px] text-grafito">No hubo consultas en esos días.</Panel>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {datos.doctores.map((d) => (
                  <TarjetaDoctor key={d.id} d={d} filtros={filtros} variosDias={variosDias} />
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}

const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

function Persona({ nombre, detalle }: { nombre: string; detalle: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-tinta-suave text-[15px] font-bold text-acento">
        {iniciales(nombre)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-[17px] font-bold text-tinta">{nombre}</span>
        <span className="block text-[14px] text-grafito">{detalle}</span>
      </span>
    </div>
  );
}

function TarjetaCajero({ c, filtros, variosDias }: { c: ResumenCajero; filtros: Filtros; variosDias: boolean }) {
  const horario =
    c.primera && c.ultima
      ? momento(c.primera, variosDias) === momento(c.ultima, variosDias)
        ? `Vendió a las ${momento(c.primera, variosDias)}`
        : `Vendió de ${momento(c.primera, variosDias)} a ${momento(c.ultima, variosDias)}`
      : "Sin ventas cobradas";
  // Si el turno empezó otro día (por ejemplo, ayer y no lo cerraron), se dice qué día.
  const cuando = (iso: string) => momento(iso, variosDias || fechaLocal(iso) !== filtros.desde);
  return (
    <article className="vidrio flex flex-col gap-4 rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Persona nombre={c.nombre} detalle={`${NOMBRE_ROL[c.rol]}. ${horario}`} />
        <span className="text-right">
          <span className="block font-titulo text-[28px] leading-none font-bold tracking-[-0.02em] text-tinta">{pesos(c.vendido)}</span>
          <span className="text-[13px] text-grafito">
            {c.ventas} {c.ventas === 1 ? "venta" : "ventas"}
          </span>
        </span>
      </div>

      <dl className="grid grid-cols-3 gap-2 text-[14px]">
        {(
          [
            ["Efectivo", c.efectivo],
            ["Tarjeta", c.tarjeta],
            ["Transferencia", c.transferencia],
          ] as const
        ).map(([t, v]) => (
          <div key={t} className="rounded-xl bg-tinta-suave/60 px-3 py-2">
            <dt className="text-[12px] text-grafito">{t}</dt>
            <dd className="font-semibold text-tinta">{pesos(v)}</dd>
          </div>
        ))}
      </dl>

      <ul className="flex flex-col gap-1.5 text-[14px]">
        {c.canceladas > 0 && (
          <li className="flex items-center gap-2 font-semibold text-agotado">
            <Icono nombre="alerta" tamano={16} />
            {c.canceladas} {c.canceladas === 1 ? "venta cancelada" : "ventas canceladas"} ({pesos(c.montoCancelado)})
          </li>
        )}
        {c.quitados > 0 && (
          <li className="flex items-center gap-2 font-semibold text-alerta">
            <Icono nombre="alerta" tamano={16} />
            Quitó productos {c.quitados} {c.quitados === 1 ? "vez" : "veces"} antes de cobrar ({pesos(c.montoQuitado)})
          </li>
        )}
        {c.turnos.map((t) => (
          <li key={t.id} className="flex flex-wrap items-center gap-x-2 text-grafito">
            <Icono nombre="reloj" tamano={16} />
            Turno: abrió {cuando(t.abiertoEn)}
            {t.cerradoEn ? `, cerró ${cuando(t.cerradoEn)}` : ", sigue abierto"}
            {t.diferencia !== null && <Diferencia valor={t.diferencia} />}
          </li>
        ))}
      </ul>

      <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 border-t border-linea pt-3 text-[14px] font-bold">
        <Link href={ligaSupervision("/supervision/ventas", filtros, c.id)} className="text-acento hover:underline">
          Ver sus ventas
        </Link>
        <Link href={ligaSupervision("/supervision/cortes", filtros, c.id)} className="text-acento hover:underline">
          Sus cortes
        </Link>
        <Link href={ligaSupervision("/supervision/historial", filtros, c.id)} className="text-acento hover:underline">
          Todo lo que hizo
        </Link>
      </div>
    </article>
  );
}

function TarjetaDoctor({ d, filtros, variosDias }: { d: ResumenDoctor; filtros: Filtros; variosDias: boolean }) {
  const horario =
    momento(d.primera, variosDias) === momento(d.ultima, variosDias)
      ? `Consulta a las ${momento(d.primera, variosDias)}`
      : `Consultó de ${momento(d.primera, variosDias)} a ${momento(d.ultima, variosDias)}`;
  return (
    <article className="vidrio flex flex-col gap-4 rounded-3xl p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <Persona nombre={d.nombre} detalle={`Doctor. ${horario}`} />
        <span className="text-right">
          <span className="block font-titulo text-[28px] leading-none font-bold tracking-[-0.02em] text-tinta">{d.consultas}</span>
          <span className="text-[13px] text-grafito">{d.consultas === 1 ? "consulta" : "consultas"}</span>
        </span>
      </div>
      <dl className="grid grid-cols-3 gap-2 text-[14px]">
        {(
          [
            ["Pacientes", d.pacientes],
            ["Recetas", d.recetas],
            ["Surtidas aquí", d.surtidas],
          ] as const
        ).map(([t, v]) => (
          <div key={t} className="rounded-xl bg-tinta-suave/60 px-3 py-2">
            <dt className="text-[12px] text-grafito">{t}</dt>
            <dd className="font-semibold text-tinta">{v}</dd>
          </div>
        ))}
      </dl>
      {d.recetas > d.surtidas && (
        <p className="text-[14px] text-grafito">
          {d.recetas - d.surtidas} {d.recetas - d.surtidas === 1 ? "receta no se surtió" : "recetas no se surtieron"} en la farmacia.
        </p>
      )}
      <div className="mt-auto flex flex-wrap gap-x-5 gap-y-2 border-t border-linea pt-3 text-[14px] font-bold">
        <Link href={ligaSupervision("/supervision/consultas", filtros, d.id)} className="text-acento hover:underline">
          Ver sus consultas
        </Link>
        <Link href={ligaSupervision("/supervision/historial", filtros, d.id)} className="text-acento hover:underline">
          Todo lo que hizo
        </Link>
      </div>
    </article>
  );
}
