"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PestanasCompras } from "@/components/pedidos";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Encabezado, GrupoOpciones, Panel, claseOpcion } from "@/components/ui";
import { fechaHora, pesos } from "@/lib/dinero";
import { type EstadoPedido, type PedidoResumen } from "@/lib/pedidos";
import { useLista } from "@/lib/use-lista";

export default function PedidosPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Pedidos />
    </SoloPara>
  );
}

const PESTANAS: { valor: EstadoPedido; nombre: string; vacio: string }[] = [
  { valor: "PENDIENTE", nombre: "Por llegar", vacio: "No hay pedidos por llegar. Arma uno desde Por reabastecer o con Nuevo pedido." },
  { valor: "RECIBIDO", nombre: "Recibidos", vacio: "Todavía no has recibido ningún pedido." },
  { valor: "CANCELADO", nombre: "Cancelados", vacio: "No hay pedidos cancelados." },
];

function Pedidos() {
  const [estado, setEstado] = useState<EstadoPedido>("PENDIENTE");
  // Si llegan con ?estado=RECIBIDO (después de recibir uno), abre esa pestaña.
  useEffect(() => {
    const e = new URLSearchParams(window.location.search).get("estado");
    if (e === "RECIBIDO" || e === "CANCELADO") setEstado(e);
  }, []);
  const { datos, error } = useLista<PedidoResumen>(`/pedidos?estado=${estado}`);
  const pestana = PESTANAS.find((p) => p.valor === estado)!;

  return (
    <>
      <Encabezado
        titulo="Pedidos"
        descripcion="Lo que le pediste a tus proveedores. Cuando llegue la mercancía, abre el pedido y recíbelo: se suma al inventario de un jalón."
        accion={
          <Link
            href="/inventario/pedidos/nuevo"
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-acento px-4 text-[15px] font-semibold text-sobre-color hover:bg-acento-2"
          >
            <Icono nombre="mas" tamano={18} />
            Nuevo pedido
          </Link>
        }
      />
      <PestanasCompras actual="pedidos" />
      <div className="mb-4">
        <GrupoOpciones etiqueta="Qué pedidos ver">
          {PESTANAS.map((p) => (
            <button key={p.valor} role="tab" aria-selected={estado === p.valor} onClick={() => setEstado(p.valor)} className={claseOpcion(estado === p.valor)}>
              {p.nombre}
            </button>
          ))}
        </GrupoOpciones>
      </div>
      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && <Panel className="p-6 text-[15px] text-grafito">{pestana.vacio}</Panel>}

      <ul className="flex flex-col gap-3">
        {(datos ?? []).map((p) => (
          <li key={p.id}>
            <Link
              href={`/inventario/pedidos/${p.id}`}
              className="vidrio group flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5 transition-transform hover:-translate-y-0.5"
            >
              <div className="min-w-0">
                <p className="text-[17px] font-bold text-tinta">
                  Pedido {p.folio} a {p.proveedor}
                </p>
                <p className="text-[14px] text-grafito">
                  {p.productos} {p.productos === 1 ? "producto" : "productos"}, {p.piezas} {p.piezas === 1 ? "pieza" : "piezas"}.{" "}
                  {p.estado === "RECIBIDO" && p.recibidoEn
                    ? `Llegó el ${fechaHora(p.recibidoEn)}`
                    : p.estado === "CANCELADO" && p.canceladoEn
                      ? `Se canceló el ${fechaHora(p.canceladoEn)}`
                      : `Se pidió el ${fechaHora(p.creadoEn)}`}
                </p>
                {p.nota && <p className="mt-1 text-[14px] text-texto">{p.nota}</p>}
              </div>
              <div className="flex items-center gap-4">
                {p.estado === "RECIBIDO" && (
                  <div className="text-right">
                    <p className="font-titulo text-[20px] font-bold text-tinta">{pesos(p.total)}</p>
                    <p className="text-[13px] text-grafito">
                      Llegaron {p.piezasRecibidas} de {p.piezas}
                    </p>
                  </div>
                )}
                <span className="inline-flex items-center gap-1 text-[15px] font-semibold text-acento group-hover:underline">
                  {p.estado === "PENDIENTE" ? "Abrir" : "Ver"}
                  <Icono nombre="flecha" tamano={16} />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
