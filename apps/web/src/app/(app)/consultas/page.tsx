import { EnConstruccion } from "@/components/en-construccion";

export default function ConsultasPage() {
  return (
    <EnConstruccion
      href="/consultas"
      pendientes={[
        "Registrar pacientes y sus consultas",
        "Hacer recetas viendo si hay existencia de cada medicamento",
        "Recibir sugerencias de medicamentos similares cuando algo está agotado",
        "Editar e imprimir recetas",
      ]}
    />
  );
}
