import type { Producto } from "./productos";

export type Sexo = "FEMENINO" | "MASCULINO";

export interface Paciente {
  id: string;
  nombre: string;
  sexo: Sexo | null;
  fechaNacimiento: string | null;
  telefono: string | null;
  domicilio: string | null;
  alergias: string | null;
  notas: string | null;
}

export interface PacienteResumen extends Pick<Paciente, "id" | "nombre" | "sexo" | "fechaNacimiento" | "telefono" | "alergias"> {
  ultimaConsulta: string | null;
}

export interface FichaPaciente extends Paciente {
  consultas: {
    id: string;
    creadoEn: string;
    motivo: string;
    diagnostico: string | null;
    doctor: string;
    recetaFolio: number | null;
    recetaVersion: number | null;
  }[];
}

/** Medicamento del inventario como lo ve el doctor. */
export type Medicamento = Pick<
  Producto,
  | "id"
  | "nombre"
  | "sustanciaActiva"
  | "concentracion"
  | "presentacion"
  | "categoria"
  | "precio"
  | "existencia"
  | "stockMinimo"
  | "requiereReceta"
  | "esAntibiotico"
>;

export interface Similares {
  similares: (Medicamento & { mismaConcentracion: boolean })[];
  alternativas: Medicamento[];
}

export interface ItemReceta {
  productoId: string | null;
  medicamento: string;
  dosis: string | null;
  frecuencia: string | null;
  duracion: string | null;
  via: string | null;
  cantidad: number;
  indicaciones: string | null;
}

export interface VersionReceta {
  version: number;
  indicaciones: string | null;
  items: ItemReceta[];
  creadoEn: string;
  creadoPor: string;
}

export interface SignosVitales {
  pesoKg: string | null;
  tallaCm: number | null;
  temperaturaC: string | null;
  presionArterial: string | null;
  frecuenciaCardiaca: number | null;
  frecuenciaRespiratoria: number | null;
  saturacionOxigeno: number | null;
}

export interface Consulta extends SignosVitales {
  id: string;
  creadoEn: string;
  motivo: string;
  exploracion: string | null;
  diagnostico: string | null;
  notas: string | null;
  esMia: boolean;
  paciente: Paciente;
  doctor: {
    id: string;
    nombre: string;
    cedula: string | null;
    institucionCedula: string | null;
    especialidad: string | null;
    domicilioConsultorio: string | null;
    telefonoConsultorio: string | null;
  };
  farmacia: { id: string; nombre: string; direccion: string | null; telefono: string | null; logoVersion: string | null };
  receta: {
    id: string;
    folio: number;
    version: number;
    creadaEn: string;
    actualizadaEn: string;
    versiones: VersionReceta[];
    productosActuales: (Medicamento & { activo: boolean })[];
    surtida: { folio: number; creadoEn: string }[];
  } | null;
}

export interface ConsultaDelDia {
  id: string;
  creadoEn: string;
  motivo: string;
  diagnostico: string | null;
  paciente: Pick<Paciente, "id" | "nombre" | "sexo" | "fechaNacimiento">;
  recetaFolio: number | null;
  recetaVersion: number | null;
}

/** Receta como la carga la caja. */
export interface RecetaCaja {
  id: string;
  folio: number;
  version: number;
  fecha: string;
  paciente: string;
  medicoNombre: string;
  medicoCedula: string | null;
  surtida: { folio: number; creadoEn: string }[];
  items: {
    medicamento: string;
    cantidad: number;
    producto: {
      id: string;
      nombre: string;
      sustanciaActiva: string | null;
      concentracion: string | null;
      presentacion: string | null;
      codigoBarras: string | null;
      precio: string;
      existencia: number;
      requiereReceta: boolean;
      esAntibiotico: boolean;
    } | null;
  }[];
}

export const VIAS = [
  "Oral",
  "Sublingual",
  "Tópica",
  "Oftálmica",
  "Ótica",
  "Nasal",
  "Inhalada",
  "Intramuscular",
  "Intravenosa",
  "Subcutánea",
  "Rectal",
  "Vaginal",
];

export const nombreSexo = (s: Sexo | null) => (s === "FEMENINO" ? "Femenino" : s === "MASCULINO" ? "Masculino" : "");

/** Edad para mostrar: "34 años", "1 año", "8 meses" o "15 días" en recién nacidos. */
export function edad(fechaNacimiento: string | null, en: Date = new Date()): string {
  if (!fechaNacimiento) return "";
  const [a, m, d] = fechaNacimiento.split("-").map(Number);
  let anios = en.getFullYear() - a;
  let meses = en.getMonth() + 1 - m;
  if (en.getDate() < d) meses -= 1;
  if (meses < 0) {
    anios -= 1;
    meses += 12;
  }
  if (anios >= 1) return `${anios} ${anios === 1 ? "año" : "años"}`;
  if (meses >= 1) return `${meses} ${meses === 1 ? "mes" : "meses"}`;
  const dias = Math.max(0, Math.floor((en.getTime() - new Date(a, m - 1, d).getTime()) / 86_400_000));
  return `${dias} ${dias === 1 ? "día" : "días"}`;
}

/** "1 cápsula cada 8 horas durante 7 días, vía oral." */
export function instruccion(i: Pick<ItemReceta, "dosis" | "frecuencia" | "duracion" | "via">): string {
  // Si escribieron solo "12 horas", se lee "cada 12 horas".
  const frecuencia = i.frecuencia && /^\d/.test(i.frecuencia.trim()) ? `cada ${i.frecuencia.trim()}` : i.frecuencia;
  const partes = [i.dosis, frecuencia, i.duracion ? `durante ${i.duracion}` : null].filter(Boolean).join(" ");
  const via = i.via ? `vía ${i.via.toLowerCase()}` : "";
  const texto = [partes, via].filter(Boolean).join(", ");
  return texto ? `${texto.charAt(0).toUpperCase()}${texto.slice(1)}.` : "";
}

/** Cuánto trae la presentación: "caja con 24" o "c/24" son 24 piezas; "frasco 120 ml" son 120 ml. */
export function contenido(presentacion: string | null): { cantidad: number; unidad: "pieza" | "ml" } | null {
  if (!presentacion) return null;
  const piezas = /(?:\bcon|c\/)\s*(\d+)/i.exec(presentacion);
  if (piezas && Number(piezas[1]) > 0) return { cantidad: Number(piezas[1]), unidad: "pieza" };
  const ml = /(\d+(?:[.,]\d+)?)\s*ml\b/i.exec(presentacion);
  if (ml && Number(ml[1].replace(",", ".")) > 0) return { cantidad: Number(ml[1].replace(",", ".")), unidad: "ml" };
  return null;
}

/** Precio por pieza (o por ml), para comparar cajas de distinto tamaño. */
export function precioPorUnidad(p: { precio: string; presentacion: string | null }) {
  const c = contenido(p.presentacion);
  return c ? { precio: Number(p.precio) / c.cantidad, unidad: c.unidad } : null;
}

/**
 * ¿`otro` sale más barato que `base`? Si las dos presentaciones dicen cuánto traen se compara por pieza
 * (una caja de 12 a $64 no es más barata que una de 24 a $68); si no, solo cuando la presentación es la misma.
 */
export function saleMasBarato(
  base: { precio: string; presentacion: string | null },
  otro: { precio: string; presentacion: string | null },
): boolean {
  const a = precioPorUnidad(base);
  const b = precioPorUnidad(otro);
  if (a && b && a.unidad === b.unidad) return b.precio < a.precio * 0.99;
  const igual = (t: string | null) => normalizar(t ?? "").replace(/\s+/g, " ").trim();
  return igual(base.presentacion) === igual(otro.presentacion) && Number(otro.precio) < Number(base.precio);
}

const normalizar = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

/** Medicamentos que suelen causar la misma alergia que el nombre del grupo. */
const FAMILIAS: Record<string, string[]> = {
  penicilina: ["penicilina", "amoxicilina", "ampicilina", "dicloxacilina", "piperacilina"],
  sulfa: ["sulfametoxazol", "sulfadiazina", "sulfasalazina"],
  cefalosporina: ["cefalexina", "cefadroxilo", "cefuroxima", "ceftriaxona", "cefixima", "cefotaxima"],
  aspirina: ["acido acetilsalicilico", "aspirina"],
  aine: ["ibuprofeno", "naproxeno", "diclofenaco", "ketorolaco", "acido acetilsalicilico", "aspirina", "meloxicam", "indometacina", "piroxicam", "ketoprofeno", "celecoxib"],
};

/**
 * Revisión sencilla contra las alergias anotadas del paciente: si el medicamento contiene la sustancia
 * o es del mismo grupo (por ejemplo amoxicilina con alergia a la penicilina), regresa la alergia.
 * No sustituye el criterio del doctor; solo es un aviso.
 */
export function posibleAlergia(alergias: string | null, textoMedicamento: string): string | null {
  if (!alergias) return null;
  const med = normalizar(textoMedicamento);
  for (const original of alergias.split(/[,;/\n]| y /)) {
    const palabra = normalizar(original).trim();
    if (palabra.length < 4) continue;
    const raiz = palabra.replace(/s$/, "").replace(/inas?$/, "ina");
    const familia = Object.entries(FAMILIAS).find(([grupo]) => raiz.startsWith(grupo) || grupo.startsWith(raiz))?.[1] ?? [];
    if ([raiz, ...familia].some((t) => med.includes(t))) return original.trim();
  }
  return null;
}

// ---------- Signos vitales ----------

export type CampoSigno =
  | "pesoKg"
  | "tallaCm"
  | "temperaturaC"
  | "presionArterial"
  | "frecuenciaCardiaca"
  | "frecuenciaRespiratoria"
  | "saturacionOxigeno";

/** Las mismas reglas que revisa el servidor. */
export const SIGNOS: { campo: CampoSigno; etiqueta: string; unidad: string; min: number; max: number; decimales: boolean }[] = [
  { campo: "pesoKg", etiqueta: "Peso", unidad: "kg", min: 0.5, max: 400, decimales: true },
  { campo: "tallaCm", etiqueta: "Talla", unidad: "cm", min: 20, max: 250, decimales: false },
  { campo: "temperaturaC", etiqueta: "Temperatura", unidad: "°C", min: 30, max: 45, decimales: true },
  { campo: "presionArterial", etiqueta: "Presión", unidad: "mmHg", min: 0, max: 0, decimales: false },
  { campo: "frecuenciaCardiaca", etiqueta: "Frec. cardiaca", unidad: "lpm", min: 20, max: 250, decimales: false },
  { campo: "frecuenciaRespiratoria", etiqueta: "Frec. respiratoria", unidad: "rpm", min: 5, max: 80, decimales: false },
  { campo: "saturacionOxigeno", etiqueta: "Oxigenación", unidad: "%", min: 50, max: 100, decimales: false },
];

/** Número escrito por la persona: acepta coma o punto ("36,5" o "36.5"). null si está vacío, NaN si no es número. */
export function numeroDe(texto: string): number | null {
  const t = texto.trim().replace(",", ".");
  if (t === "") return null;
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/**
 * Pone la diagonal de la presión sola, porque el teclado de números del celular no la tiene:
 * "12080" → "120/80", "9060" → "90/60". Si empieza con 1 o 2 la primera cifra lleva 3 dígitos.
 */
export function formatoPresion(texto: string): string {
  if (texto.includes("/")) {
    const [a, b = ""] = texto.split("/");
    return `${a.replace(/\D/g, "").slice(0, 3)}/${b.replace(/\D/g, "").slice(0, 3)}`;
  }
  const d = texto.replace(/\D/g, "").slice(0, 6);
  const largo = d[0] === "1" || d[0] === "2" ? 3 : 2;
  return d.length > largo ? `${d.slice(0, largo)}/${d.slice(largo)}` : d;
}

/** "365" en temperatura casi seguro es 36.5 (se les fue el punto). */
export function corregirTemperatura(texto: string): string {
  const n = numeroDe(texto);
  return n !== null && Number.isInteger(n) && n >= 300 && n <= 450 ? String(n / 10) : texto;
}

/** Qué está mal en un signo vital, en palabras sencillas. Vacío si está bien o no se llenó. */
export function errorSigno(campo: CampoSigno, texto: string): string {
  if (texto.trim() === "") return "";
  if (campo === "presionArterial") {
    const m = /^(\d{2,3})\/(\d{2,3})$/.exec(texto.trim());
    if (!m) return "Escribe las dos cifras, como 120/80";
    const [alta, baja] = [Number(m[1]), Number(m[2])];
    if (alta < 50 || alta > 260 || baja < 20 || baja > 160) return "Revisa las cifras, como 120/80";
    if (alta <= baja) return "La primera cifra va más alta, como 120/80";
    return "";
  }
  const regla = SIGNOS.find((s) => s.campo === campo)!;
  const n = numeroDe(texto);
  if (n === null) return "";
  if (Number.isNaN(n)) return "Escribe solo el número";
  if (!regla.decimales && !Number.isInteger(n)) return "Sin decimales";
  if (n < regla.min || n > regla.max) return `De ${regla.min} a ${regla.max} ${regla.unidad}`;
  return "";
}

/** Primer signo vital mal escrito, para avisar antes de guardar. */
export function errorSignos(datos: Record<CampoSigno, string>): string {
  for (const s of SIGNOS) {
    const e = errorSigno(s.campo, datos[s.campo]);
    if (e) return `${s.etiqueta}: ${e.charAt(0).toLowerCase()}${e.slice(1)}.`;
  }
  return "";
}

/** Código de barras de la receta impresa: R + folio a 6 cifras (la caja lo reconoce al escanearlo). */
export const codigoReceta = (folio: number) => `R${String(folio).padStart(6, "0")}`;

/** Si lo escaneado es el código de una receta, regresa su folio. */
export function folioDeCodigo(texto: string): number | null {
  const m = /^r(\d{1,9})$/i.exec(texto.trim());
  return m ? Number(m[1]) : null;
}

/** Abre la receta en otra pestaña para imprimirla. */
export const imprimirReceta = (consultaId: string) => window.open(`/receta/${consultaId}`, "_blank", "noopener");
