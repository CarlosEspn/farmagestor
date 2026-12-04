"use client";

import { Equipo } from "@/components/equipo";
import { SoloPara } from "@/components/permiso";
import { Encabezado } from "@/components/ui";

export default function EquipoPage() {
  return (
    <SoloPara roles={["GERENTE"]}>
      <Encabezado
        titulo="Equipo"
        descripcion="Crea una cuenta para cada cajero y doctor. Cada quien entra con su usuario y solo ve lo de su rol."
      />
      <Equipo ruta="/usuarios" rolesEditables={["DOCTOR", "CAJERO"]} />
    </SoloPara>
  );
}
