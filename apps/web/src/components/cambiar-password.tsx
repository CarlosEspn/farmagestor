"use client";

import { useState, type FormEvent } from "react";
import { Aviso, Boton, Entrada } from "@/components/ui";
import { api } from "@/lib/api";
import { textoError, useMensaje } from "@/lib/use-mensaje";

/** Formulario corto para asignar una contraseña nueva a otra persona. */
export function CambiarPassword({ ruta, metodo = "POST", nombre }: { ruta: string; metodo?: string; nombre: string }) {
  const [password, setPassword] = useState("");
  const [mensaje, setMensaje] = useMensaje(6000);
  const [enviando, setEnviando] = useState(false);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setMensaje(null);
    try {
      await api(ruta, { method: metodo, body: { password } });
      setPassword("");
      setMensaje({ tipo: "ok", texto: `Contraseña nueva guardada. Dásela a ${nombre}.` });
    } catch (err) {
      setMensaje({ tipo: "error", texto: textoError(err, "No se pudo guardar") });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form onSubmit={guardar} className="flex flex-col gap-2">
      <span className="text-[14px] font-semibold text-tinta">Contraseña nueva</span>
      <div className="flex flex-wrap gap-2">
        <Entrada
          type="text"
          autoComplete="new-password"
          placeholder="Mínimo 8 caracteres"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="w-56"
          aria-label={`Contraseña nueva para ${nombre}`}
        />
        <Boton type="submit" variante="secundario" disabled={enviando || password.length < 8}>
          {enviando ? "Guardando…" : "Guardar contraseña"}
        </Boton>
      </div>
      {mensaje && <Aviso tipo={mensaje.tipo}>{mensaje.texto}</Aviso>}
    </form>
  );
}
