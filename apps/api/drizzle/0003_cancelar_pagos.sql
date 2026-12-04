ALTER TABLE "pagos" ADD COLUMN "cancelado_en" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "cancelado_por" uuid;--> statement-breakpoint
ALTER TABLE "pagos" ADD COLUMN "motivo_cancelacion" text;--> statement-breakpoint
ALTER TABLE "pagos" ADD CONSTRAINT "pagos_cancelado_por_usuarios_id_fk" FOREIGN KEY ("cancelado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Los pagos iniciales ya guardados: antes de pagar, la farmacia "vencía" el día que se creó.
-- Así, si se cancela un pago inicial, la farmacia queda bloqueada en vez de quedar sin vencimiento.
UPDATE "pagos" SET "vence_antes" = ("creado_en" AT TIME ZONE 'America/Mexico_City')::date WHERE "tipo" = 'PAGO' AND "nota" = 'Pago inicial' AND "vence_antes" IS NULL;
