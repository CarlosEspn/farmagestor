"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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
    <main className="grid min-h-screen gap-4 p-3 md:grid-cols-[minmax(340px,5fr)_7fr] md:p-4">
      {/* Panel de la marca: siempre azul marino con brillo, en modo claro y oscuro. */}
      <section className="relative flex flex-col justify-between gap-16 overflow-hidden rounded-3xl bg-[#0a1633] p-8 text-white md:p-12">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-40 -right-40 size-[520px] rounded-full bg-[radial-gradient(circle,rgba(59,110,255,0.55),transparent_65%)]"
        />
        <span
          aria-hidden
          className="pointer-events-none absolute -bottom-48 -left-32 size-[460px] rounded-full bg-[radial-gradient(circle,rgba(0,170,255,0.22),transparent_65%)]"
        />
        <span className="relative inline-flex items-center gap-2.5">
          <span className="grid size-10 place-items-center rounded-xl bg-[#5b8cff] text-[#06102a] shadow-[0_0_30px_rgba(91,140,255,0.6)]">
            <svg width="22" height="22" viewBox="0 0 26 26" aria-hidden>
              <path d="M9 2h8v7h7v8h-7v7H9v-7H2V9h7z" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
              <path d="M9.5 13h7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </span>
          <span className="font-titulo text-[21px] font-bold tracking-[-0.02em]">FarmaGestor</span>
        </span>
        <div className="relative">
          <p className="max-w-[460px] font-titulo text-[34px] leading-[1.1] font-bold tracking-[-0.03em] md:text-[44px]">
            Caja, inventario y recetas en un solo lugar.
          </p>
          <p className="mt-5 max-w-[36ch] text-[16px] leading-relaxed text-white/75">
            Cada quien entra con su usuario y ve solo lo que le toca.
          </p>
        </div>
      </section>

      <section className="flex items-center justify-center py-6 md:p-12">
        <form onSubmit={entrar} className="vidrio flex w-full max-w-md flex-col gap-5 rounded-3xl p-7 md:p-9" noValidate>
          <h1 className="text-[28px] leading-tight font-bold text-tinta">Entra a tu farmacia</h1>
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
          <Boton type="submit" disabled={enviando || !usuario || !password} className="h-12 text-[16px]">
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
