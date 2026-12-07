"use client";

import { useEffect, useState } from "react";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, claseOpcion, Encabezado, Entrada, GrupoOpciones, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { ponerAjustes, useAjustes, type Ajustes, type Pedir } from "@/lib/configuracion";
import { pesos } from "@/lib/dinero";
import { actualizarContadores } from "@/lib/navegacion";
import { ponerTicketAutomatico, useTicketAutomatico } from "@/lib/ticket-automatico";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export default function ConfiguracionPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Configuracion />
    </SoloPara>
  );
}

/** Lo que se edita en pantalla: el fondo y el mensaje como texto. */
type Forma = Omit<Ajustes, "fondoSugerido" | "pieTicket"> & { fondoSugerido: string; pieTicket: string };

const aForma = (a: Ajustes): Forma => ({
  ...a,
  fondoSugerido: a.fondoSugerido === null ? "" : String(a.fondoSugerido),
  pieTicket: a.pieTicket ?? "",
});

const deForma = (f: Forma): Ajustes => ({
  ...f,
  fondoSugerido: f.fondoSugerido.trim() === "" ? null : Number(f.fondoSugerido),
  pieTicket: f.pieTicket.trim() === "" ? null : f.pieTicket.trim(),
});

const PEDIR: { valor: Pedir; nombre: string }[] = [
  { valor: "NO", nombre: "No pedir" },
  { valor: "OPCIONAL", nombre: "Opcional" },
  { valor: "OBLIGATORIO", nombre: "Obligatorio" },
];

function Configuracion() {
  const { ajustes, cargada } = useAjustes();
  const [forma, setForma] = useState<Forma | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useMensaje(6000);

  // La forma empieza con lo guardado en cuanto llega.
  useEffect(() => {
    if (cargada && forma === null) setForma(aForma(ajustes));
  }, [cargada, ajustes, forma]);

  if (!forma) return <p className="text-[15px] text-grafito">Cargando la configuración…</p>;

  const nuevos = deForma(forma);
  const cambiados = (Object.keys(nuevos) as (keyof Ajustes)[]).filter((k) => JSON.stringify(nuevos[k]) !== JSON.stringify(ajustes[k]));
  const fondoInvalido = forma.fondoSugerido.trim() !== "" && !(Number(forma.fondoSugerido) >= 0);
  const sinFormas = !forma.formasPago.efectivo && !forma.formasPago.tarjeta && !forma.formasPago.transferencia;
  const cambiar = (c: Partial<Forma>) => setForma((f) => (f ? { ...f, ...c } : f));

  async function guardar() {
    setGuardando(true);
    try {
      const cuerpo = Object.fromEntries(cambiados.map((k) => [k, nuevos[k]]));
      const guardados = await api<Ajustes>("/configuracion", { method: "PATCH", body: cuerpo });
      ponerAjustes(guardados);
      setForma(aForma(guardados));
      actualizarContadores(); // los meses de aviso cambian el número de "Por caducar"
      setMensaje({ tipo: "ok", texto: "Configuración guardada. Ya aplica para todo tu equipo." });
    } catch (e) {
      setMensaje({ tipo: "error", texto: textoError(e, "No se pudo guardar") });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <>
      <Encabezado titulo="Configuración" descripcion="Ajusta la app a como trabaja tu farmacia. Los cambios aplican para todo tu equipo." />

      <div className="flex max-w-4xl flex-col gap-5 pb-24">
        <Seccion titulo="Cobro">
          <Ajuste titulo="Formas de pago que aceptas" ayuda="Toca una para prenderla o apagarla. Las apagadas ya no salen en la caja.">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["efectivo", "Efectivo", "efectivo"],
                  ["tarjeta", "Tarjeta", "tarjeta"],
                  ["transferencia", "Transferencia", "transferencia"],
                ] as const
              ).map(([clave, nombre, icono]) => {
                const activa = forma.formasPago[clave];
                return (
                  <button
                    key={clave}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => cambiar({ formasPago: { ...forma.formasPago, [clave]: !activa } })}
                    className={`inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-[15px] font-semibold transition-colors ${
                      activa ? "border-activo bg-activo text-sobre-activo" : "border-linea bg-superficie text-grafito line-through"
                    }`}
                  >
                    {/* Prendida: con palomita. Apagada: tachada. */}
                    <Icono nombre={activa ? "listo" : icono} tamano={18} />
                    {nombre}
                  </button>
                );
              })}
            </div>
            {sinFormas && <p className="mt-2 text-[14px] font-semibold text-agotado">Deja al menos una forma de pago.</p>}
          </Ajuste>

          <Ajuste
            titulo="Número de autorización al cobrar con tarjeta"
            ayuda="Viene en el voucher de la terminal. Sirve para encontrar la venta si un cliente reclama un cargo."
            apagado={!forma.formasPago.tarjeta && "No aceptas tarjeta."}
          >
            <Opciones valor={forma.autorizacionTarjeta} opciones={PEDIR} onChange={(v) => cambiar({ autorizacionTarjeta: v })} etiqueta="Número de autorización" />
          </Ajuste>

          <Ajuste
            titulo="Referencia al cobrar con transferencia"
            ayuda="La referencia o clave de rastreo del comprobante que te enseña el cliente."
            apagado={!forma.formasPago.transferencia && "No aceptas transferencia."}
          >
            <Opciones
              valor={forma.referenciaTransferencia}
              opciones={PEDIR}
              onChange={(v) => cambiar({ referenciaTransferencia: v })}
              etiqueta="Referencia de transferencia"
            />
          </Ajuste>
        </Seccion>

        <Seccion titulo="Corte de caja">
          <Ajuste
            titulo="Cuadrar la terminal en el corte"
            ayuda="El cajero escribe el total del reporte de la terminal y la app lo compara con lo que cobró con tarjeta. Así no se puede marcar tarjeta cuando pagaron en efectivo."
            apagado={!forma.formasPago.tarjeta && "No aceptas tarjeta."}
          >
            <Interruptor activo={forma.cuadrarTerminal} onChange={(v) => cambiar({ cuadrarTerminal: v })} etiqueta="Cuadrar la terminal en el corte" />
          </Ajuste>
          <Ajuste
            titulo="Fondo de caja sugerido"
            ayuda="Con cuánto efectivo empieza cada turno. Aparece escrito al abrir el turno y el cajero lo puede cambiar. Vacío: sin sugerencia."
          >
            <div className="flex items-center gap-3">
              <Entrada
                type="number"
                min="0"
                step="0.01"
                value={forma.fondoSugerido}
                onChange={(e) => cambiar({ fondoSugerido: e.target.value })}
                placeholder="0.00"
                aria-invalid={fondoInvalido}
                className="w-36"
              />
              {!fondoInvalido && forma.fondoSugerido !== "" && <span className="text-[14px] text-grafito">{pesos(Number(forma.fondoSugerido))}</span>}
            </div>
          </Ajuste>
        </Seccion>

        <Seccion titulo="Ticket">
          <Ajuste titulo="Mensaje al pie del ticket" ayuda="Vacío: dice «Gracias por su compra».">
            <Entrada
              value={forma.pieTicket}
              onChange={(e) => cambiar({ pieTicket: e.target.value })}
              maxLength={200}
              placeholder="Gracias por su compra. Horario: 8 a.m. a 10 p.m."
              className="w-full"
            />
          </Ajuste>
        </Seccion>

        <Seccion titulo="Caducidades">
          <Ajuste
            titulo="Avisar lo que va a caducar con"
            ayuda="Lo que caduca dentro de ese tiempo sale en Por caducar y en el Inicio. Si tu proveedor acepta devoluciones antes de caducar, pon ese tiempo."
          >
            <Opciones
              valor={forma.mesesCaducidad}
              opciones={[1, 2, 3, 6].map((m) => ({ valor: m, nombre: m === 1 ? "1 mes" : `${m} meses` }))}
              onChange={(v) => cambiar({ mesesCaducidad: v })}
              etiqueta="Meses de aviso"
            />
          </Ajuste>
        </Seccion>

        <EstaComputadora />
      </div>

      {/* Barra para guardar: siempre a la vista. */}
      <div className="vidrio sticky bottom-4 z-10 mt-2 flex max-w-4xl flex-wrap items-center gap-3 rounded-2xl p-3">
        <Boton onClick={guardar} disabled={guardando || cambiados.length === 0 || fondoInvalido || sinFormas}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </Boton>
        {cambiados.length > 0 && (
          <Boton variante="secundario" onClick={() => setForma(aForma(ajustes))} disabled={guardando}>
            Deshacer
          </Boton>
        )}
        <span className="text-[14px] text-grafito">
          {cambiados.length === 0 ? "No hay cambios sin guardar." : `${cambiados.length} ${cambiados.length === 1 ? "cambio" : "cambios"} sin guardar.`}
        </span>
        {mensaje && (
          <div className="basis-full">
            <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
          </div>
        )}
      </div>
    </>
  );
}

/** Lo de esta computadora no se guarda en la farmacia, sino en el navegador de la caja. */
function EstaComputadora() {
  const automatico = useTicketAutomatico();
  return (
    <Seccion titulo="En esta computadora" nota="Solo aplica en la computadora donde lo cambies; se guarda en el momento.">
      <Ajuste
        titulo="Imprimir el ticket solo en cada venta"
        ayuda="Prende esto en la computadora de la caja que tiene la impresora. Para que no pregunte nada al imprimir, ábrela con el acceso directo de la caja (impresión directa)."
      >
        <Interruptor activo={automatico} onChange={ponerTicketAutomatico} etiqueta="Imprimir el ticket solo en cada venta" />
      </Ajuste>
    </Seccion>
  );
}

function Seccion({ titulo, nota, children }: { titulo: string; nota?: string; children: React.ReactNode }) {
  return (
    <Panel className="p-5">
      <h2 className="text-[18px] font-bold text-tinta">{titulo}</h2>
      {nota && <p className="text-[14px] text-grafito">{nota}</p>}
      <div className="mt-2 divide-y divide-linea">{children}</div>
    </Panel>
  );
}

/** Un renglón: qué es y para qué sirve a la izquierda, el control a la derecha (abajo en el celular). */
function Ajuste({
  titulo,
  ayuda,
  apagado,
  children,
}: {
  titulo: string;
  ayuda: string;
  /** Si no aplica, por qué (el control se ve apagado). */
  apagado?: string | false;
  children: React.ReactNode;
}) {
  return (
    <div className="grid gap-3 py-4 md:grid-cols-[minmax(0,1fr)_auto] md:items-center md:gap-8">
      <div>
        <p className="text-[15px] font-semibold text-tinta">{titulo}</p>
        <p className="max-w-[60ch] text-[14px] text-grafito">{apagado || ayuda}</p>
      </div>
      <div className={apagado ? "pointer-events-none opacity-40" : ""} aria-disabled={!!apagado}>
        {children}
      </div>
    </div>
  );
}

function Opciones<T extends string | number>({
  valor,
  opciones,
  onChange,
  etiqueta,
}: {
  valor: T;
  opciones: { valor: T; nombre: string }[];
  onChange: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <GrupoOpciones etiqueta={etiqueta} rol="radiogroup">
      {opciones.map((o) => (
        <button key={String(o.valor)} type="button" role="radio" aria-checked={valor === o.valor} onClick={() => onChange(o.valor)} className={claseOpcion(valor === o.valor)}>
          {o.nombre}
        </button>
      ))}
    </GrupoOpciones>
  );
}

function Interruptor({ activo, onChange, etiqueta }: { activo: boolean; onChange: (v: boolean) => void; etiqueta: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={activo}
      aria-label={etiqueta}
      onClick={() => onChange(!activo)}
      className="inline-flex items-center gap-3 text-[15px] font-semibold text-tinta"
    >
      <span className={`relative h-7 w-12 rounded-full transition-colors ${activo ? "bg-acento" : "bg-linea"}`}>
        <span className={`absolute top-1 left-0 size-5 rounded-full bg-white shadow transition-transform ${activo ? "translate-x-6" : "translate-x-1"}`} />
      </span>
      {activo ? "Sí" : "No"}
    </button>
  );
}
