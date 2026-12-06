CREATE TABLE "bitacora" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"usuario_id" uuid,
	"tipo" text NOT NULL,
	"descripcion" text NOT NULL,
	"monto" numeric(10, 2),
	"venta_id" uuid,
	"consulta_id" uuid,
	"producto_id" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bitacora" ADD CONSTRAINT "bitacora_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bitacora" ADD CONSTRAINT "bitacora_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bitacora_farmacia_idx" ON "bitacora" USING btree ("farmacia_id","creado_en");--> statement-breakpoint
CREATE INDEX "bitacora_usuario_idx" ON "bitacora" USING btree ("usuario_id","creado_en");--> statement-breakpoint
-- El historial solo crece: nadie puede cambiar ni borrar lo que ya quedó anotado.
CREATE FUNCTION "bitacora_solo_agregar"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'El historial no se puede cambiar ni borrar';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "bitacora_no_cambia" BEFORE UPDATE OR DELETE ON "bitacora" FOR EACH ROW EXECUTE FUNCTION "bitacora_solo_agregar"();
--> statement-breakpoint
CREATE TRIGGER "bitacora_no_se_vacia" BEFORE TRUNCATE ON "bitacora" FOR EACH STATEMENT EXECUTE FUNCTION "bitacora_solo_agregar"();
--> statement-breakpoint
-- Lo que ya pasó antes de esta versión se pasa al historial, para que el gerente vea todo desde el principio.
CREATE FUNCTION pg_temp.pesos(n numeric) RETURNS text LANGUAGE sql AS $$ SELECT '$' || to_char(n, 'FM999,999,990.00') $$;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "monto", "venta_id", "creado_en")
SELECT v.farmacia_id, v.usuario_id, 'VENTA',
  'Cobró la venta ' || v.folio || ' por ' || pg_temp.pesos(v.total) || ' ' ||
  CASE v.forma_pago WHEN 'EFECTIVO' THEN 'en efectivo' WHEN 'TARJETA' THEN 'con tarjeta' ELSE 'por transferencia' END ||
  ' (' || d.piezas || CASE WHEN d.piezas = 1 THEN ' pieza)' ELSE ' piezas)' END,
  v.total, v.id, v.creado_en
FROM "ventas" v
CROSS JOIN LATERAL (SELECT coalesce(sum(dv.cantidad), 0)::int AS piezas FROM "detalle_venta" dv WHERE dv.venta_id = v.id) d;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "monto", "venta_id", "creado_en")
SELECT v.farmacia_id, v.cancelada_por, 'VENTA_CANCELADA',
  'Canceló la venta ' || v.folio || ' de ' || pg_temp.pesos(v.total) || '. Motivo: ' || coalesce(v.motivo_cancelacion, 'sin motivo'),
  v.total, v.id, coalesce(v.cancelada_en, v.creado_en)
FROM "ventas" v
WHERE v.estado = 'CANCELADA';
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "monto", "creado_en")
SELECT t.farmacia_id, t.usuario_id, 'TURNO_ABIERTO',
  'Abrió su turno de caja con ' || pg_temp.pesos(t.fondo_inicial) || ' de fondo', t.fondo_inicial, t.abierto_en
FROM "turnos_caja" t;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "monto", "creado_en")
SELECT t.farmacia_id, t.usuario_id, 'TURNO_CERRADO',
  'Hizo el corte de caja: debía haber ' || pg_temp.pesos(t.efectivo_esperado) || ' en efectivo y contó ' || pg_temp.pesos(t.efectivo_contado) ||
  CASE
    WHEN t.efectivo_contado = t.efectivo_esperado THEN ' (cuadró exacto)'
    WHEN t.efectivo_contado < t.efectivo_esperado THEN ' (faltaron ' || pg_temp.pesos(t.efectivo_esperado - t.efectivo_contado) || ')'
    ELSE ' (sobraron ' || pg_temp.pesos(t.efectivo_contado - t.efectivo_esperado) || ')'
  END ||
  CASE WHEN t.nota_cierre IS NOT NULL THEN '. Nota: ' || t.nota_cierre ELSE '' END,
  t.efectivo_contado - t.efectivo_esperado, t.cerrado_en
FROM "turnos_caja" t
WHERE t.cerrado_en IS NOT NULL AND t.efectivo_esperado IS NOT NULL AND t.efectivo_contado IS NOT NULL;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "producto_id", "creado_en")
SELECT m.farmacia_id, m.usuario_id,
  CASE m.tipo WHEN 'ALTA' THEN 'PRODUCTO_NUEVO' WHEN 'ENTRADA' THEN 'ENTRADA' WHEN 'AJUSTE' THEN 'AJUSTE' ELSE 'BAJA' END,
  CASE m.tipo
    WHEN 'ALTA' THEN 'Dio de alta ' || concat_ws(' ', p.nombre, p.concentracion, p.presentacion) || ' con ' || m.cantidad || ' piezas'
    WHEN 'ENTRADA' THEN 'Dio entrada a ' || m.cantidad || ' de ' || concat_ws(' ', p.nombre, p.concentracion, p.presentacion) ||
      CASE WHEN m.motivo IS NOT NULL THEN ' (' || m.motivo || ')' ELSE '' END
    WHEN 'AJUSTE' THEN 'Ajustó la existencia de ' || concat_ws(' ', p.nombre, p.concentracion, p.presentacion) || ' de ' ||
      (m.existencia_despues - m.cantidad) || ' a ' || m.existencia_despues ||
      CASE WHEN m.motivo IS NOT NULL THEN '. Motivo: ' || m.motivo ELSE '' END
    ELSE 'Sacó ' || abs(m.cantidad) || ' de ' || concat_ws(' ', p.nombre, p.concentracion, p.presentacion) || ' del inventario' ||
      CASE WHEN m.motivo IS NOT NULL THEN '. Motivo: ' || m.motivo ELSE '' END
  END,
  m.producto_id, m.creado_en
FROM "movimientos_inventario" m
JOIN "productos" p ON p.id = m.producto_id
WHERE m.tipo IN ('ALTA', 'ENTRADA', 'AJUSTE', 'MERMA') AND m.usuario_id IS NOT NULL;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "consulta_id", "creado_en")
SELECT c.farmacia_id, c.doctor_id, 'CONSULTA', 'Registró la consulta de ' || pa.nombre, c.id, c.creado_en
FROM "consultas" c
JOIN "pacientes" pa ON pa.id = c.paciente_id;
--> statement-breakpoint
INSERT INTO "bitacora" ("farmacia_id", "usuario_id", "tipo", "descripcion", "consulta_id", "creado_en")
SELECT r.farmacia_id, rv.creado_por, 'RECETA',
  CASE WHEN rv.version = 1 THEN 'Hizo la receta folio ' || r.folio || ' para ' || pa.nombre
       ELSE 'Cambió la receta folio ' || r.folio || ' de ' || pa.nombre || ' (versión ' || rv.version || ')' END,
  c.id, rv.creado_en
FROM "receta_versiones" rv
JOIN "recetas" r ON r.id = rv.receta_id
JOIN "consultas" c ON c.id = r.consulta_id
JOIN "pacientes" pa ON pa.id = c.paciente_id;
