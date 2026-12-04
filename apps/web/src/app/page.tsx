import { redirect } from "next/navigation";

// La pantalla de inicio revisa la sesión; si no hay, manda al login.
export default function Raiz() {
  redirect("/inicio");
}
