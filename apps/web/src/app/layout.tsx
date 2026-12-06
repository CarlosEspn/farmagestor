import type { Metadata } from "next";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/sora";
import "./globals.css";

export const metadata: Metadata = {
  title: "FarmaGestor",
  description: "Caja, inventario y consultas para tu farmacia",
};

/** Pone el modo oscuro antes de pintar la página, para que no parpadee en blanco. */
const temaGuardado = `try{if(localStorage.getItem("fg-tema")==="oscuro")document.documentElement.dataset.tema="oscuro"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: temaGuardado }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
