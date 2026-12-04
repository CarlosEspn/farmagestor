"use client";

import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, ApiError, type Perfil } from "./api";

interface SesionValue {
  perfil: Perfil;
  salir: () => Promise<void>;
}

const SesionContext = createContext<SesionValue | null>(null);

/** Carga quién inició sesión. Si no hay sesión, manda al login. */
export function SesionProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Perfil>("/auth/me")
      .then(setPerfil)
      .catch((e: unknown) => {
        if (e instanceof ApiError && e.status === 401) router.replace("/login");
        else setError(e instanceof Error ? e.message : "No se pudo cargar tu sesión");
      });
  }, [router]);

  const salir = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
  }, [router]);

  if (error) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <p className="max-w-sm text-center text-agotado">{error}</p>
      </div>
    );
  }
  if (!perfil) {
    return (
      <div className="grid min-h-screen place-items-center text-grafito" aria-busy="true">
        Cargando…
      </div>
    );
  }
  return <SesionContext value={{ perfil, salir }}>{children}</SesionContext>;
}

export function useSesion() {
  const value = useContext(SesionContext);
  if (!value) throw new Error("useSesion debe usarse dentro de SesionProvider");
  return value;
}
