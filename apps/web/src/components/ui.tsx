import type { ButtonHTMLAttributes, ComponentProps, ReactNode, SelectHTMLAttributes } from "react";

type Variante = "primario" | "secundario" | "peligro";

const estilosBoton: Record<Variante, string> = {
  primario: "bg-tinta text-white hover:bg-tinta-2",
  secundario: "border border-linea bg-white text-tinta hover:border-tinta-2",
  peligro: "border border-agotado/40 bg-white text-agotado hover:border-agotado",
};

export function Boton({
  variante = "primario",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante }) {
  return (
    <button
      className={`inline-flex h-10 items-center justify-center gap-2 rounded-md px-4 text-[15px] font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${estilosBoton[variante]} ${className}`}
      {...props}
    />
  );
}

export function Campo({
  etiqueta,
  ayuda,
  children,
}: {
  etiqueta: string;
  ayuda?: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[14px] font-semibold text-tinta">{etiqueta}</span>
      {children}
      {ayuda && <span className="text-[13px] text-grafito">{ayuda}</span>}
    </label>
  );
}

const estiloEntrada =
  "h-10 rounded-md border border-linea bg-white px-3 text-[15px] text-[#1f2633] placeholder:text-grafito/70 focus:border-tinta-2";

export function Entrada({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${estiloEntrada} ${className}`} {...props} />;
}

export function Selector({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${estiloEntrada} ${className}`} {...props} />;
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "ok" | "alerta"; children: ReactNode }) {
  if (!children) return null;
  const color = {
    error: "border-agotado/30 bg-agotado/5 text-agotado",
    ok: "border-existe/30 bg-existe/5 text-existe",
    alerta: "border-minimo/40 bg-minimo/10 text-[#6b4409]",
  }[tipo];
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={`rounded-md border px-3 py-2 text-[14px] ${color}`}>
      {children}
    </p>
  );
}

const colorTono = {
  ok: { texto: "text-existe", punto: "bg-existe" },
  alerta: { texto: "text-minimo", punto: "bg-minimo" },
  peligro: { texto: "text-agotado", punto: "bg-agotado" },
  neutro: { texto: "text-grafito", punto: "bg-grafito/50" },
} as const;

/** Estado con un punto de color. `activo` es atajo de verde (sí) o gris (no). */
export function Etiqueta({
  activo,
  tono,
  children,
}: {
  activo?: boolean;
  tono?: keyof typeof colorTono;
  children: ReactNode;
}) {
  const c = colorTono[tono ?? (activo ? "ok" : "neutro")];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold ${c.texto}`}>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${c.punto}`} />
      {children}
    </span>
  );
}

export function Encabezado({ titulo, descripcion, accion }: { titulo: string; descripcion?: string; accion?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] leading-tight font-bold text-tinta">{titulo}</h1>
        {descripcion && <p className="mt-1 max-w-[60ch] text-[15px] text-grafito">{descripcion}</p>}
      </div>
      {accion}
    </header>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-[10px] border border-linea bg-white ${className}`}>{children}</section>;
}
