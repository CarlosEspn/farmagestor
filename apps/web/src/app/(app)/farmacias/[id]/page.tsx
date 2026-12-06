"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Equipo } from "@/components/equipo";
import { LogoFarmacia } from "@/components/logo-farmacia";
import { SoloPara } from "@/components/permiso";
import { SuscripcionPanel } from "@/components/suscripcion-panel";
import { Aviso, Boton, Campo, Entrada, Etiqueta, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { estadoFarmacia, type Suscripcion } from "@/lib/suscripcion";
import { textoError, useMensaje } from "@/lib/use-mensaje";

interface Farmacia {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  activa: boolean;
  logoVersion: string | null;
  suscripcion: Suscripcion;
}

export default function FarmaciaPage() {
  return (
    <SoloPara roles={["ADMIN"]}>
      <Detalle />
    </SoloPara>
  );
}

function Detalle() {
  const { id } = useParams<{ id: string }>();
  const [farmacia, setFarmacia] = useState<Farmacia | null>(null);
  const [error, setError] = useState("");
  const [bienvenida, setBienvenida] = useMensaje(8000);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("nueva")) {
      setBienvenida({ tipo: "ok", texto: "La farmacia quedó creada y su gerente ya puede entrar. Aquí puedes subir su logo." });
    }
    api<Farmacia>(`/farmacias/${id}`)
      .then(setFarmacia)
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar la farmacia"));
  }, [id, setBienvenida]);

  return (
    <div className="flex flex-col gap-8">
      <Aviso>{error}</Aviso>

      {farmacia && (
        <>
          <header className="flex flex-wrap items-center gap-4">
            <Link
              href="/farmacias"
              aria-label="Volver a todas las farmacias"
              title="Volver a todas las farmacias"
              className="grid size-10 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
            >
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                <path
                  d="M12.5 4.5 7 10l5.5 5.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
            <LogoFarmacia farmacia={farmacia} tamano={64} />
            <div>
              <h1 className="text-[28px] leading-tight font-bold text-tinta">{farmacia.nombre}</h1>
              <Etiqueta tono={estadoFarmacia(farmacia).tono}>{estadoFarmacia(farmacia).texto}</Etiqueta>
            </div>
          </header>

          {bienvenida && <Aviso tipo={bienvenida.tipo}>{bienvenida.texto}</Aviso>}

          <section className="flex flex-col gap-3">
            <h2 className="text-[22px] font-bold text-tinta">Suscripción</h2>
            <SuscripcionPanel
              farmaciaId={farmacia.id}
              suscripcion={farmacia.suscripcion}
              onCambio={(suscripcion) => setFarmacia({ ...farmacia, suscripcion })}
            />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-[22px] font-bold text-tinta">Datos de la farmacia</h2>
            <DatosFarmacia farmacia={farmacia} onCambio={setFarmacia} />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-[22px] font-bold text-tinta">Equipo</h2>
            <Equipo ruta={`/farmacias/${farmacia.id}/usuarios`} rolesEditables={["GERENTE", "DOCTOR", "CAJERO"]} />
          </section>

          <section className="flex flex-col gap-3">
            <h2 className="text-[22px] font-bold text-tinta">Acceso</h2>
            <Acceso farmacia={farmacia} onCambio={setFarmacia} />
          </section>
        </>
      )}
    </div>
  );
}

function DatosFarmacia({ farmacia, onCambio }: { farmacia: Farmacia; onCambio: (f: Farmacia) => void }) {
  const [form, setForm] = useState({
    nombre: farmacia.nombre,
    direccion: farmacia.direccion ?? "",
    telefono: farmacia.telefono ?? "",
  });
  const [mensaje, setMensaje] = useMensaje();
  const [guardando, setGuardando] = useState(false);
  const hayCambios =
    form.nombre !== farmacia.nombre ||
    form.direccion !== (farmacia.direccion ?? "") ||
    form.telefono !== (farmacia.telefono ?? "");

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setMensaje(null);
    setGuardando(true);
    try {
      onCambio(await api<Farmacia>(`/farmacias/${farmacia.id}`, { method: "PATCH", body: form }));
      setMensaje({ tipo: "ok", texto: "Datos guardados" });
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar") });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <Panel className="grid gap-8 p-6 md:grid-cols-[240px_1fr]">
      <Logo farmacia={farmacia} onCambio={onCambio} />
      <form onSubmit={guardar} className="grid content-start gap-4 md:grid-cols-2">
        <div className="md:col-span-2">
          <Campo etiqueta="Nombre de la farmacia">
            <Entrada value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
          </Campo>
        </div>
        <Campo etiqueta="Dirección">
          <Entrada value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
        </Campo>
        <Campo etiqueta="Teléfono">
          <Entrada
            value={form.telefono}
            onChange={(e) => setForm({ ...form, telefono: e.target.value })}
            inputMode="tel"
          />
        </Campo>
        <div className="flex flex-wrap items-center gap-3 md:col-span-2">
          <Boton type="submit" disabled={guardando || !hayCambios}>
            {guardando ? "Guardando…" : "Guardar datos"}
          </Boton>
          {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
        </div>
      </form>
    </Panel>
  );
}

/** Ajusta la imagen a 512 px como máximo para que pese poco, antes de subirla. */
async function prepararLogo(archivo: File): Promise<string> {
  if (!["image/png", "image/jpeg", "image/webp"].includes(archivo.type)) {
    throw new Error("Usa una imagen PNG, JPG o WebP");
  }
  const imagen = await createImageBitmap(archivo);
  const escala = Math.min(1, 512 / Math.max(imagen.width, imagen.height));
  const lienzo = document.createElement("canvas");
  lienzo.width = Math.round(imagen.width * escala);
  lienzo.height = Math.round(imagen.height * escala);
  lienzo.getContext("2d")!.drawImage(imagen, 0, 0, lienzo.width, lienzo.height);
  const webp = lienzo.toDataURL("image/webp", 0.9);
  return webp.startsWith("data:image/webp") ? webp : lienzo.toDataURL("image/png");
}

function Logo({ farmacia, onCambio }: { farmacia: Farmacia; onCambio: (f: Farmacia) => void }) {
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [subiendo, setSubiendo] = useState(false);

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    setError("");
    setSubiendo(true);
    try {
      const imagen = await prepararLogo(archivo);
      onCambio(await api<Farmacia>(`/farmacias/${farmacia.id}/logo`, { method: "PUT", body: { imagen } }));
    } catch (err) {
      setError(textoError(err, "No se pudo subir el logo"));
    } finally {
      setSubiendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  }

  async function quitar() {
    setError("");
    try {
      onCambio(await api<Farmacia>(`/farmacias/${farmacia.id}/logo`, { method: "DELETE" }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo quitar el logo");
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <span className="text-[14px] font-semibold text-tinta">Logo</span>
      <LogoFarmacia farmacia={farmacia} tamano={128} />
      <input
        ref={entrada}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        id="logo-archivo"
        onChange={(e) => subir(e.target.files?.[0])}
      />
      <div className="flex gap-2">
        <Boton variante="secundario" onClick={() => entrada.current?.click()} disabled={subiendo}>
          {subiendo ? "Subiendo…" : farmacia.logoVersion ? "Cambiar logo" : "Subir logo"}
        </Boton>
        {farmacia.logoVersion && (
          <Boton variante="secundario" onClick={quitar}>
            Quitar
          </Boton>
        )}
      </div>
      <p className="text-[13px] text-grafito">PNG, JPG o WebP. Sale en el menú, tickets y recetas.</p>
      <Aviso>{error}</Aviso>
    </div>
  );
}

function Acceso({ farmacia, onCambio }: { farmacia: Farmacia; onCambio: (f: Farmacia) => void }) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState("");

  async function cambiar() {
    if (farmacia.activa && !confirmando) {
      setConfirmando(true);
      return;
    }
    setError("");
    try {
      onCambio(await api<Farmacia>(`/farmacias/${farmacia.id}`, { method: "PATCH", body: { activa: !farmacia.activa } }));
      setConfirmando(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo cambiar");
    }
  }

  return (
    <Panel className="flex flex-col gap-3 p-6">
      <p className="max-w-[62ch] text-[15px] text-grafito">
        {farmacia.activa
          ? "Suspensión a mano, aparte de la suscripción: nadie de su equipo podrá entrar hasta que la reactives. No se borra nada."
          : "La farmacia está suspendida: nadie de su equipo puede entrar."}
      </p>
      <div className="flex gap-3">
        <Boton variante={farmacia.activa ? "peligro" : "primario"} onClick={cambiar}>
          {farmacia.activa ? (confirmando ? "Sí, suspender" : "Suspender farmacia") : "Reactivar farmacia"}
        </Boton>
        {confirmando && (
          <Boton variante="secundario" onClick={() => setConfirmando(false)}>
            Cancelar
          </Boton>
        )}
      </div>
      <Aviso>{error}</Aviso>
    </Panel>
  );
}
