"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Entrada, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import type { Corte, Turno } from "@/lib/caja";
import { useAjustes } from "@/lib/configuracion";
import { aCentavos, fechaHora, pesos } from "@/lib/dinero";
import { useSesion } from "@/lib/sesion";
import { textoError } from "@/lib/use-mensaje";

export default function CortePage() {
  return (
    <SoloPara roles={["GERENTE", "CAJERO"]}>
      <CorteDeCaja />
    </SoloPara>
  );
}

function CorteDeCaja() {
  const [turno, setTurno] = useState<Turno | null | undefined>(undefined);
  const [corte, setCorte] = useState<Corte | null>(null);
  const [contado, setContado] = useState("");
  const [terminal, setTerminal] = useState("");
  const [nota, setNota] = useState("");
  const { ajustes } = useAjustes();
  // Si la farmacia cuadra la terminal y hubo cobros con tarjeta, se pide lo que dice su reporte.
  const pideTerminal = !!turno && ajustes.cuadrarTerminal && aCentavos(turno.tarjeta) > 0;
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api<Turno | null>("/caja/turno")
      .then(setTurno)
      .catch((e) => setError(textoError(e, "No se pudo cargar el turno")));
  }, []);

  async function cerrar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    try {
      setCorte(
        await api<Corte>("/caja/turno/cerrar", {
          method: "POST",
          body: { efectivoContado: Number(contado), tarjetaTerminal: pideTerminal ? Number(terminal) : null, nota },
        }),
      );
    } catch (err) {
      setError(textoError(err, "No se pudo cerrar el turno"));
    } finally {
      setEnviando(false);
    }
  }

  if (corte) return <ResultadoCorte corte={corte} />;

  return (
    <div className="mx-auto max-w-xl">
      <header className="mb-6 flex items-center gap-4">
        <Link
          href="/caja"
          aria-label="Volver a la caja"
          title="Volver a la caja"
          className="grid size-10 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
        >
          <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
            <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <h1 className="text-[28px] leading-tight font-bold text-tinta">Corte de caja</h1>
      </header>

      <Aviso>{error}</Aviso>
      {turno === undefined && !error && <p className="text-grafito">Cargando…</p>}
      {turno === null && (
        <Panel className="p-6 text-[15px] text-grafito">
          No tienes un turno abierto. <Link href="/caja" className="font-semibold text-tinta underline">Ir a la caja</Link>
        </Panel>
      )}

      {turno && (
        <>
          <Panel className="mb-6">
            <Resumen turno={turno} />
          </Panel>
          <Panel className="p-6">
            <form onSubmit={cerrar} className="flex flex-col gap-4">
              <p className="text-[15px] text-grafito">
                Cuenta los billetes y monedas de la caja y escribe el total. Al cerrar ya no podrás cobrar en este turno.
              </p>
              <Campo etiqueta="Efectivo que contaste">
                <Entrada
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={contado}
                  onChange={(e) => setContado(e.target.value)}
                  placeholder="0.00"
                  className="h-11 text-[17px]"
                  autoFocus
                  required
                />
              </Campo>
              {contado !== "" && <Diferencia esperado={turno.efectivoEsperado} contado={contado} />}
              {pideTerminal && (
                <>
                  <Campo
                    etiqueta="Total con tarjeta según la terminal"
                    ayuda={`Saca el reporte o cierre del día en la terminal y escribe su total. La app dice ${pesos(turno.tarjeta)}.`}
                  >
                    <Entrada
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={terminal}
                      onChange={(e) => setTerminal(e.target.value)}
                      placeholder="0.00"
                      className="h-11 text-[17px]"
                      required
                    />
                  </Campo>
                  {terminal !== "" && <Diferencia esperado={turno.tarjeta} contado={terminal} tarjeta />}
                </>
              )}
              <Campo etiqueta="Nota (opcional)">
                <Entrada value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Algo que deba saber el gerente" />
              </Campo>
              <Boton type="submit" disabled={enviando || contado === "" || (pideTerminal && terminal === "")} className="h-12">
                {enviando ? "Cerrando…" : "Cerrar turno"}
              </Boton>
            </form>
          </Panel>
        </>
      )}
    </div>
  );
}

function Resumen({ turno }: { turno: Turno }) {
  const filas: [string, string][] = [
    ["Fondo al abrir", pesos(turno.fondoInicial)],
    ["Ventas en efectivo", pesos(turno.efectivo)],
    ["Ventas con tarjeta", pesos(turno.tarjeta)],
    ["Ventas por transferencia", pesos(turno.transferencia)],
  ];
  return (
    <dl className="divide-y divide-linea text-[15px]">
      <div className="flex justify-between px-5 py-3">
        <dt className="text-grafito">Turno abierto</dt>
        <dd>{fechaHora(turno.abiertoEn)}</dd>
      </div>
      <div className="flex justify-between px-5 py-3">
        <dt className="text-grafito">Ventas cobradas</dt>
        <dd>
          {turno.ventas}, por {pesos(turno.totalVendido)}
        </dd>
      </div>
      {filas.map(([t, v]) => (
        <div key={t} className="flex justify-between px-5 py-3">
          <dt className="text-grafito">{t}</dt>
          <dd>{v}</dd>
        </div>
      ))}
      <div className="flex justify-between px-5 py-3 text-[17px] font-bold text-tinta">
        <dt>Efectivo que debe haber</dt>
        <dd>{pesos(turno.efectivoEsperado)}</dd>
      </div>
    </dl>
  );
}

/** `tarjeta`: compara lo cobrado con tarjeta contra el reporte de la terminal. */
function Diferencia({ esperado, contado, tarjeta = false }: { esperado: string; contado: string; tarjeta?: boolean }) {
  const d = aCentavos(contado) - aCentavos(esperado);
  if (d === 0) return <p className="text-[16px] font-bold text-existe">{tarjeta ? "La terminal cuadra." : "La caja cuadra."}</p>;
  return (
    <p className={`text-[16px] font-bold ${d > 0 ? "text-minimo" : "text-agotado"}`}>
      {tarjeta
        ? d > 0
          ? `La terminal dice ${pesos(d / 100)} más de lo que se cobró con tarjeta en la app`
          : `La terminal dice ${pesos(-d / 100)} menos de lo que se cobró con tarjeta en la app`
        : d > 0
          ? `Sobran ${pesos(d / 100)}`
          : `Faltan ${pesos(-d / 100)}`}
    </p>
  );
}

function ResultadoCorte({ corte }: { corte: Corte }) {
  const { perfil } = useSesion();
  return (
    <div className="mx-auto max-w-xl">
      <header className="mb-6">
        <h1 className="text-[28px] leading-tight font-bold text-tinta">Turno cerrado</h1>
        <p className="text-[15px] text-grafito">
          {perfil.farmacia?.nombre}. Lo cerró {perfil.nombre} el {fechaHora(corte.cerradoEn!)}
        </p>
      </header>
      <Panel className="mb-6">
        <Resumen turno={corte} />
        <dl className="border-t border-linea text-[15px]">
          <div className="flex justify-between px-5 py-3">
            <dt className="text-grafito">Efectivo contado</dt>
            <dd>{pesos(corte.efectivoContado)}</dd>
          </div>
          <div className="px-5 py-3">
            <Diferencia esperado={corte.efectivoEsperado} contado={corte.efectivoContado} />
          </div>
          {corte.tarjetaTerminal !== null && (
            <>
              <div className="flex justify-between border-t border-linea px-5 py-3">
                <dt className="text-grafito">Total de la terminal</dt>
                <dd>{pesos(corte.tarjetaTerminal)}</dd>
              </div>
              <div className="px-5 py-3">
                <Diferencia esperado={corte.tarjeta} contado={corte.tarjetaTerminal} tarjeta />
              </div>
            </>
          )}
          {corte.nota && (
            <div className="px-5 pb-4 text-grafito">
              <dt className="sr-only">Nota</dt>
              <dd>Nota: {corte.nota}</dd>
            </div>
          )}
        </dl>
      </Panel>
      <div className="no-imprimir flex flex-wrap gap-2">
        <Boton onClick={() => window.print()}>Imprimir corte</Boton>
        <Link
          href="/caja"
          className="inline-flex h-10 items-center rounded-xl border border-linea bg-superficie px-4 text-[15px] font-semibold text-tinta hover:border-tinta-2"
        >
          Volver a la caja
        </Link>
      </div>
    </div>
  );
}
