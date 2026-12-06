"use client";

import Link from "next/link";
import { useState } from "react";
import { FormularioProveedor, PestanasCompras } from "@/components/pedidos";
import { Icono } from "@/components/iconos";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Encabezado, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { ligaWhatsApp, pasaHoy, textoDias, type Proveedor } from "@/lib/pedidos";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export default function ProveedoresPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Proveedores />
    </SoloPara>
  );
}

function Proveedores() {
  const { datos, error, recargar } = useLista<Proveedor>("/proveedores?todos=1");
  const [nuevo, setNuevo] = useState(false);
  const [editando, setEditando] = useState<string | null>(null);
  const [mensaje, setMensaje] = useMensaje(6000);
  const activos = (datos ?? []).filter((p) => p.activo);
  const deBaja = (datos ?? []).filter((p) => !p.activo);

  async function alternar(p: Proveedor) {
    try {
      await api(`/proveedores/${p.id}`, { method: "PATCH", body: { activo: !p.activo } });
      await recargar();
      setMensaje({ tipo: "ok", texto: p.activo ? `${p.nombre} quedó dado de baja: ya no sale para elegir.` : `${p.nombre} volvió a estar activo.` });
    } catch (e) {
      setMensaje({ tipo: "error", texto: textoError(e, "No se pudo cambiar") });
    }
  }

  return (
    <>
      <Encabezado
        titulo="Proveedores"
        descripcion="A quién le compras. Se guardan una vez y después solo los eliges al hacer un pedido o al recibir mercancía."
        accion={
          !nuevo && (
            <Boton onClick={() => setNuevo(true)}>
              <Icono nombre="mas" tamano={18} />
              Nuevo proveedor
            </Boton>
          )
        }
      />
      <PestanasCompras actual="proveedores" />
      <Aviso>{error}</Aviso>
      {mensaje && (
        <div className="mb-4">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      {nuevo && (
        <Panel className="mb-5 p-5">
          <p className="mb-4 text-[17px] font-bold text-tinta">Nuevo proveedor</p>
          <FormularioProveedor
            onGuardado={async (p) => {
              setNuevo(false);
              await recargar();
              setMensaje({ tipo: "ok", texto: `${p.nombre} quedó guardado.` });
            }}
            onCancelar={() => setNuevo(false)}
          />
        </Panel>
      )}

      {datos && datos.length === 0 && !nuevo && (
        <Panel className="p-6 text-[15px] text-grafito">
          Todavía no tienes proveedores. Agrega el primero con Nuevo proveedor, o desde Por reabastecer al hacer tu primer pedido.
        </Panel>
      )}

      <div className="flex flex-col gap-3">
        {activos.map((p) =>
          editando === p.id ? (
            <Panel key={p.id} className="p-5">
              <p className="mb-4 text-[17px] font-bold text-tinta">Editar {p.nombre}</p>
              <FormularioProveedor
                proveedor={p}
                onGuardado={async () => {
                  setEditando(null);
                  await recargar();
                  setMensaje({ tipo: "ok", texto: "Cambios guardados." });
                }}
                onCancelar={() => setEditando(null)}
              />
            </Panel>
          ) : (
            <TarjetaProveedor key={p.id} p={p} onEditar={() => setEditando(p.id)} onAlternar={() => alternar(p)} />
          ),
        )}
      </div>

      {deBaja.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-[16px] font-bold text-grafito">Dados de baja</h2>
          <div className="flex flex-col gap-3">
            {deBaja.map((p) => (
              <TarjetaProveedor key={p.id} p={p} onAlternar={() => alternar(p)} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}

function TarjetaProveedor({ p, onEditar, onAlternar }: { p: Proveedor; onEditar?: () => void; onAlternar: () => void }) {
  const datos = [
    p.agente && ["Agente", p.agente],
    p.diasVisita.length > 0 && ["Pasa o entrega", textoDias(p.diasVisita)],
    p.rfc && ["RFC", p.rfc],
    p.direccion && ["Dirección", p.direccion],
  ].filter((x): x is [string, string] => !!x);

  return (
    <Panel className={`flex flex-col gap-3 p-5 ${p.activo ? "" : "opacity-70"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[17px] font-bold text-tinta">
            {p.nombre}
            {p.activo && pasaHoy(p) && <Etiqueta tono="ok">Pasa hoy</Etiqueta>}
          </p>
          {p.telefono ? (
            <a
              href={ligaWhatsApp(p.telefono, "")}
              target="_blank"
              rel="noreferrer"
              className="text-[15px] font-semibold text-acento hover:underline"
            >
              {p.telefono}
            </a>
          ) : (
            <p className="text-[14px] text-grafito">Sin teléfono: al mandar un pedido, WhatsApp te pide elegir el contacto.</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {p.pendientes > 0 && (
            <Link
              href="/inventario/pedidos"
              className="inline-flex h-10 items-center rounded-xl border border-linea bg-superficie px-3 text-[14px] font-semibold text-tinta hover:border-tinta-2"
            >
              {p.pendientes} {p.pendientes === 1 ? "pedido por llegar" : "pedidos por llegar"}
            </Link>
          )}
          {onEditar && (
            <Boton variante="secundario" onClick={onEditar} className="h-10">
              Editar
            </Boton>
          )}
          <Boton variante="secundario" onClick={onAlternar} className="h-10">
            {p.activo ? "Dar de baja" : "Volver a activar"}
          </Boton>
        </div>
      </div>
      {datos.length > 0 && (
        <dl className="grid gap-x-6 gap-y-2 text-[14px] sm:grid-cols-2 lg:grid-cols-4">
          {datos.map(([titulo, valor]) => (
            <div key={titulo}>
              <dt className="text-grafito">{titulo}</dt>
              <dd className="font-semibold text-tinta first-letter:uppercase">{valor}</dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
