/** Cruz de farmacia trazada como renglón de receta, sobre un cuadro azul: el símbolo de la app. */
export function Marca() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-acento text-sobre-color shadow-[0_0_26px_var(--brillo-1)]">
        <svg width="21" height="21" viewBox="0 0 26 26" aria-hidden>
          <path
            d="M9 2h8v7h7v8h-7v7H9v-7H2V9h7z"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path d="M9.5 13h7" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
        </svg>
      </span>
      <span className="font-titulo text-[19px] font-bold tracking-[-0.02em] text-tinta">FarmaGestor</span>
    </span>
  );
}
