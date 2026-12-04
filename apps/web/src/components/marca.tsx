/** Cruz de farmacia trazada como renglón de receta: el símbolo de la app. */
export function Marca({ claro = false }: { claro?: boolean }) {
  const color = claro ? "#ffffff" : "var(--color-tinta)";
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
        <path
          d="M9 2h8v7h7v8h-7v7H9v-7H2V9h7z"
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
        <path d="M9.5 13h7" stroke={color} strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <span className="text-[19px] font-bold tracking-[-0.01em]" style={{ color }}>
        FarmaGestor
      </span>
    </span>
  );
}
