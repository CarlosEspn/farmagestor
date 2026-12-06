"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { Aviso, Boton, Campo, Entrada, Etiqueta, Panel, Selector } from "@/components/ui";
import { api } from "@/lib/api";
import {
  corregirTemperatura,
  edad,
  errorSigno,
  formatoPresion,
  instruccion,
  nombreSexo,
  numeroDe,
  SIGNOS,
  posibleAlergia,
  precioPorUnidad,
  saleMasBarato,
  VIAS,
  type ItemReceta,
  type Medicamento,
  type Paciente,
  type PacienteResumen,
  type Sexo,
  type SignosVitales,
  type Similares,
  type VersionReceta,
} from "@/lib/consultorio";
import { fechaHora, pesos } from "@/lib/dinero";
import { descripcion } from "@/lib/productos";
import { hoy } from "@/lib/suscripcion";
import { textoError } from "@/lib/use-mensaje";

const estiloArea =
  "min-h-20 rounded-xl border border-linea bg-superficie px-3 py-2 text-[15px] text-texto placeholder:text-grafito/70 focus:border-tinta-2";

export function AreaTexto({ className = "", ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={`${estiloArea} ${className}`} {...props} />;
}

/** Título con flecha para regresar. */
export function EncabezadoVolver({
  href,
  etiquetaVolver,
  titulo,
  descripcion: texto,
  accion,
}: {
  href: string;
  etiquetaVolver: string;
  titulo: string;
  descripcion?: ReactNode;
  accion?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-center gap-4 print:hidden">
      <Link
        href={href}
        aria-label={etiquetaVolver}
        title={etiquetaVolver}
        className="grid size-10 shrink-0 place-items-center rounded-full border border-linea bg-superficie text-tinta hover:border-tinta-2"
      >
        <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
          <path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="text-[28px] leading-tight font-bold text-tinta">{titulo}</h1>
        {texto && <p className="text-[15px] text-grafito">{texto}</p>}
      </div>
      {accion}
    </header>
  );
}

export function EnlaceBoton({
  href,
  children,
  primario = false,
}: {
  href: string;
  children: ReactNode;
  primario?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`inline-flex h-11 items-center gap-2 rounded-xl px-4 text-[15px] font-semibold ${
        primario
          ? "bg-acento text-sobre-color shadow-[0_6px_18px_var(--brillo-1)] hover:bg-acento-2"
          : "border border-linea bg-superficie text-tinta hover:border-acento"
      }`}
    >
      {children}
    </Link>
  );
}

/** "Femenino, 34 años" */
export const datosPaciente = (p: Pick<Paciente, "sexo" | "fechaNacimiento">) =>
  [nombreSexo(p.sexo), edad(p.fechaNacimiento)].filter(Boolean).join(", ");

/** Aviso de alergias: va en todas las pantallas donde se receta. */
export function AvisoAlergias({ alergias }: { alergias: string | null }) {
  if (!alergias) return null;
  return (
    <p className="rounded-xl border border-agotado/30 bg-agotado/5 px-3 py-2 text-[15px] font-semibold text-agotado">
      Alergias: {alergias}
    </p>
  );
}

// ---------- Paciente ----------

interface DatosPaciente {
  nombre: string;
  sexo: "" | Sexo;
  fechaNacimiento: string;
  telefono: string;
  domicilio: string;
  alergias: string;
  notas: string;
}

const pacienteVacio: DatosPaciente = {
  nombre: "",
  sexo: "",
  fechaNacimiento: "",
  telefono: "",
  domicilio: "",
  alergias: "",
  notas: "",
};

/** Alta o edición de un paciente. */
export function FormPaciente({
  paciente,
  nombreInicial = "",
  onGuardado,
  onCancelar,
}: {
  paciente?: Paciente;
  nombreInicial?: string;
  onGuardado: (p: Paciente) => void;
  onCancelar?: () => void;
}) {
  const [datos, setDatos] = useState<DatosPaciente>(
    paciente
      ? {
          nombre: paciente.nombre,
          sexo: paciente.sexo ?? "",
          fechaNacimiento: paciente.fechaNacimiento ?? "",
          telefono: paciente.telefono ?? "",
          domicilio: paciente.domicilio ?? "",
          alergias: paciente.alergias ?? "",
          notas: paciente.notas ?? "",
        }
      : { ...pacienteVacio, nombre: nombreInicial },
  );
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const cambiar = (campo: keyof DatosPaciente) => (e: { target: { value: string } }) =>
    setDatos((d) => ({ ...d, [campo]: e.target.value }));

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setError("");
    const cuerpo = {
      ...datos,
      sexo: datos.sexo || null,
      fechaNacimiento: datos.fechaNacimiento || null,
    };
    try {
      const guardado = paciente
        ? await api<Paciente>(`/consultorio/pacientes/${paciente.id}`, { method: "PATCH", body: cuerpo })
        : await api<Paciente>("/consultorio/pacientes", { method: "POST", body: cuerpo });
      onGuardado(guardado);
    } catch (err) {
      setError(textoError(err, "No se pudo guardar el paciente"));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="@container flex flex-col gap-4">
      <Campo etiqueta="Nombre completo">
        <Entrada value={datos.nombre} onChange={cambiar("nombre")} required minLength={2} autoFocus={!paciente} />
      </Campo>
      <div className="grid gap-4 @lg:grid-cols-3">
        <Campo etiqueta="Sexo">
          <Selector value={datos.sexo} onChange={cambiar("sexo")}>
            <option value="">Sin indicar</option>
            <option value="FEMENINO">Femenino</option>
            <option value="MASCULINO">Masculino</option>
          </Selector>
        </Campo>
        <Campo etiqueta="Fecha de nacimiento" ayuda={datos.fechaNacimiento ? edad(datos.fechaNacimiento) : "La edad sale sola"}>
          <Entrada type="date" min="1900-01-01" max={hoy()} value={datos.fechaNacimiento} onChange={cambiar("fechaNacimiento")} />
        </Campo>
        <Campo etiqueta="Teléfono">
          <Entrada type="tel" value={datos.telefono} onChange={cambiar("telefono")} />
        </Campo>
      </div>
      <Campo etiqueta="Alergias" ayuda="Se muestran en rojo al hacer la receta. Déjalo vacío si no tiene.">
        <Entrada value={datos.alergias} onChange={cambiar("alergias")} placeholder="Penicilina, sulfas…" />
      </Campo>
      <Campo etiqueta="Domicilio">
        <Entrada value={datos.domicilio} onChange={cambiar("domicilio")} />
      </Campo>
      <Campo etiqueta="Antecedentes y notas">
        <AreaTexto value={datos.notas} onChange={cambiar("notas")} placeholder="Enfermedades crónicas, cirugías, medicamentos que toma…" />
      </Campo>
      <Aviso>{error}</Aviso>
      <div className="flex flex-wrap gap-2">
        <Boton type="submit" disabled={enviando}>
          {enviando ? "Guardando…" : paciente ? "Guardar cambios" : "Guardar paciente"}
        </Boton>
        {onCancelar && (
          <Boton type="button" variante="secundario" onClick={onCancelar}>
            Cancelar
          </Boton>
        )}
      </div>
    </form>
  );
}

/** Busca pacientes mientras escriben. */
export function usePacientes(texto: string) {
  const [lista, setLista] = useState<PacienteResumen[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let vigente = true;
    const t = setTimeout(
      () => {
        api<PacienteResumen[]>(`/consultorio/pacientes?buscar=${encodeURIComponent(texto.trim())}`)
          .then((r) => {
            if (!vigente) return;
            setLista(r);
            setError("");
          })
          .catch((e) => vigente && setError(textoError(e, "No se pudo buscar")));
      },
      texto ? 250 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto]);
  return { lista, error };
}

// ---------- Nota médica ----------

export interface DatosConsulta {
  motivo: string;
  pesoKg: string;
  tallaCm: string;
  temperaturaC: string;
  presionArterial: string;
  frecuenciaCardiaca: string;
  frecuenciaRespiratoria: string;
  saturacionOxigeno: string;
  exploracion: string;
  diagnostico: string;
  notas: string;
}

export const consultaVacia: DatosConsulta = {
  motivo: "",
  pesoKg: "",
  tallaCm: "",
  temperaturaC: "",
  presionArterial: "",
  frecuenciaCardiaca: "",
  frecuenciaRespiratoria: "",
  saturacionOxigeno: "",
  exploracion: "",
  diagnostico: "",
  notas: "",
};

export function datosDeConsulta(c: SignosVitales & { motivo: string; exploracion: string | null; diagnostico: string | null; notas: string | null }): DatosConsulta {
  const t = (v: string | number | null) => (v === null ? "" : String(Number(v)));
  return {
    motivo: c.motivo,
    pesoKg: t(c.pesoKg),
    tallaCm: t(c.tallaCm),
    temperaturaC: t(c.temperaturaC),
    presionArterial: c.presionArterial ?? "",
    frecuenciaCardiaca: t(c.frecuenciaCardiaca),
    frecuenciaRespiratoria: t(c.frecuenciaRespiratoria),
    saturacionOxigeno: t(c.saturacionOxigeno),
    exploracion: c.exploracion ?? "",
    diagnostico: c.diagnostico ?? "",
    notas: c.notas ?? "",
  };
}

/** Lo que se manda al servidor: los números vacíos van como null. */
export function cuerpoConsulta(d: DatosConsulta) {
  const n = (v: string) => numeroDe(v);
  return {
    motivo: d.motivo,
    pesoKg: n(d.pesoKg),
    tallaCm: n(d.tallaCm),
    temperaturaC: n(d.temperaturaC),
    presionArterial: d.presionArterial.trim() || null,
    frecuenciaCardiaca: n(d.frecuenciaCardiaca),
    frecuenciaRespiratoria: n(d.frecuenciaRespiratoria),
    saturacionOxigeno: n(d.saturacionOxigeno),
    exploracion: d.exploracion,
    diagnostico: d.diagnostico,
    notas: d.notas,
  };
}

/** Índice de masa corporal con una cifra decimal. */
export function imc(pesoKg: string | number | null, tallaCm: string | number | null): string {
  const a = (v: string | number | null) => (typeof v === "string" ? (numeroDe(v) ?? 0) : Number(v));
  const p = a(pesoKg);
  const t = a(tallaCm) / 100;
  if (!p || !t) return "";
  return (p / (t * t)).toFixed(1);
}

export function CamposConsulta({ datos, onChange }: { datos: DatosConsulta; onChange: (d: DatosConsulta) => void }) {
  const cambiar = (campo: keyof DatosConsulta) => (e: { target: { value: string } }) =>
    onChange({ ...datos, [campo]: e.target.value });
  // Los errores de un signo se muestran al salir del campo, no mientras escriben.
  const [revisados, setRevisados] = useState<Set<string>>(new Set());
  const indice = imc(datos.pesoKg, datos.tallaCm);
  return (
    <div className="flex flex-col gap-5">
      <Campo etiqueta="Motivo de la consulta">
        <AreaTexto value={datos.motivo} onChange={cambiar("motivo")} required minLength={3} placeholder="Qué siente y desde cuándo" />
      </Campo>
      <fieldset className="@container">
        <legend className="mb-2 text-[14px] font-semibold text-tinta">
          Signos vitales <span className="font-normal text-grafito">(los que tomes)</span>
        </legend>
        <div className="grid grid-cols-2 gap-3 @lg:grid-cols-4">
          {SIGNOS.map((s) => {
            const esPresion = s.campo === "presionArterial";
            const error = revisados.has(s.campo) ? errorSigno(s.campo, datos[s.campo]) : "";
            return (
              <label key={s.campo} className="flex flex-col gap-1">
                <span className="text-[13px] text-grafito">{s.etiqueta}</span>
                <span
                  className={`flex items-center rounded-xl border bg-superficie focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-tinta-2 ${
                    error ? "border-agotado" : "border-linea"
                  }`}
                >
                  {/* Campo de texto (no "number"): así el celular acepta coma o punto y la presión lleva diagonal. */}
                  <input
                    type="text"
                    inputMode={esPresion || !s.decimales ? "numeric" : "decimal"}
                    autoComplete="off"
                    value={datos[s.campo]}
                    onChange={(e) => {
                      const v = esPresion ? formatoPresion(e.target.value) : e.target.value;
                      onChange({ ...datos, [s.campo]: v });
                    }}
                    onBlur={() => {
                      if (s.campo === "temperaturaC") {
                        const corregida = corregirTemperatura(datos.temperaturaC);
                        if (corregida !== datos.temperaturaC) onChange({ ...datos, temperaturaC: corregida });
                      }
                      setRevisados((r) => new Set(r).add(s.campo));
                    }}
                    placeholder={esPresion ? "120/80" : undefined}
                    aria-invalid={!!error}
                    aria-describedby={error ? `error-${s.campo}` : undefined}
                    className="h-10 w-full min-w-0 rounded-xl bg-transparent px-3 text-[15px] outline-none focus-visible:outline-none"
                  />
                  <span className="pr-3 text-[13px] text-grafito">{s.unidad}</span>
                </span>
                {error && (
                  <span id={`error-${s.campo}`} className="text-[12px] font-semibold text-agotado">
                    {error}
                  </span>
                )}
              </label>
            );
          })}
          <div className="flex flex-col gap-1">
            <span className="text-[13px] text-grafito">IMC</span>
            <span className="flex h-10 items-center px-1 text-[15px] font-semibold text-tinta">{indice || "—"}</span>
          </div>
        </div>
      </fieldset>
      <Campo etiqueta="Exploración física">
        <AreaTexto value={datos.exploracion} onChange={cambiar("exploracion")} />
      </Campo>
      <Campo etiqueta="Diagnóstico">
        <AreaTexto value={datos.diagnostico} onChange={cambiar("diagnostico")} className="min-h-14" />
      </Campo>
      <Campo etiqueta="Plan y notas" ayuda="No salen en la receta.">
        <AreaTexto value={datos.notas} onChange={cambiar("notas")} />
      </Campo>
    </div>
  );
}

// ---------- Receta ----------

/** Un renglón de la receta mientras se arma. `producto` trae lo que hay hoy en la farmacia. */
export interface Renglon {
  clave: string;
  productoId: string | null;
  medicamento: string;
  dosis: string;
  frecuencia: string;
  duracion: string;
  via: string;
  cantidad: string;
  indicaciones: string;
  producto: Medicamento | null;
}

export interface Receta {
  indicaciones: string;
  renglones: Renglon[];
}

export const recetaVacia: Receta = { indicaciones: "", renglones: [] };

let contador = 0;
const nuevaClave = () => `r${Date.now().toString(36)}${(contador++).toString(36)}`;

/** "Tempra (Paracetamol) 500 mg Tabletas, caja con 20" */
export function nombreParaReceta(p: Pick<Medicamento, "nombre" | "sustanciaActiva" | "concentracion" | "presentacion">) {
  const sustancia = p.sustanciaActiva?.trim();
  const nombre =
    sustancia && !p.nombre.toLowerCase().includes(sustancia.toLowerCase()) ? `${p.nombre} (${sustancia})` : p.nombre;
  return [nombre, p.concentracion, p.presentacion].filter(Boolean).join(" ");
}

export function renglonDeProducto(p: Medicamento): Renglon {
  return {
    clave: nuevaClave(),
    productoId: p.id,
    medicamento: nombreParaReceta(p),
    dosis: "",
    frecuencia: "",
    duracion: "",
    via: "Oral",
    cantidad: "1",
    indicaciones: "",
    producto: p,
  };
}

/** Medicamento que no está en el inventario: se escribe tal cual. */
export const renglonLibre = (texto: string): Renglon => ({
  clave: nuevaClave(),
  productoId: null,
  medicamento: texto,
  dosis: "",
  frecuencia: "",
  duracion: "",
  via: "",
  cantidad: "1",
  indicaciones: "",
  producto: null,
});

export function renglonesDeItems(items: ItemReceta[], productos: Medicamento[]): Renglon[] {
  return items.map((i) => ({
    clave: nuevaClave(),
    productoId: i.productoId,
    medicamento: i.medicamento,
    dosis: i.dosis ?? "",
    frecuencia: i.frecuencia ?? "",
    duracion: i.duracion ?? "",
    via: i.via ?? "",
    cantidad: String(i.cantidad),
    indicaciones: i.indicaciones ?? "",
    producto: productos.find((p) => p.id === i.productoId) ?? null,
  }));
}

/** Lo que se manda al servidor. */
export const cuerpoReceta = (r: Receta) => ({
  indicaciones: r.indicaciones,
  items: r.renglones.map((x) => ({
    productoId: x.productoId,
    medicamento: x.medicamento,
    dosis: x.dosis,
    frecuencia: x.frecuencia,
    duracion: x.duracion,
    via: x.via,
    cantidad: Number(x.cantidad) || 1,
    indicaciones: x.indicaciones,
  })),
});

/** Cómo está la existencia de un medicamento recetado. */
export function estadoRecetado(producto: Medicamento | null, cantidad: number) {
  if (!producto) return { tono: "neutro" as const, texto: "No está en el inventario de la farmacia", falta: false };
  if (producto.existencia <= 0) return { tono: "peligro" as const, texto: "Agotado en la farmacia", falta: true };
  if (producto.existencia < cantidad) {
    return { tono: "alerta" as const, texto: `Solo hay ${producto.existencia} en la farmacia`, falta: true };
  }
  return { tono: "ok" as const, texto: `Hay ${producto.existencia} en la farmacia`, falta: false };
}

/** Busca en el inventario y arma la receta, avisando de lo agotado y proponiendo similares. */
export function ArmadorReceta({
  receta,
  onChange,
  alergias,
}: {
  receta: Receta;
  onChange: (r: Receta) => void;
  alergias: string | null;
}) {
  const recetaRef = useRef(receta);
  recetaRef.current = receta;
  const cambiarRenglones = (fn: (r: Renglon[]) => Renglon[]) =>
    onChange({ ...recetaRef.current, renglones: fn(recetaRef.current.renglones) });

  function agregar(r: Renglon) {
    cambiarRenglones((actual) => [...actual, r]);
  }

  return (
    <div className="flex flex-col gap-4">
      <AvisoAlergias alergias={alergias} />
      <BuscadorMedicamento
        alergias={alergias}
        onElegir={(p) => agregar(renglonDeProducto(p))}
        onLibre={(texto) => agregar(renglonLibre(texto))}
      />

      {receta.renglones.length === 0 ? (
        <p className="rounded-xl border border-dashed border-linea px-4 py-6 text-center text-[15px] text-grafito">
          Busca el primer medicamento. Si no agregas ninguno, la consulta se guarda sin receta.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {receta.renglones.map((r, i) => (
            <RenglonReceta
              key={r.clave}
              numero={i + 1}
              renglon={r}
              alergias={alergias}
              onChange={(nuevo) => cambiarRenglones((actual) => actual.map((x) => (x.clave === r.clave ? nuevo : x)))}
              onQuitar={() => cambiarRenglones((actual) => actual.filter((x) => x.clave !== r.clave))}
            />
          ))}
        </ol>
      )}

      <Campo etiqueta="Indicaciones generales" ayuda="Salen al final de la receta.">
        <AreaTexto
          value={receta.indicaciones}
          onChange={(e) => onChange({ ...recetaRef.current, indicaciones: e.target.value })}
          placeholder="Dieta, reposo, cuándo regresar a revisión…"
          className="min-h-14"
        />
      </Campo>
    </div>
  );
}

function BuscadorMedicamento({
  alergias,
  onElegir,
  onLibre,
}: {
  alergias: string | null;
  onElegir: (p: Medicamento) => void;
  onLibre: (texto: string) => void;
}) {
  const [texto, setTexto] = useState("");
  const [resultados, setResultados] = useState<Medicamento[]>([]);
  const [buscado, setBuscado] = useState("");
  const [resaltado, setResaltado] = useState(0);
  const [error, setError] = useState("");
  const entrada = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2) {
      setResultados([]);
      setBuscado("");
      return;
    }
    let vigente = true;
    const t = setTimeout(() => {
      api<Medicamento[]>(`/consultorio/medicamentos?buscar=${encodeURIComponent(q)}`)
        .then((r) => {
          if (!vigente) return;
          setResultados(r);
          setBuscado(q);
          setResaltado(0);
          setError("");
        })
        .catch((e) => vigente && setError(textoError(e, "No se pudo buscar")));
    }, 200);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [texto]);

  const q = texto.trim();
  // La última opción siempre es escribirlo tal cual, aunque no esté en el inventario.
  const opciones = q.length >= 2 && buscado === q ? resultados.length + 1 : 0;

  function elegir(i: number) {
    if (i < resultados.length) onElegir(resultados[i]);
    else onLibre(q);
    setTexto("");
    setResultados([]);
    entrada.current?.focus();
  }

  function alTeclear(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!opciones) return;
      const paso = e.key === "ArrowDown" ? 1 : -1;
      setResaltado((i) => (i + paso + opciones) % opciones);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (opciones) elegir(resaltado);
    } else if (e.key === "Escape") {
      setTexto("");
    }
  }

  return (
    <div className="relative">
      <label htmlFor="buscar-medicamento" className="mb-1.5 block text-[14px] font-semibold text-tinta">
        Agregar medicamento
      </label>
      <Entrada
        id="buscar-medicamento"
        ref={entrada}
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={alTeclear}
        placeholder="Nombre, sustancia activa o tipo (analgésico, antibiótico…)"
        autoComplete="off"
        className="w-full"
        role="combobox"
        aria-expanded={opciones > 0}
        aria-controls="opciones-medicamento"
      />
      <Aviso>{error}</Aviso>
      {opciones > 0 && (
        <ul
          id="opciones-medicamento"
          role="listbox"
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-96 divide-y divide-linea overflow-auto rounded-2xl border border-linea bg-superficie shadow-lg"
        >
          {resultados.map((p, i) => {
            const e = estadoRecetado(p, 1);
            const alergia = posibleAlergia(alergias, nombreParaReceta(p));
            return (
              <li
                key={p.id}
                role="option"
                aria-selected={i === resaltado}
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  elegir(i);
                }}
                onMouseEnter={() => setResaltado(i)}
                className={`flex cursor-pointer items-center justify-between gap-4 px-4 py-2.5 ${i === resaltado ? "bg-tinta-suave" : ""}`}
              >
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-tinta">{descripcion(p)}</span>
                  <span className="block truncate text-[13px] text-grafito">
                    {[p.sustanciaActiva, p.categoria, p.esAntibiotico && !/antibi/i.test(p.categoria ?? "") ? "antibiótico" : null]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                  {alergia && <span className="block text-[13px] font-semibold text-agotado">Revisa: alergia a {alergia}</span>}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-[14px] font-semibold">{pesos(p.precio)}</span>
                  <Etiqueta tono={e.tono}>{p.existencia > 0 ? `Hay ${p.existencia}` : "Agotado"}</Etiqueta>
                </span>
              </li>
            );
          })}
          <li
            role="option"
            aria-selected={resaltado === resultados.length}
            onMouseDown={(ev) => {
              ev.preventDefault();
              elegir(resultados.length);
            }}
            onMouseEnter={() => setResaltado(resultados.length)}
            className={`cursor-pointer px-4 py-2.5 text-[14px] ${resaltado === resultados.length ? "bg-tinta-suave" : ""}`}
          >
            <span className="font-semibold text-tinta">Agregar «{q}» tal cual</span>
            <span className="block text-[13px] text-grafito">No está en el inventario; el paciente lo compra en otro lado.</span>
          </li>
        </ul>
      )}
    </div>
  );
}

function RenglonReceta({
  numero,
  renglon: r,
  alergias,
  onChange,
  onQuitar,
}: {
  numero: number;
  renglon: Renglon;
  alergias: string | null;
  onChange: (r: Renglon) => void;
  onQuitar: () => void;
}) {
  const cantidad = Number(r.cantidad) || 1;
  const estado = estadoRecetado(r.producto, cantidad);
  const [sugerencias, setSugerencias] = useState<Similares | null>(null);
  const [abierto, setAbierto] = useState(false);

  // Las sugerencias se piden en cuanto se elige el medicamento, para avisar si hay uno igual más barato.
  useEffect(() => {
    setSugerencias(null);
    if (!r.productoId) return;
    let vigente = true;
    api<Similares>(`/consultorio/medicamentos/${r.productoId}/similares`)
      .then((s) => vigente && setSugerencias(s))
      .catch(() => {});
    return () => {
      vigente = false;
    };
  }, [r.productoId]);

  const masBarato =
    r.producto && sugerencias
      ? sugerencias.similares.find(
          (s) => s.mismaConcentracion && s.existencia >= cantidad && saleMasBarato(r.producto!, s),
        )
      : undefined;
  const cuantas = sugerencias ? sugerencias.similares.length + sugerencias.alternativas.length : 0;
  const alergia = posibleAlergia(alergias, r.producto ? nombreParaReceta(r.producto) : r.medicamento);
  const mostrar = abierto || (estado.falta && cuantas > 0);

  const cambiar = (campo: keyof Renglon) => (e: { target: { value: string } }) => onChange({ ...r, [campo]: e.target.value });

  function cambiarPor(p: Medicamento) {
    onChange({ ...r, productoId: p.id, medicamento: nombreParaReceta(p), producto: p });
    setAbierto(false);
  }

  return (
    <li className="@container rounded-2xl border border-linea bg-superficie">
      <div className="flex items-start gap-3 p-4">
        <span className="mt-2 w-6 shrink-0 text-[15px] font-bold text-grafito">{numero}.</span>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Entrada
              value={r.medicamento}
              onChange={cambiar("medicamento")}
              aria-label={`Medicamento ${numero}`}
              className="min-w-0 flex-1 font-semibold"
              required
              minLength={2}
            />
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]">
            <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
            {r.producto && <span className="text-grafito">{textoPrecio(r.producto)}</span>}
            {r.producto?.esAntibiotico && <span className="text-grafito">Antibiótico</span>}
            {cuantas > 0 && !estado.falta && (
              <button type="button" onClick={() => setAbierto((v) => !v)} className="font-semibold text-tinta-2 underline underline-offset-4">
                {abierto ? "Ocultar similares" : `Ver similares (${cuantas})`}
              </button>
            )}
          </div>
          {alergia && (
            <p className="rounded-xl bg-agotado/5 px-2 py-1 text-[14px] font-semibold text-agotado">
              Revisa: el paciente tiene anotada alergia a {alergia}.
            </p>
          )}
          {masBarato && !mostrar && (
            <p className="text-[14px] text-existe">
              Hay uno igual que sale más barato: {descripcion(masBarato)}, {textoPrecio(masBarato)}.{" "}
              <button type="button" onClick={() => cambiarPor(masBarato)} className="font-semibold underline underline-offset-4">
                Cambiar
              </button>
            </p>
          )}

          <div className="grid grid-cols-2 gap-3 @xl:grid-cols-[1fr_1.3fr_1fr_1fr_80px]">
            <Mini etiqueta="Dosis">
              <Entrada value={r.dosis} onChange={cambiar("dosis")} placeholder="1 tableta" className="w-full" />
            </Mini>
            <Mini etiqueta="Cada cuándo">
              <Entrada value={r.frecuencia} onChange={cambiar("frecuencia")} placeholder="cada 8 horas" className="w-full" />
            </Mini>
            <Mini etiqueta="Duración">
              <Entrada value={r.duracion} onChange={cambiar("duracion")} placeholder="7 días" className="w-full" />
            </Mini>
            <Mini etiqueta="Vía">
              <Selector value={r.via} onChange={cambiar("via")} className="w-full">
                <option value="">Sin indicar</option>
                {VIAS.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </Selector>
            </Mini>
            <Mini etiqueta="Cajas">
              <Entrada
                type="number"
                min="1"
                max="100"
                value={r.cantidad}
                onChange={cambiar("cantidad")}
                className="w-full"
                aria-label={`Cajas o piezas del medicamento ${numero}`}
              />
            </Mini>
          </div>
          <Entrada
            value={r.indicaciones}
            onChange={cambiar("indicaciones")}
            placeholder="Indicación especial (opcional): con alimentos, en ayunas…"
            className="w-full text-[14px]"
            aria-label={`Indicación especial del medicamento ${numero}`}
          />
        </div>
        <button
          type="button"
          onClick={onQuitar}
          aria-label={`Quitar ${r.medicamento}`}
          title="Quitar"
          className="mt-1 grid size-8 shrink-0 place-items-center rounded-xl text-grafito hover:bg-agotado/10 hover:text-agotado"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {mostrar && sugerencias && (
        <div className="border-t border-linea bg-papel/60 px-4 py-3 @lg:pl-13">
          {cuantas === 0 ? (
            <p className="text-[14px] text-grafito">No hay similares con existencia.</p>
          ) : (
            <>
              <ListaSugerencias
                titulo="Misma sustancia, con existencia"
                lista={sugerencias.similares}
                cantidad={cantidad}
                alergias={alergias}
                onElegir={cambiarPor}
              />
              <ListaSugerencias
                titulo="Otras opciones del mismo tipo"
                lista={sugerencias.alternativas}
                cantidad={cantidad}
                alergias={alergias}
                onElegir={cambiarPor}
              />
            </>
          )}
        </div>
      )}
    </li>
  );
}

/** "$2.83 por pieza" o "$0.45 por ml" */
function textoUnidad(p: { precio: string; presentacion: string | null }) {
  const u = precioPorUnidad(p);
  return u ? `${pesos(u.precio)} por ${u.unidad}` : "";
}

/** "$68.00 ($2.83 por pieza)" */
function textoPrecio(p: { precio: string; presentacion: string | null }) {
  const u = textoUnidad(p);
  return u ? `${pesos(p.precio)} (${u})` : pesos(p.precio);
}

function Mini({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[13px] text-grafito">{etiqueta}</span>
      {children}
    </label>
  );
}

function ListaSugerencias({
  titulo,
  lista,
  cantidad,
  alergias,
  onElegir,
}: {
  titulo: string;
  lista: (Medicamento & { mismaConcentracion?: boolean })[];
  cantidad: number;
  alergias: string | null;
  onElegir: (p: Medicamento) => void;
}) {
  if (lista.length === 0) return null;
  return (
    <div className="mb-2 last:mb-0">
      <p className="mb-1 text-[13px] font-semibold text-grafito">{titulo}</p>
      <ul className="flex flex-col gap-1">
        {lista.map((p) => {
          const alergia = posibleAlergia(alergias, nombreParaReceta(p));
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-superficie px-3 py-2">
              <span className="min-w-[14rem] flex-1">
                <span className="block font-semibold text-tinta">{descripcion(p)}</span>
                <span className="block text-[13px] text-grafito">
                  {p.sustanciaActiva}
                  {p.mismaConcentracion === false ? ", otra concentración" : ""}
                </span>
                {alergia && <span className="block text-[13px] font-semibold text-agotado">Revisa: alergia a {alergia}</span>}
              </span>
              <span className="flex items-center gap-3">
                <span className="text-right text-[14px] font-semibold">
                  {pesos(p.precio)}
                  {precioPorUnidad(p) && (
                    <span className="block text-[12px] font-normal text-grafito">{textoUnidad(p)}</span>
                  )}
                </span>
                <Etiqueta tono={p.existencia >= cantidad ? "ok" : "alerta"}>Hay {p.existencia}</Etiqueta>
                <Boton type="button" variante="secundario" onClick={() => onElegir(p)} className="h-8 px-3 text-[14px]">
                  Usar este
                </Boton>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Revisa la receta antes de guardarla. */
export function errorReceta(r: Receta): string {
  for (const [i, x] of r.renglones.entries()) {
    if (x.medicamento.trim().length < 2) return `Escribe el nombre del medicamento ${i + 1}`;
    const n = Number(x.cantidad);
    if (!Number.isInteger(n) || n < 1 || n > 100) return `Revisa las cajas del medicamento ${i + 1} (de 1 a 100)`;
  }
  return "";
}

/** La nota de la consulta, solo para leer. `accion`: botón de la esquina (por ejemplo, Editar nota). */
export function VistaNotaConsulta({
  consulta,
  accion,
}: {
  consulta: SignosVitales & { motivo: string; exploracion: string | null; diagnostico: string | null; notas: string | null };
  accion?: ReactNode;
}) {
  const signos = [
    ["Peso", consulta.pesoKg && `${Number(consulta.pesoKg)} kg`],
    ["Talla", consulta.tallaCm && `${consulta.tallaCm} cm`],
    ["IMC", imc(consulta.pesoKg, consulta.tallaCm)],
    ["Temperatura", consulta.temperaturaC && `${Number(consulta.temperaturaC)} °C`],
    ["Presión", consulta.presionArterial && `${consulta.presionArterial} mmHg`],
    ["Frec. cardiaca", consulta.frecuenciaCardiaca && `${consulta.frecuenciaCardiaca} lpm`],
    ["Frec. respiratoria", consulta.frecuenciaRespiratoria && `${consulta.frecuenciaRespiratoria} rpm`],
    ["Oxigenación", consulta.saturacionOxigeno && `${consulta.saturacionOxigeno} %`],
  ].filter(([, v]) => v) as [string, string][];

  return (
    <Panel className="p-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-[18px] font-bold text-tinta">Nota de la consulta</h2>
        {accion}
      </div>
      <dl className="flex flex-col gap-4 text-[15px]">
        <Dato titulo="Motivo">{consulta.motivo}</Dato>
        {signos.length > 0 && (
          <div>
            <dt className="text-[13px] font-semibold text-grafito">Signos vitales</dt>
            <dd className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
              {signos.map(([t, v]) => (
                <span key={t}>
                  <span className="block text-[12px] text-grafito">{t}</span>
                  <span className="font-semibold text-tinta">{v}</span>
                </span>
              ))}
            </dd>
          </div>
        )}
        <Dato titulo="Exploración física">{consulta.exploracion}</Dato>
        <Dato titulo="Diagnóstico">{consulta.diagnostico}</Dato>
        <Dato titulo="Plan y notas">{consulta.notas}</Dato>
      </dl>
    </Panel>
  );
}

function Dato({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] font-semibold text-grafito">{titulo}</dt>
      <dd className="mt-0.5 whitespace-pre-line">{children || <span className="text-grafito">Sin anotar</span>}</dd>
    </div>
  );
}

export function ListaMedicamentos({
  version,
  productos = [],
  alergias = null,
  conExistencia = false,
}: {
  version: VersionReceta;
  alergias?: string | null;
  productos?: (Medicamento & { activo: boolean })[];
  conExistencia?: boolean;
}) {
  return (
    <>
      <ol className="flex flex-col gap-3">
        {version.items.map((item, i) => {
          const p = productos.find((x) => x.id === item.productoId) ?? null;
          const estado = estadoRecetado(p && p.activo ? p : null, item.cantidad);
          const alergia = posibleAlergia(alergias, p ? nombreParaReceta(p) : item.medicamento);
          return (
            <li key={i} className="flex gap-3">
              <span className="w-5 shrink-0 font-bold text-grafito">{i + 1}.</span>
              <div className="min-w-0">
                <p className="font-semibold text-tinta">
                  {item.medicamento}{" "}
                  <span className="font-normal text-grafito">
                    ({item.cantidad} {item.cantidad === 1 ? "caja" : "cajas"})
                  </span>
                </p>
                {instruccion(item) && <p className="text-[15px]">{instruccion(item)}</p>}
                {item.indicaciones && <p className="text-[15px]">{item.indicaciones}</p>}
                {alergia && <p className="text-[14px] font-semibold text-agotado">Revisa: alergia a {alergia}</p>}
                {conExistencia && (
                  <p className="mt-0.5">
                    <Etiqueta tono={estado.tono}>{estado.texto}</Etiqueta>
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {version.indicaciones && (
        <p className="mt-3 text-[15px] whitespace-pre-line">
          <span className="font-semibold text-tinta">Indicaciones: </span>
          {version.indicaciones}
        </p>
      )}
    </>
  );
}

export function VersionesAnteriores({ versiones }: { versiones: VersionReceta[] }) {
  return (
    <Panel className="p-5">
      <h2 className="text-[16px] font-bold text-tinta">Versiones anteriores</h2>
      <p className="mb-3 text-[14px] text-grafito">Así estaba la receta antes de cada cambio. No se pueden borrar.</p>
      <ul className="flex flex-col gap-2">
        {versiones.map((v) => (
          <li key={v.version}>
            <details className="rounded-xl border border-linea">
              <summary className="cursor-pointer px-3 py-2 text-[15px] font-semibold text-tinta">
                Versión {v.version}, {fechaHora(v.creadoEn)}, {v.creadoPor}
              </summary>
              <div className="border-t border-linea px-3 py-3">
                <ListaMedicamentos version={v} />
              </div>
            </details>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
