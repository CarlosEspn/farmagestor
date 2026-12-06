"use client";

import { useRouter } from "next/navigation";
import { EditorPedido } from "@/components/editor-pedido";
import { SoloPara } from "@/components/permiso";
import { Encabezado, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import type { Pedido } from "@/lib/pedidos";

/** Un pedido desde cero (para lo que no está en Por reabastecer). */
export default function NuevoPedidoPage() {
  const router = useRouter();
  return (
    <SoloPara roles={["GERENTE"]}>
      <Encabezado
        titulo="Nuevo pedido"
        descripcion="Elige el proveedor y busca los productos. Para pedir lo que llegó a su mínimo es más rápido desde Por reabastecer."
      />
      <Panel className="p-5">
        <EditorPedido
          inicial={{ proveedorId: "", nota: "", renglones: [] }}
          textoGuardar="Guardar pedido"
          onGuardar={async (datos) => {
            const p = await api<Pedido>("/pedidos", { method: "POST", body: datos });
            router.push(`/inventario/pedidos/${p.id}?nuevo=1`);
          }}
          onCancelar={() => router.push("/inventario/pedidos")}
        />
      </Panel>
    </SoloPara>
  );
}
