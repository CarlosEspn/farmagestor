CREATE TYPE "public"."estado_pedido" AS ENUM('PENDIENTE', 'RECIBIDO', 'CANCELADO');--> statement-breakpoint
CREATE TABLE "pedido_detalle" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"pedido_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"cantidad" integer NOT NULL,
	"cantidad_recibida" integer,
	"costo_unitario" numeric(10, 2)
);
--> statement-breakpoint
CREATE TABLE "pedidos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"folio" integer NOT NULL,
	"proveedor_id" uuid NOT NULL,
	"estado" "estado_pedido" DEFAULT 'PENDIENTE' NOT NULL,
	"nota" text,
	"creado_por" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"recibido_en" timestamp with time zone,
	"recibido_por" uuid,
	"cancelado_en" timestamp with time zone,
	"cancelado_por" uuid
);
--> statement-breakpoint
CREATE TABLE "proveedores" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"telefono" text,
	"agente" text,
	"dias_visita" integer[] DEFAULT '{}'::integer[] NOT NULL,
	"rfc" text,
	"direccion" text,
	"activo" boolean DEFAULT true NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "ultimo_pedido" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD COLUMN "proveedor_id" uuid;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD COLUMN "pedido_id" uuid;--> statement-breakpoint
ALTER TABLE "pedido_detalle" ADD CONSTRAINT "pedido_detalle_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedido_detalle" ADD CONSTRAINT "pedido_detalle_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_recibido_por_usuarios_id_fk" FOREIGN KEY ("recibido_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "proveedores" ADD CONSTRAINT "proveedores_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pedido_detalle_unico" ON "pedido_detalle" USING btree ("pedido_id","producto_id");--> statement-breakpoint
CREATE UNIQUE INDEX "pedidos_folio_unico" ON "pedidos" USING btree ("farmacia_id","folio");--> statement-breakpoint
CREATE INDEX "pedidos_farmacia_idx" ON "pedidos" USING btree ("farmacia_id","estado","creado_en");--> statement-breakpoint
CREATE UNIQUE INDEX "proveedores_nombre_unico" ON "proveedores" USING btree ("farmacia_id",lower("nombre"));--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_proveedor_id_proveedores_id_fk" FOREIGN KEY ("proveedor_id") REFERENCES "public"."proveedores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_pedido_id_pedidos_id_fk" FOREIGN KEY ("pedido_id") REFERENCES "public"."pedidos"("id") ON DELETE no action ON UPDATE no action;