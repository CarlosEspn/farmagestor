"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Marca } from "@/components/marca";
import { Aviso, Boton, Campo, Entrada } from "@/components/ui";
import { api, type Perfil } from "@/lib/api";
import { pantallaInicial } from "@/lib/navegacion";

export default function LoginPage() {
  const router = useRouter();
  const [usuario, setUsuario] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function entrar(e: FormEvent) {
    e.preventDefault();
    setError("");
    setEnviando(true);
    try {
      const perfil = await api<Perfil>("/auth/login", { method: "POST", body: { usuario, password } });
      router.replace(pantallaInicial(perfil.rol));
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo iniciar sesión");
      setEnviando(false);
    }
  }

  return (
    <main className="grid min-h-screen md:grid-cols-[minmax(320px,5fr)_7fr]">
      {/* Panel de tinta con renglones de receta */}
      <section
        className="relative flex flex-col justify-between overflow-hidden bg-tinta p-8 text-white md:p-12"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, transparent 0, transparent 39px, rgba(255,255,255,0.08) 39px, rgba(255,255,255,0.08) 40px)",
        }}
      >
        <Marca claro />
        <div className="mt-16 max-w-[26ch] md:mt-0">
          <p className="text-[34px] leading-[1.15] font-bold md:text-[42px]">
            Caja, inventario y recetas en un solo lugar.
          </p>
          <p className="mt-4 text-[16px] text-white/75">
            Cada quien entra con su usuario y ve solo lo que le toca.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center p-6 md:p-12">
        <form onSubmit={entrar} className="flex w-full max-w-sm flex-col gap-5" noValidate>
          <h1 className="text-[26px] font-bold text-tinta">Entra a tu farmacia</h1>
          <Campo etiqueta="Usuario">
            <Entrada
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={usuario}
              onChange={(e) => setUsuario(e.target.value)}
              required
              autoFocus
            />
          </Campo>
          <Campo etiqueta="Contraseña">
            <Entrada
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Campo>
          <Aviso>{error}</Aviso>
          <Boton type="submit" disabled={enviando || !usuario || !password}>
            {enviando ? "Entrando…" : "Entrar"}
          </Boton>
          <p className="text-[14px] text-grafito">
            ¿Olvidaste tu contraseña? Tu gerente puede asignarte una nueva desde Equipo.
          </p>
        </form>
      </section>
    </main>
  );
}
