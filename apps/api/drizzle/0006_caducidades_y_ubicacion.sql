ALTER TYPE "public"."tipo_movimiento" ADD VALUE 'MERMA';--> statement-breakpoint
CREATE TABLE "consumos_lote" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venta_id" uuid NOT NULL,
	"lote_id" uuid NOT NULL,
	"cantidad" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "lotes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"producto_id" uuid NOT NULL,
	"numero" text,
	"caduca" date NOT NULL,
	"existencia" integer NOT NULL,
	"recibido" integer NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lotes_existencia_no_negativa" CHECK ("lotes"."existencia" >= 0)
);
--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "estante" text;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "nivel" integer;--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "espacio" integer;--> statement-breakpoint
ALTER TABLE "consumos_lote" ADD CONSTRAINT "consumos_lote_venta_id_ventas_id_fk" FOREIGN KEY ("venta_id") REFERENCES "public"."ventas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consumos_lote" ADD CONSTRAINT "consumos_lote_lote_id_lotes_id_fk" FOREIGN KEY ("lote_id") REFERENCES "public"."lotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lotes" ADD CONSTRAINT "lotes_producto_id_productos_id_fk" FOREIGN KEY ("producto_id") REFERENCES "public"."productos"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consumos_lote_venta_idx" ON "consumos_lote" USING btree ("venta_id");--> statement-breakpoint
CREATE INDEX "lotes_farmacia_caduca_idx" ON "lotes" USING btree ("farmacia_id","caduca");--> statement-breakpoint
CREATE INDEX "lotes_producto_idx" ON "lotes" USING btree ("producto_id");