"use client";

import { useParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, urlLogo } from "@/lib/api";
import type { Ticket } from "@/lib/caja";
import { fechaHora, nombreFormaPago, pesos } from "@/lib/dinero";
import { textoError } from "@/lib/use-mensaje";

/**
 * Ticket para impresora térmica de 80 mm (también sale bien en 58 mm porque el texto se acomoda).
 * Se abre en otra pestaña y manda a imprimir solo en cuanto carga. La caja también lo carga en un
 * marco escondido para imprimir al cobrar; entonces le avisa a la caja cuando ya se mandó.
 */
function avisarCaja(tipo: "ticket-impreso" | "ticket-error") {
  if (window.parent !== window) window.parent.postMessage({ tipo }, window.location.origin);
}

export default function TicketPage() {
  const { id } = useParams<{ id: string }>();
  const [venta, setVenta] = useState<Ticket | null>(null);
  const [error, setError] = useState("");
  const [logoListo, setLogoListo] = useState(false);
  const impreso = useRef(false);

  useEffect(() => {
    api<Ticket>(`/caja/ventas/${id}`)
      .then(setVenta)
      .catch((e) => {
        setError(textoError(e, "No se pudo cargar el ticket"));
        avisarCaja("ticket-error");
      });
  }, [id]);

  // Espera al logo (si hay) para que salga impreso; si tarda, imprime de todos modos.
  useEffect(() => {
    if (!venta || impreso.current) return;
    if (venta.farmacia.logoVersion && !logoListo) {
      const t = setTimeout(() => setLogoListo(true), 1500);
      return () => clearTimeout(t);
    }
    // Se marca como impreso hasta imprimir: en modo de desarrollo React corre esto dos veces y cancela la primera.
    const t = setTimeout(() => {
      if (impreso.current) return;
      impreso.current = true;
      window.print();
      avisarCaja("ticket-impreso");
    }, 150);
    return () => clearTimeout(t);
  }, [venta, logoListo]);

  if (error) return <p className="p-8 text-center text-agotado">{error}</p>;
  if (!venta) return <p className="p-8 text-center text-grafito">Cargando ticket…</p>;

  const { farmacia } = venta;
  const piezas = venta.items.reduce((s, i) => s + i.cantidad, 0);

  return (
    <div className="siempre-claro flex min-h-screen flex-col items-center gap-4 bg-papel py-8 print:block print:bg-white print:p-0">
      {/* Margen 0 en la hoja para que el navegador no imprima la fecha ni la dirección de la página; el margen lo da el ticket. */}
      <style>{`@page { size: 80mm auto; margin: 0; }`}</style>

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

      <article className="w-[72mm] bg-superficie px-[3mm] py-[4mm] text-[12px] leading-snug text-black shadow-sm print:mx-auto print:w-full print:max-w-[80mm] print:p-[3mm] print:shadow-none">
        <header className="flex flex-col items-center text-center">
          {farmacia.logoVersion && (
            <img
              src={urlLogo(farmacia.id, farmacia.logoVersion)}
              alt=""
              className="mb-1.5 h-14 w-auto object-contain grayscale"
              onLoad={() => setLogoListo(true)}
              onError={() => setLogoListo(true)}
            />
          )}
          <p className="text-[15px] font-bold">{farmacia.nombre}</p>
          {farmacia.direccion && <p>{farmacia.direccion}</p>}
          {farmacia.telefono && <p>Tel. {farmacia.telefono}</p>}
        </header>

        <Linea />
        <div className="flex justify-between">
          <span>Folio {venta.folio}</span>
          <span>{fechaHora(venta.creadoEn)}</span>
        </div>
        <p>Atendió: {venta.cajero}</p>
        {venta.recetaFolio !== null && <p>Receta folio {venta.recetaFolio}</p>}
        {venta.antibioticos && <p>Registro de antibióticos {venta.antibioticos.numero}</p>}

        {venta.estado === "CANCELADA" && (
          <p className="my-2 border-2 border-black py-1 text-center text-[14px] font-bold">VENTA CANCELADA</p>
        )}

        <Linea />
        <ul className="flex flex-col gap-1.5">
          {venta.items.map((item, i) => (
            <li key={i}>
              <p>{item.descripcion}</p>
              <p className="flex justify-between">
                <span>
                  {item.cantidad} x {pesos(item.precioUnitario)}
                </span>
                <span>{pesos(item.subtotal)}</span>
              </p>
            </li>
          ))}
        </ul>

        <Linea />
        <p className="flex justify-between text-[15px] font-bold">
          <span>TOTAL</span>
          <span>{pesos(venta.total)}</span>
        </p>
        <p className="flex justify-between">
          <span>{nombreFormaPago(venta.formaPago)}</span>
          <span>{pesos(venta.efectivoRecibido ?? venta.total)}</span>
        </p>
        {venta.cambio !== null && (
          <p className="flex justify-between">
            <span>Cambio</span>
            <span>{pesos(venta.cambio)}</span>
          </p>
        )}
        {venta.referenciaPago && (
          <p className="flex justify-between">
            <span>{venta.formaPago === "TARJETA" ? "Autorización" : "Referencia"}</span>
            <span>{venta.referenciaPago}</span>
          </p>
        )}
        <p className="mt-1">
          {piezas} {piezas === 1 ? "artículo" : "artículos"}
        </p>

        <Linea />
        <p className="text-center whitespace-pre-line">{venta.pieTicket || "Gracias por su compra"}</p>
        <p className="text-center text-[11px]">Conserve su ticket para cualquier aclaración</p>
      </article>
    </div>
  );
}

const Linea = () => <hr className="my-2 border-0 border-t border-dashed border-black" />;
