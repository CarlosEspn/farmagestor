import type { ButtonHTMLAttributes, ComponentProps, ReactNode, SelectHTMLAttributes } from "react";

type Variante = "primario" | "secundario" | "peligro";

const estilosBoton: Record<Variante, string> = {
  primario: "bg-acento text-sobre-color hover:bg-acento-2 shadow-[0_6px_18px_var(--brillo-1)]",
  secundario: "border border-linea bg-superficie text-tinta hover:border-acento",
  peligro: "border border-agotado/40 bg-superficie text-agotado hover:border-agotado",
};

export function Boton({
  variante = "primario",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante }) {
  return (
    <button
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-xl px-4 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${estilosBoton[variante]} ${className}`}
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
  "h-11 rounded-xl border border-linea bg-superficie px-3 text-[15px] text-texto placeholder:text-grafito/70 focus:border-acento";

export function Entrada({ className = "", ...props }: ComponentProps<"input">) {
  return <input className={`${estiloEntrada} ${className}`} {...props} />;
}

export function Selector({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${estiloEntrada} ${className}`} {...props} />;
}

export function Aviso({ tipo = "error", children }: { tipo?: "error" | "ok" | "alerta"; children: ReactNode }) {
  if (!children) return null;
  const color = {
    error: "border-agotado/30 bg-agotado/8 text-agotado",
    ok: "border-existe/30 bg-existe/8 text-existe",
    alerta: "border-minimo/40 bg-minimo/12 text-alerta",
  }[tipo];
  return (
    <p role={tipo === "error" ? "alert" : "status"} className={`rounded-xl border px-3.5 py-2.5 text-[14px] ${color}`}>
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
        <h1 className="text-[30px] leading-tight font-bold text-tinta">{titulo}</h1>
        {descripcion && <p className="mt-1.5 max-w-[60ch] text-[15px] text-grafito">{descripcion}</p>}
      </div>
      {accion}
    </header>
  );
}

export function Panel({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`vidrio rounded-2xl ${className}`}>{children}</section>;
}

/** Pestañas o botones de elegir uno (Todos / Por reabastecer…). */
export function GrupoOpciones({ children, etiqueta, rol = "tablist" }: { children: ReactNode; etiqueta: string; rol?: "tablist" | "radiogroup" }) {
  return (
    <div className="vidrio flex flex-wrap gap-1 rounded-2xl p-1" role={rol} aria-label={etiqueta}>
      {children}
    </div>
  );
}

/** Clases de una opción de GrupoOpciones, según esté elegida o no. */
export const claseOpcion = (elegida: boolean) =>
  `inline-flex min-h-9 items-center gap-2 rounded-xl px-3.5 text-[14px] font-semibold transition-colors ${
    elegida ? "bg-activo text-sobre-activo shadow-[0_6px_18px_var(--brillo-1)]" : "text-grafito hover:bg-tinta-suave hover:text-tinta"
  }`;

/** Numerito junto a una opción o en el menú. */
export function Contador({ n, tono = "neutro" }: { n: number; tono?: "neutro" | "alerta" | "peligro" }) {
  const color = {
    neutro: "bg-linea/70 text-tinta",
    alerta: "bg-minimo/16 text-alerta",
    peligro: "bg-agotado/14 text-agotado",
  }[tono];
  return (
    <span className={`inline-grid h-[22px] min-w-[22px] place-items-center rounded-full px-1.5 text-[12px] font-bold ${color}`}>
      {n}
    </span>
  );
}
