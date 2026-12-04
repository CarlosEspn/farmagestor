CREATE TYPE "public"."estado_venta" AS ENUM('PAGADA', 'CANCELADA');--> statement-breakpoint
CREATE TYPE "public"."forma_pago" AS ENUM('EFECTIVO', 'TARJETA', 'TRANSFERENCIA');--> statement-breakpoint
CREATE TYPE "public"."tipo_movimiento" AS ENUM('ALTA', 'ENTRADA', 'AJUSTE', 'VENTA', 'CANCELACION');--> statement-breakpoint
CREATE TABLE "detalle_venta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venta_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"descripcion" text NOT NULL,
	"cantidad" integer NOT NULL,
	"precio_unitario" numeric(10, 2) NOT NULL,
	"subtotal" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "movimientos_inventario" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"tipo" "tipo_movimiento" NOT NULL,
	"cantidad" integer NOT NULL,
	"existencia_despues" integer NOT NULL,
	"motivo" text,
	"venta_id" uuid,
	"usuario_id" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "productos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"sustancia_activa" text,
	"concentracion" text,
	"presentacion" text,
	"categoria" text,
	"codigo_barras" text,
	"precio" numeric(10, 2) NOT NULL,
	"existencia" integer DEFAULT 0 NOT NULL,
	"stock_minimo" integer DEFAULT 5 NOT NULL,
	"requiere_receta" boolean DEFAULT false NOT NULL,
	"es_antibiotico" boolean DEFAULT false NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "productos_existencia_no_negativa" CHECK ("productos"."existencia" >= 0)
);
--> statement-breakpoint
CREATE TABLE "registro_antibioticos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"venta_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"cantidad" integer NOT NULL,
	"medico_nombre" text NOT NULL,
	"medico_cedula" text NOT NULL,
	"fecha_receta" date NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "turnos_caja" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"fondo_inicial" numeric(10, 2) NOT NULL,
	"abierto_en" timestamp with time zone DEFAULT now() NOT NULL,
	"cerrado_en" timestamp with time zone,
	"efectivo_esperado" numeric(10, 2),
	"efectivo_contado" numeric(10, 2),
	"nota_cierre" text
);
--> statement-breakpoint
CREATE TABLE "ventas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"folio" integer NOT NULL,
	"turno_id" uuid NOT NULL,
	"usuario_id" uuid NOT NULL,
	"total" numeric(10, 2) NOT NULL,
	"forma_pago" "forma_pago" NOT NULL,
	"efectivo_recibido" numeric(10, 2),
	"cambio" numeric(10, 2),
	"estado" "estado_venta" DEFAULT 'PAGADA' NOT NULL,
	"cancelada_en" timestamp with time zone,
	"cancelada_por" uuid,
	"motivo_cancelacion" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "ultimo_folio" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "detalle_venta" ADD CONSTRAINT "detalle_venta_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "detalle_venta" ADD CONSTRAINT "detalle_venta_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "productos" ADD CONSTRAINT "productos_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD CONSTRAINT "registro_antibioticos_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD CONSTRAINT "registro_antibioticos_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD CONSTRAINT "registro_antibioticos_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turnos_caja" ADD CONSTRAINT "turnos_caja_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "turnos_caja" ADD CONSTRAINT "turnos_caja_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_turno_id_turnos_caja_id_fk" FOREIGN KEY ("turno_id") REFERENCES "public"."turnos_caja"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_usuario_id_usuarios_id_fk" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_cancelada_por_usuarios_id_fk" FOREIGN KEY ("cancelada_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "detalle_venta_idx" ON "detalle_venta" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "movimientos_producto_idx" ON "movimientos_inventario" USING btree ("producto_id");--> statement-breakpoint
CREATE INDEX "productos_farmacia_idx" ON "productos" USING btree ("farmacia_id");--> statement-breakpoint
CREATE UNIQUE INDEX "productos_codigo_unico" ON "productos" USING btree ("farmacia_id","codigo_barras") WHERE "productos"."codigo_barras" is not null;--> statement-breakpoint
CREATE INDEX "antibioticos_farmacia_idx" ON "registro_antibioticos" USING btree ("farmacia_id","creado_en");--> statement-breakpoint
CREATE INDEX "turnos_farmacia_idx" ON "turnos_caja" USING btree ("farmacia_id");--> statement-breakpoint
CREATE UNIQUE INDEX "turnos_uno_abierto" ON "turnos_caja" USING btree ("usuario_id") WHERE "turnos_caja"."cerrado_en" is null;--> statement-breakpoint
CREATE INDEX "ventas_farmacia_idx" ON "ventas" USING btree ("farmacia_id","creado_en");--> statement-breakpoint
CREATE UNIQUE INDEX "ventas_folio_unico" ON "ventas" USING btree ("farmacia_id","folio");