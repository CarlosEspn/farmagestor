import type { Rol } from "./api";

export interface Seccion {
  href: string;
  nombre: string;
  descripcion: string;
  roles: Rol[];
  /** Etapa del plan en que se programa; mientras no esté lista se muestra como pendiente. */
  etapa?: number;
}

export const SECCIONES: Seccion[] = [
  {
    href: "/inicio",
    nombre: "Inicio",
    descripcion: "Resumen de lo que puedes hacer",
    roles: ["GERENTE", "CAJERO", "DOCTOR"],
  },
  {
    href: "/farmacias",
    nombre: "Farmacias",
    descripcion: "Da de alta farmacias, sus gerentes y suspende o reactiva el acceso",
    roles: ["ADMIN"],
  },
  {
    href: "/caja",
    nombre: "Caja",
    descripcion: "Cobra, imprime tickets y haz el corte del turno",
    roles: ["GERENTE", "CAJERO"],
  },
  {
    href: "/inventario",
    nombre: "Inventario",
    descripcion: "Medicamentos, existencias y lista de lo que hay que reabastecer",
    roles: ["GERENTE"],
  },
  {
    href: "/consultas",
    nombre: "Consultas",
    descripcion: "Pacientes, consultas, recetas y registro diario",
    roles: ["DOCTOR"],
  },
  {
    // El doctor ve el mismo inventario, pero solo para consultar.
    href: "/inventario",
    nombre: "Inventario",
    descripcion: "Qué medicamentos hay y cuánto, solo para consultar",
    roles: ["DOCTOR"],
  },
  {
    href: "/equipo",
    nombre: "Equipo",
    descripcion: "Crea cuentas para tus cajeros y doctores",
    roles: ["GERENTE"],
  },
];

export const seccionesDe = (rol: Rol) => SECCIONES.filter((s) => s.roles.includes(rol));

/** Primera pantalla después de iniciar sesión. El admin entra directo a Farmacias. */
export const pantallaInicial = (rol: Rol) => (rol === "ADMIN" ? "/farmacias" : "/inicio");
