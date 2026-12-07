"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Icono } from "@/components/iconos";
import { LogoFarmacia } from "@/components/logo-farmacia";
import { SoloPara } from "@/components/permiso";
import { Aviso, Boton, Campo, Encabezado, Entrada, Etiqueta, Panel, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import {
  estadoFarmacia,
  fechaLarga,
  PERIODOS,
  resumenSuscripcion,
  vencimientoTrasPago,
  type Suscripcion,
} from "@/lib/suscripcion";
import { useLista } from "@/lib/use-lista";

interface Farmacia {
  id: string;
  nombre: string;
  direccion: string | null;
  telefono: string | null;
  activa: boolean;
  logoVersion: string | null;
  suscripcion: Suscripcion;
  equipo: { gerentes: number; doctores: number; cajeros: number };
  gerentes: string[];
}

export default function FarmaciasPage() {
  return (
    <SoloPara roles={["ADMIN"]}>
      <Farmacias />
    </SoloPara>
  );
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

function Farmacias() {
  const { datos, error } = useLista<Farmacia>("/farmacias");
  const [creando, setCreando] = useState(false);

  return (
    <>
      <Encabezado
        titulo="Farmacias"
        descripcion="Entra a una farmacia para editar sus datos, su logo y a todo su equipo."
        accion={
          !creando && (
            <Boton onClick={() => setCreando(true)}>
              <Icono nombre="mas" tamano={18} />
              Nueva farmacia
            </Boton>
          )
        }
      />

      {creando && <NuevaFarmacia onCancelar={() => setCreando(false)} />}

      <Aviso>{error}</Aviso>

      {datos && datos.length === 0 && (
        <Panel className="p-6 text-[15px] text-grafito">
          Todavía no hay farmacias. Crea la primera con el botón Nueva farmacia.
        </Panel>
      )}

      {datos && datos.length > 0 && (
        <Panel>
          <ul className="divide-y divide-linea">
            {datos.map((f) => (
              <li key={f.id}>
                <Link
                  href={`/farmacias/${f.id}`}
                  className="flex flex-wrap items-center gap-4 px-5 py-4 hover:bg-tinta-suave/50"
                >
                  <LogoFarmacia farmacia={f} tamano={52} />
                  <div className="min-w-0 flex-1">
                    <p className="text-[18px] font-semibold text-tinta">{f.nombre}</p>
                    <p className="text-[14px] text-grafito">
                      {[f.direccion, f.telefono].filter(Boolean).join(", ") || "Sin dirección ni teléfono"}
                    </p>
                    <p className="mt-1 text-[14px]">
                      {f.gerentes.length > 0 ? `Gerente: ${f.gerentes.join(", ")}` : "Sin gerente"}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 text-[14px] text-grafito">
                    <Etiqueta tono={estadoFarmacia(f).tono}>{estadoFarmacia(f).texto}</Etiqueta>
                    <span className={f.suscripcion.estado === "POR_VENCER" ? "font-semibold text-minimo" : ""}>
                      {resumenSuscripcion(f.suscripcion).texto}
                    </span>
                    <span>
                      {plural(f.equipo.doctores, "doctor", "doctores")}, {plural(f.equipo.cajeros, "cajero", "cajeros")}
                    </span>
                  </div>
                  <span className="text-[15px] font-semibold text-tinta-2 underline underline-offset-4">Administrar</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

function NuevaFarmacia({ onCancelar }: { onCancelar: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState({
    nombre: "",
    direccion: "",
    telefono: "",
    gerenteNombre: "",
    gerenteUsuario: "",
    gerentePassword: "",
    meses: "12",
    monto: "",
  });
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const creada = await api<{ id: string }>("/farmacias", {
        method: "POST",
        body: {
          nombre: form.nombre,
          direccion: form.direccion,
          telefono: form.telefono,
          gerente: { nombre: form.gerenteNombre, usuario: form.gerenteUsuario, password: form.gerentePassword },
          suscripcion: {
            meses: form.meses === "sin" ? null : Number(form.meses),
            monto: form.monto ? Number(form.monto) : null,
          },
        },
      });
      router.push(`/farmacias/${creada.id}?nueva=1`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear");
      setEnviando(false);
    }
  }

  return (
    <Panel className="mb-6 p-6">
      <form onSubmit={crear} className="flex flex-col gap-6">
        <fieldset className="grid gap-4 md:grid-cols-2">
          <legend className="mb-3 text-[18px] font-bold text-tinta">Datos de la farmacia</legend>
          <Campo etiqueta="Nombre">
            <Entrada value={form.nombre} onChange={set("nombre")} required autoFocus />
          </Campo>
          <Campo etiqueta="Teléfono">
            <Entrada value={form.telefono} onChange={set("telefono")} inputMode="tel" />
          </Campo>
          <div className="md:col-span-2">
            <Campo etiqueta="Dirección">
              <Entrada value={form.direccion} onChange={set("direccion")} />
            </Campo>
          </div>
        </fieldset>

        <fieldset className="grid gap-4 md:grid-cols-3">
          <legend className="mb-3 text-[18px] font-bold text-tinta">Su gerente</legend>
          <Campo etiqueta="Nombre completo">
            <Entrada value={form.gerenteNombre} onChange={set("gerenteNombre")} required />
          </Campo>
          <Campo etiqueta="Usuario" ayuda="Con este nombre va a entrar">
            <Entrada
              value={form.gerenteUsuario}
              onChange={set("gerenteUsuario")}
              autoCapitalize="none"
              spellCheck={false}
              required
            />
          </Campo>
          <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres">
            <Entrada
              type="text"
              autoComplete="new-password"
              value={form.gerentePassword}
              onChange={set("gerentePassword")}
              required
            />
          </Campo>
        </fieldset>

        <fieldset className="grid gap-4 md:grid-cols-3">
          <legend className="mb-3 text-[18px] font-bold text-tinta">Pago inicial</legend>
          <Campo etiqueta="Pagó">
            <Selector value={form.meses} onChange={set("meses")}>
              {PERIODOS.map((p) => (
                <option key={p.meses} value={p.meses}>
                  {p.nombre}
                </option>
              ))}
              <option value="sin">Ilimitada (nunca se vence)</option>
            </Selector>
          </Campo>
          <Campo etiqueta="Monto (opcional)" ayuda="En pesos">
            <Entrada
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={form.monto}
              onChange={set("monto")}
              placeholder="0.00"
            />
          </Campo>
          <p className="self-center text-[15px] md:col-span-3">
            {form.meses === "sin" ? (
              "No se vencerá nunca. Si es de regalo, deja el monto vacío."
            ) : (
              <>
                Vencerá el <strong>{fechaLarga(vencimientoTrasPago(null, Number(form.meses)))}</strong>.
                Ese día se bloquea sola si no registras otro pago.
              </>
            )}
          </p>
        </fieldset>

        <Aviso>{error}</Aviso>
        <div className="flex gap-3">
          <Boton type="submit" disabled={enviando}>
            {enviando ? "Creando…" : "Crear farmacia"}
          </Boton>
          <Boton type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        </div>
      </form>
    </Panel>
  );
}
