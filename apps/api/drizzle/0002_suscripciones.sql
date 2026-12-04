CREATE TYPE "public"."tipo_pago" AS ENUM('PAGO', 'AJUSTE');--> statement-breakpoint
CREATE TABLE "pagos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"tipo" "tipo_pago" NOT NULL,
	"meses" integer,
	"vence_antes" date,
	"vence_despues" date,
	"monto" numeric(10, 2),
	"nota" text,
	"registrado_por" uuid,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "vence_el" date;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_registrado_por_usuarios_id_fk" FOREIGN KEY ("registrado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pagos_farmacia_idx" ON "pagos" USING btree ("farmacia_id");