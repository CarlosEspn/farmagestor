import type { NombreIcono } from "@/components/iconos";
import type { Rol } from "./api";

/** Evento para que el menú vuelva a pedir sus números sin cambiar de pantalla (al recibir un pedido, por ejemplo). */
export const EVENTO_CONTADORES = "fg-contadores";
export const actualizarContadores = () => window.dispatchEvent(new Event(EVENTO_CONTADORES));

/** Números que se muestran en el menú junto a una opción. */
export type ClaveContador = "reabastecer" | "caducidades" | "pedidos";

export interface SubSeccion {
  href: string;
  nombre: string;
  contador?: ClaveContador;
  /** Si solo la ven algunos roles de la sección. */
  roles?: Rol[];
}

export interface Seccion {
  href: string;
  nombre: string;
  descripcion: string;
  icono: NombreIcono;
  roles: Rol[];
  /** Opciones que salen debajo, ya dentro de la sección. */
  hijos?: SubSeccion[];
  /** Etapa del plan en que se programa; mientras no esté lista se muestra como pendiente. */
  etapa?: number;
}

export const SECCIONES: Seccion[] = [
  {
    href: "/inicio",
    nombre: "Inicio",
    descripcion: "Resumen de cómo va tu farmacia hoy",
    icono: "inicio",
    roles: ["GERENTE", "CAJERO", "DOCTOR"],
  },
  {
    href: "/farmacias",
    nombre: "Farmacias",
    descripcion: "Da de alta farmacias, sus gerentes y suspende o reactiva el acceso",
    icono: "farmacias",
    roles: ["ADMIN"],
  },
  {
    href: "/caja",
    nombre: "Vender",
    descripcion: "Cobra, imprime tickets y haz el corte del turno",
    icono: "vender",
    roles: ["GERENTE", "CAJERO"],
    hijos: [
      // El gerente ve las ventas de todos en Supervisión.
      { href: "/caja/ventas", nombre: "Ventas de hoy", roles: ["CAJERO"] },
      { href: "/caja/corte", nombre: "Corte de caja" },
    ],
  },
  {
    href: "/inventario",
    nombre: "Inventario",
    descripcion: "Medicamentos, existencias, pedidos a proveedores y lista de lo que hay que reabastecer",
    icono: "inventario",
    roles: ["GERENTE"],
    hijos: [
      { href: "/inventario/reabastecer", nombre: "Por reabastecer", contador: "reabastecer" },
      { href: "/inventario/pedidos", nombre: "Pedidos", contador: "pedidos" },
      { href: "/inventario/proveedores", nombre: "Proveedores" },
      { href: "/inventario/caducidades", nombre: "Por caducar", contador: "caducidades" },
      { href: "/inventario/antibioticos", nombre: "Libro de antibióticos" },
    ],
  },
  {
    href: "/consultas",
    nombre: "Consultas",
    descripcion: "Pacientes, consultas, recetas y registro diario",
    icono: "consultas",
    roles: ["DOCTOR"],
    hijos: [
      { href: "/consultas/nueva", nombre: "Nueva consulta" },
      { href: "/consultas/pacientes", nombre: "Pacientes" },
    ],
  },
  {
    // El doctor ve el mismo inventario, pero solo para consultar.
    href: "/inventario",
    nombre: "Inventario",
    descripcion: "Qué medicamentos hay y cuánto, solo para consultar",
    icono: "inventario",
    roles: ["DOCTOR"],
  },
  {
    href: "/supervision",
    nombre: "Supervisión",
    descripcion: "Lo que hace cada cajero y cada doctor: ventas, ganancias, cancelaciones, cortes, consultas e historial",
    icono: "ojo",
    roles: ["GERENTE"],
    hijos: [
      { href: "/supervision/ganancias", nombre: "Ganancias" },
      { href: "/supervision/ventas", nombre: "Ventas" },
      { href: "/supervision/consultas", nombre: "Consultas" },
      { href: "/supervision/cortes", nombre: "Cortes de caja" },
      { href: "/supervision/historial", nombre: "Historial" },
    ],
  },
  {
    href: "/equipo",
    nombre: "Equipo",
    descripcion: "Crea cuentas para tus cajeros y doctores",
    icono: "equipo",
    roles: ["GERENTE"],
  },
  {
    href: "/configuracion",
    nombre: "Configuración",
    descripcion: "Cómo trabaja tu farmacia: formas de pago, corte de caja, ticket y avisos",
    icono: "ajustes",
    roles: ["GERENTE"],
  },
];

export const seccionesDe = (rol: Rol) =>
  SECCIONES.filter((s) => s.roles.includes(rol)).map((s) => ({
    ...s,
    hijos: s.hijos?.filter((h) => !h.roles || h.roles.includes(rol)),
  }));

/** Primera pantalla después de iniciar sesión. El admin entra directo a Farmacias. */
export const pantallaInicial = (rol: Rol) => (rol === "ADMIN" ? "/farmacias" : "/inicio");

/** ¿La dirección actual cae dentro de esta ruta? */
export const dentroDe = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
