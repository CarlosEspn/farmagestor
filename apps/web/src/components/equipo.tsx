"use client";

import { useState, type FormEvent } from "react";
import { CambiarPassword } from "@/components/cambiar-password";
import { Aviso, Boton, Campo, Entrada, Etiqueta, Panel, Selector } from "@/components/ui";
import { api, NOMBRE_ROL, type Rol } from "@/lib/api";
import { useLista } from "@/lib/use-lista";
import { textoError, useMensaje } from "@/lib/use-mensaje";

export type RolFarmacia = Exclude<Rol, "ADMIN">;

interface Miembro {
  id: string;
  nombre: string;
  usuario: string;
  rol: RolFarmacia;
  activo: boolean;
  cedula: string | null;
  institucionCedula: string | null;
  especialidad: string | null;
  domicilioConsultorio: string | null;
  telefonoConsultorio: string | null;
}

const CAMPOS_DOCTOR = [
  "cedula",
  "institucionCedula",
  "especialidad",
  "domicilioConsultorio",
  "telefonoConsultorio",
] as const;
type DatosDoctor = Record<(typeof CAMPOS_DOCTOR)[number], string>;
const doctorVacio: DatosDoctor = {
  cedula: "",
  institucionCedula: "",
  especialidad: "",
  domicilioConsultorio: "",
  telefonoConsultorio: "",
};

const GRUPOS: { rol: RolFarmacia; titulo: string; agregar: string; vacio: string; explicacion: string }[] = [
  {
    rol: "GERENTE",
    titulo: "Gerentes",
    agregar: "Agregar gerente",
    vacio: "Esta farmacia no tiene gerente.",
    explicacion: "Manejan el inventario, la caja y el equipo de la farmacia.",
  },
  {
    rol: "DOCTOR",
    titulo: "Doctores",
    agregar: "Agregar doctor",
    vacio: "Todavía no hay doctores.",
    explicacion: "Registran consultas y hacen recetas.",
  },
  {
    rol: "CAJERO",
    titulo: "Cajeros",
    agregar: "Agregar cajero",
    vacio: "Todavía no hay cajeros.",
    explicacion: "Cobran e imprimen tickets.",
  },
];

/**
 * Administra al equipo de una farmacia. La usan el admin (puede con todos)
 * y el gerente (solo cajeros y doctores); el servidor revisa lo mismo.
 */
export function Equipo({ ruta, rolesEditables }: { ruta: string; rolesEditables: RolFarmacia[] }) {
  const { datos, error, recargar } = useLista<Miembro>(ruta);

  return (
    <div className="flex flex-col gap-6">
      <Aviso>{error}</Aviso>
      {datos &&
        GRUPOS.filter((g) => rolesEditables.includes(g.rol) || datos.some((m) => m.rol === g.rol)).map((g) => (
          <Grupo
            key={g.rol}
            grupo={g}
            ruta={ruta}
            miembros={datos.filter((m) => m.rol === g.rol)}
            rolesEditables={rolesEditables}
            onCambio={recargar}
          />
        ))}
    </div>
  );
}

function Grupo({
  grupo,
  ruta,
  miembros,
  rolesEditables,
  onCambio,
}: {
  grupo: (typeof GRUPOS)[number];
  ruta: string;
  miembros: Miembro[];
  rolesEditables: RolFarmacia[];
  onCambio: () => Promise<void>;
}) {
  const [agregando, setAgregando] = useState(false);
  const [mensaje, setMensaje] = useMensaje(6000);
  const editable = rolesEditables.includes(grupo.rol);

  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-linea px-5 py-4">
        <div>
          <h3 className="text-[19px] font-bold text-tinta">
            {grupo.titulo} <span className="font-normal text-grafito">({miembros.length})</span>
          </h3>
          <p className="text-[14px] text-grafito">{grupo.explicacion}</p>
        </div>
        {editable && !agregando && (
          <Boton
            variante="secundario"
            onClick={() => {
              setMensaje(null);
              setAgregando(true);
            }}
          >
            {grupo.agregar}
          </Boton>
        )}
      </div>

      {mensaje && (
        <div className="border-b border-linea px-5 py-3">
          <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>
        </div>
      )}

      {agregando && (
        <NuevoMiembro
          rol={grupo.rol}
          ruta={ruta}
          onCancelar={() => setAgregando(false)}
          onCreado={async (nombre, usuario) => {
            setAgregando(false);
            setMensaje({ tipo: "ok", texto: `Listo: ${nombre} ya puede entrar con el usuario ${usuario}.` });
            await onCambio();
          }}
        />
      )}

      {miembros.length === 0 && !agregando && <p className="px-5 py-4 text-[15px] text-grafito">{grupo.vacio}</p>}

      <ul className="divide-y divide-linea">
        {miembros.map((m) => (
          <FilaMiembro
            key={m.id}
            miembro={m}
            ruta={ruta}
            editable={editable}
            rolesEditables={rolesEditables}
            onCambio={onCambio}
          />
        ))}
      </ul>
    </Panel>
  );
}

function CamposDoctor({ valores, onCambio }: { valores: DatosDoctor; onCambio: (k: keyof DatosDoctor, v: string) => void }) {
  return (
    <fieldset className="grid gap-4 md:col-span-2 md:grid-cols-2">
      <legend className="mb-1 text-[15px] font-bold text-tinta">Datos que salen impresos en la receta</legend>
      <Campo etiqueta="Cédula profesional" ayuda="Obligatoria para recetar">
        <Entrada value={valores.cedula} onChange={(e) => onCambio("cedula", e.target.value)} inputMode="numeric" />
      </Campo>
      <Campo etiqueta="Institución que expidió la cédula">
        <Entrada value={valores.institucionCedula} onChange={(e) => onCambio("institucionCedula", e.target.value)} />
      </Campo>
      <Campo etiqueta="Especialidad">
        <Entrada
          value={valores.especialidad}
          onChange={(e) => onCambio("especialidad", e.target.value)}
          placeholder="Medicina general"
        />
      </Campo>
      <Campo etiqueta="Teléfono del consultorio">
        <Entrada
          value={valores.telefonoConsultorio}
          onChange={(e) => onCambio("telefonoConsultorio", e.target.value)}
          inputMode="tel"
        />
      </Campo>
      <div className="md:col-span-2">
        <Campo etiqueta="Domicilio del consultorio">
          <Entrada
            value={valores.domicilioConsultorio}
            onChange={(e) => onCambio("domicilioConsultorio", e.target.value)}
          />
        </Campo>
      </div>
    </fieldset>
  );
}

function NuevoMiembro({
  rol,
  ruta,
  onCancelar,
  onCreado,
}: {
  rol: RolFarmacia;
  ruta: string;
  onCancelar: () => void;
  onCreado: (nombre: string, usuario: string) => Promise<void>;
}) {
  const [form, setForm] = useState({ nombre: "", usuario: "", password: "" });
  const [doctor, setDoctor] = useState(doctorVacio);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function crear(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const creado = await api<Miembro>(ruta, {
        method: "POST",
        body: { ...form, rol, ...(rol === "DOCTOR" ? doctor : {}) },
      });
      await onCreado(creado.nombre, creado.usuario);
    } catch (err) {
      setError(textoError(err, "No se pudo crear"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={crear} className="grid gap-4 border-b border-linea bg-papel/60 px-5 py-5 md:grid-cols-2">
      <p className="text-[16px] font-bold text-tinta md:col-span-2">Nuevo {NOMBRE_ROL[rol].toLowerCase()}</p>
      <div className="md:col-span-2">
        <Campo etiqueta="Nombre completo">
          <Entrada value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required autoFocus />
        </Campo>
      </div>
      <Campo etiqueta="Usuario" ayuda="Con este nombre va a entrar">
        <Entrada
          value={form.usuario}
          onChange={(e) => setForm({ ...form, usuario: e.target.value })}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </Campo>
      <Campo etiqueta="Contraseña" ayuda="Mínimo 8 caracteres">
        <Entrada
          type="text"
          autoComplete="new-password"
          value={form.password}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
          required
        />
      </Campo>
      {rol === "DOCTOR" && <CamposDoctor valores={doctor} onCambio={(k, v) => setDoctor((d) => ({ ...d, [k]: v }))} />}
      {error && (
        <div className="md:col-span-2">
          <Aviso>{error}</Aviso>
        </div>
      )}
      <div className="flex gap-3 md:col-span-2">
        <Boton type="submit" disabled={enviando}>
          {enviando ? "Creando…" : `Crear ${NOMBRE_ROL[rol].toLowerCase()}`}
        </Boton>
        <Boton type="button" variante="secundario" onClick={onCancelar}>
          Cancelar
        </Boton>
      </div>
    </form>
  );
}

function FilaMiembro({
  miembro: m,
  ruta,
  editable,
  rolesEditables,
  onCambio,
}: {
  miembro: Miembro;
  ruta: string;
  editable: boolean;
  rolesEditables: RolFarmacia[];
  onCambio: () => Promise<void>;
}) {
  const [abierto, setAbierto] = useState(false);

  return (
    <li>
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div>
          <p className="text-[17px] font-semibold text-tinta">{m.nombre}</p>
          <p className="text-[14px] text-grafito">
            Entra como {m.usuario}
            {m.rol === "DOCTOR" && m.cedula ? `, cédula ${m.cedula}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-4">
          <Etiqueta activo={m.activo}>{m.activo ? "Activo" : "Desactivado"}</Etiqueta>
          {editable ? (
            <Boton variante="secundario" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto}>
              {abierto ? "Cerrar" : "Editar"}
            </Boton>
          ) : (
            <span className="text-[13px] text-grafito">Lo maneja el administrador</span>
          )}
        </div>
      </div>

      {abierto && editable && (
        <div className="flex flex-col gap-6 border-t border-linea bg-papel/60 px-5 py-5">
          <EditarMiembro miembro={m} ruta={ruta} rolesEditables={rolesEditables} onGuardado={onCambio} />
          <hr className="border-linea" />
          <CambiarPassword ruta={`${ruta}/${m.id}/password`} nombre={m.nombre} />
          <hr className="border-linea" />
          <ActivarCuenta miembro={m} ruta={ruta} onCambio={onCambio} />
        </div>
      )}
    </li>
  );
}

function EditarMiembro({
  miembro,
  ruta,
  rolesEditables,
  onGuardado,
}: {
  miembro: Miembro;
  ruta: string;
  rolesEditables: RolFarmacia[];
  onGuardado: () => Promise<void>;
}) {
  const doctorDe = (m: Miembro) => Object.fromEntries(CAMPOS_DOCTOR.map((k) => [k, m[k] ?? ""])) as DatosDoctor;
  const [form, setForm] = useState({ nombre: miembro.nombre, usuario: miembro.usuario, rol: miembro.rol });
  const [doctor, setDoctor] = useState<DatosDoctor>(doctorDe(miembro));
  const [mensaje, setMensaje] = useMensaje();
  const [guardando, setGuardando] = useState(false);

  // Solo se puede guardar si algo cambió respecto a lo que está guardado.
  const original = doctorDe(miembro);
  const hayCambios =
    form.nombre !== miembro.nombre ||
    form.usuario !== miembro.usuario ||
    form.rol !== miembro.rol ||
    (form.rol === "DOCTOR" && CAMPOS_DOCTOR.some((k) => doctor[k] !== original[k]));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setMensaje(null);
    setGuardando(true);
    try {
      await api(`${ruta}/${miembro.id}`, {
        method: "PATCH",
        body: { ...form, ...(form.rol === "DOCTOR" ? doctor : {}) },
      });
      await onGuardado();
      setMensaje({ tipo: "ok", texto: "Cambios guardados" });
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar") });
    } finally {
      setGuardando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="grid gap-4 md:grid-cols-2">
      <Campo etiqueta="Nombre completo">
        <Entrada value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} required />
      </Campo>
      <Campo etiqueta="Usuario">
        <Entrada
          value={form.usuario}
          onChange={(e) => setForm({ ...form, usuario: e.target.value })}
          autoCapitalize="none"
          spellCheck={false}
          required
        />
      </Campo>
      {rolesEditables.length > 1 && (
        <Campo etiqueta="Rol">
          <Selector value={form.rol} onChange={(e) => setForm({ ...form, rol: e.target.value as RolFarmacia })}>
            {rolesEditables.map((r) => (
              <option key={r} value={r}>
                {NOMBRE_ROL[r]}
              </option>
            ))}
          </Selector>
        </Campo>
      )}
      {form.rol === "DOCTOR" && (
        <CamposDoctor valores={doctor} onCambio={(k, v) => setDoctor((d) => ({ ...d, [k]: v }))} />
      )}
      <div className="flex flex-wrap items-center gap-3 md:col-span-2">
        <Boton type="submit" disabled={guardando || !hayCambios}>
          {guardando ? "Guardando…" : "Guardar cambios"}
        </Boton>
        {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
      </div>
    </form>
  );
}

function ActivarCuenta({ miembro: m, ruta, onCambio }: { miembro: Miembro; ruta: string; onCambio: () => Promise<void> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [mensaje, setMensaje] = useMensaje();

  async function cambiar() {
    // Desactivar pide confirmación; activar no.
    if (m.activo && !confirmando) {
      setConfirmando(true);
      return;
    }
    setMensaje(null);
    setEnviando(true);
    try {
      await api(`${ruta}/${m.id}`, { method: "PATCH", body: { activo: !m.activo } });
      await onCambio();
      setConfirmando(false);
      setMensaje({ tipo: "ok", texto: m.activo ? `${m.nombre} ya no puede entrar.` : `${m.nombre} ya puede entrar.` });
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo cambiar") });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <span className="text-[14px] font-semibold text-tinta">Acceso</span>
      <p className="text-[14px] text-grafito">
        {confirmando
          ? `¿Seguro? ${m.nombre} ya no podrá entrar hasta que reactives su cuenta.`
          : m.activo
            ? "Si desactivas la cuenta ya no podrá entrar. Su historial se conserva."
            : "Esta cuenta está desactivada. Puedes volver a darle acceso."}
      </p>
      <div className="flex flex-wrap gap-3">
        <Boton variante={m.activo ? "peligro" : "primario"} onClick={cambiar} disabled={enviando}>
          {m.activo ? (confirmando ? "Sí, desactivar" : "Desactivar cuenta") : "Activar cuenta"}
        </Boton>
        {confirmando && (
          <Boton variante="secundario" onClick={() => setConfirmando(false)}>
            Cancelar
          </Boton>
        )}
      </div>
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
    </div>
  );
}
