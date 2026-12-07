"use client";

import { useState, type FormEvent } from "react";
import { SoloPara } from "@/components/permiso";
import { PestanasInventario, useContadores } from "@/components/inventario-pestanas";
import { Aviso, Boton, Campo, claseOpcion, Entrada, Etiqueta, GrupoOpciones, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { descripcion, estadoCaducidad, limiteMeses, mesCaducidad, ubicacion, type Ubicacion } from "@/lib/productos";
import { useAjustes } from "@/lib/configuracion";
import { hoy } from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

interface LoteCaducidad {
  id: string;
  numero: string | null;
  caduca: string;
  existencia: number;
  caducado: boolean;
  producto: Ubicacion & {
    id: string;
    nombre: string;
    concentracion: string | null;
    presentacion: string | null;
    activo: boolean;
  };
}

const PLAZOS = [1, 2, 3, 6].map((m) => ({ meses: m, nombre: m === 1 ? "1 mes" : `${m} meses` }));

export default function CaducidadesPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Caducidades />
    </SoloPara>
  );
}

/** Lo caducado (para sacarlo) y lo que caduca pronto (para venderlo primero o devolverlo). */
function Caducidades() {
  const { ajustes, cargada } = useAjustes();
  // Empieza con los meses de aviso de la farmacia; se pueden ver otros plazos.
  const [elegidos, setMeses] = useState<number | null>(null);
  const meses = elegidos ?? (cargada ? ajustes.mesesCaducidad : 3);
  const { datos, error, recargar } = useLista<LoteCaducidad>(`/productos/caducidades?meses=${meses}`);
  const contadores = useContadores(datos);
  const [mensaje, setMensaje] = useMensaje(6000);
  const caducados = datos?.filter((l) => l.caducado) ?? [];
  const pronto = datos?.filter((l) => !l.caducado) ?? [];
  const h = hoy();

  return (
    <>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4 print:hidden">
        <div className="min-w-0">
          <h1 className="text-[30px] leading-tight font-bold text-tinta">Por caducar</h1>
          <p className="mt-1.5 max-w-[60ch] text-[15px] text-grafito">
            Véndelo primero, ofrécelo o devuélvelo al proveedor. Lo caducado se saca del inventario.
          </p>
        </div>
        {datos && datos.length > 0 && (
          <Boton variante="secundario" onClick={() => window.print()}>
            Imprimir lista
          </Boton>
        )}
      </header>

      <div className="mb-5 print:hidden">
        <PestanasInventario actual="caducidades" contadores={contadores} />
      </div>

      <div className="mb-4 hidden print:block">
        <p className="text-[18px] font-bold">Lista de caducidades</p>
        <p className="text-[13px]">Caducados y lo que caduca en los próximos {meses === 1 ? "mes" : `${meses} meses`}.</p>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3 print:hidden">
        <span className="text-[14px] font-semibold text-tinta">Avisar con</span>
        <GrupoOpciones etiqueta="Con cuánto tiempo avisar" rol="radiogroup">
          {PLAZOS.map((p) => (
            <button
              key={p.meses}
              role="radio"
              aria-checked={meses === p.meses}
              onClick={() => setMeses(p.meses)}
              className={claseOpcion(meses === p.meses)}
            >
              {p.nombre}
            </button>
          ))}
        </GrupoOpciones>
        <span className="text-[14px] text-grafito">de anticipación</span>
      </div>

      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}
      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="px-6 py-10 text-center">
          <p className="text-[16px] font-semibold text-tinta">Nada caducado ni por caducar en ese plazo</p>
          <p className="mt-1 text-[15px] text-grafito">
            Solo aparece lo que tiene caducidad anotada. Se anota al dar entrada a la mercancía.
          </p>
        </Panel>
      )}

      {caducados.length > 0 && (
        <Seccion
          titulo="Ya caducaron"
          nota="No se pueden vender. Sácalos del inventario cuando los retires del anaquel."
          lotes={caducados}
          hoyStr={h}
          mesesAviso={ajustes.mesesCaducidad}
          onBaja={async (texto) => {
            setMensaje({ tipo: "ok", texto });
            await recargar();
          }}
        />
      )}
      {pronto.length > 0 && (
        <Seccion
          titulo={`Caducan en los próximos ${meses === 1 ? "mes" : `${meses} meses`}`}
          nota="La caja ya los vende primero. Acomódalos al frente del anaquel."
          lotes={pronto}
          hoyStr={h}
          mesesAviso={ajustes.mesesCaducidad}
          onBaja={async (texto) => {
            setMensaje({ tipo: "ok", texto });
            await recargar();
          }}
        />
      )}
    </>
  );
}

function Seccion({
  titulo,
  nota,
  lotes,
  hoyStr,
  mesesAviso,
  onBaja,
}: {
  titulo: string;
  nota: string;
  lotes: LoteCaducidad[];
  hoyStr: string;
  mesesAviso: number;
  onBaja: (texto: string) => Promise<void>;
}) {
  const piezas = lotes.reduce((s, l) => s + l.existencia, 0);
  return (
    <section className="mb-6 break-inside-avoid">
      <h2 className="text-[18px] font-bold text-tinta">
        {titulo}{" "}
        <span className="font-normal text-grafito">
          ({piezas} {piezas === 1 ? "pieza" : "piezas"})
        </span>
      </h2>
      <p className="mb-2 text-[14px] text-grafito print:hidden">{nota}</p>
      <Panel className="overflow-x-auto print:overflow-visible">
        <table className="w-full min-w-[720px] text-left text-[15px] print:min-w-0 print:text-[11px]">
          <thead className="encabezado-fijo text-[13px] text-grafito print:text-[10px]">
            <tr>
              <th className="px-4 py-3 font-semibold">Producto</th>
              <th className="px-4 py-3 font-semibold">Dónde está</th>
              <th className="px-4 py-3 font-semibold">Lote</th>
              <th className="px-4 py-3 font-semibold">Caducidad</th>
              <th className="px-4 py-3 text-right font-semibold">Quedan</th>
              <th className="px-4 py-3 print:hidden" />
            </tr>
          </thead>
          <tbody className="divide-y divide-linea">
            {lotes.map((l) => (
              <FilaCaducidad key={l.id} lote={l} hoyStr={hoyStr} mesesAviso={mesesAviso} onBaja={onBaja} />
            ))}
          </tbody>
        </table>
      </Panel>
    </section>
  );
}

function FilaCaducidad({
  lote: l,
  hoyStr,
  mesesAviso,
  onBaja,
}: {
  lote: LoteCaducidad;
  hoyStr: string;
  mesesAviso: number;
  onBaja: (texto: string) => Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);
  const [piezas, setPiezas] = useState(String(l.existencia));
  const [motivo, setMotivo] = useState(l.caducado ? "Caducado" : "Devuelto al proveedor");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const estado = estadoCaducidad(l.caduca, hoyStr, limiteMeses(hoyStr, mesesAviso));
  const nombre = descripcion(l.producto);

  async function sacar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      await api(`/productos/lotes/${l.id}/baja`, { method: "POST", body: { cantidad: Number(piezas), motivo } });
      setAbierto(false);
      await onBaja(`Se sacaron ${piezas} de ${nombre} del inventario.`);
    } catch (err) {
      setError(textoError(err, "No se pudo sacar del inventario"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <>
      <tr className="align-top">
        <td className="px-4 py-3 font-semibold text-tinta">
          {nombre}
          {!l.producto.activo && <span className="block text-[13px] font-normal text-grafito">Producto desactivado</span>}
        </td>
        <td className="px-4 py-3">{ubicacion(l.producto) || <span className="text-grafito">Sin ubicación</span>}</td>
        <td className="px-4 py-3">{l.numero ?? <span className="text-grafito">Sin lote</span>}</td>
        <td className="px-4 py-3 whitespace-nowrap">
          <span className="print:hidden">
            <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
          </span>
          <span className="hidden print:inline">{mesCaducidad(l.caduca)}</span>
        </td>
        <td className="px-4 py-3 text-right font-semibold">{l.existencia}</td>
        <td className="px-4 py-3 text-right print:hidden">
          <button
            type="button"
            onClick={() => setAbierto((v) => !v)}
            aria-expanded={abierto}
            className={`font-semibold whitespace-nowrap underline underline-offset-4 ${l.caducado ? "text-agotado" : "text-tinta-2"}`}
          >
            Sacar del inventario
          </button>
        </td>
      </tr>
      {abierto && (
        <tr className="print:hidden">
          <td colSpan={6} className="bg-papel/60 px-4 py-3">
            <form onSubmit={sacar} className="flex flex-wrap items-end gap-3">
              <Campo etiqueta="Piezas">
                <Entrada type="number" min="1" max={l.existencia} value={piezas} onChange={(e) => setPiezas(e.target.value)} className="w-24" />
              </Campo>
              <Campo etiqueta="Motivo">
                <Entrada value={motivo} onChange={(e) => setMotivo(e.target.value)} className="w-64" />
              </Campo>
              <Boton type="submit" variante="peligro" disabled={enviando || !(Number(piezas) >= 1) || motivo.trim().length < 3}>
                {enviando ? "Guardando…" : "Sacar del inventario"}
              </Boton>
              <Boton type="button" variante="secundario" onClick={() => setAbierto(false)}>
                Cancelar
              </Boton>
            </form>
            <p className="mt-2 text-[13px] text-grafito">Queda en el historial del producto como baja.</p>
            <Aviso>{error}</Aviso>
          </td>
        </tr>
      )}
    </>
  );
}
