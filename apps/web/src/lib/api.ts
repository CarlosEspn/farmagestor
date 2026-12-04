import type { Suscripcion } from "./suscripcion";

export type Rol = "ADMIN" | "GERENTE" | "CAJERO" | "DOCTOR";

export interface Perfil {
  id: string;
  nombre: string;
  usuario: string;
  rol: Rol;
  farmaciaId: string | null;
  farmacia: { id: string; nombre: string; logoVersion: string | null; suscripcion: Suscripcion } | null;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Llama al servidor. La cookie de sesión viaja sola porque todo pasa por /api en el mismo sitio. */
export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: options.method ?? "GET",
      headers: options.body ? { "content-type": "application/json" } : undefined,
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError(0, "No hay conexión con el servidor. Revisa que esté encendido.");
  }

  const text = await res.text();
  const data = text ? safeJson(text) : null;

  if (!res.ok) {
    const message = Array.isArray(data?.message)
      ? data.message.map(limpiarMensaje).join(". ")
      : (data?.message ?? "Algo salió mal. Intenta de nuevo.");
    throw new ApiError(res.status, res.status >= 500 ? "El servidor tuvo un error. Intenta de nuevo." : message);
  }
  return data as T;
}

function safeJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Quita el nombre del campo que agrega el servidor ("gerente.usuario: ...") para mostrar solo el mensaje. */
function limpiarMensaje(m: string) {
  const i = m.indexOf(": ");
  return i > 0 && !m.slice(0, i).includes(" ") ? m.slice(i + 2) : m;
}

/** Dirección de la imagen del logo; cambia cuando se sube uno nuevo para no mostrar el viejo. */
export const urlLogo = (farmaciaId: string, version: string) => `/api/farmacias/${farmaciaId}/logo?v=${version}`;

export const NOMBRE_ROL: Record<Rol, string> = {
  ADMIN: "Administrador",
  GERENTE: "Gerente",
  CAJERO: "Cajero",
  DOCTOR: "Doctor",
};
