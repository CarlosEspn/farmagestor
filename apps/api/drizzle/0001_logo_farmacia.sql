ALTER TABLE "farmacias" ADD COLUMN "logo" "bytea";--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "logo_tipo" text;--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "logo_actualizado_en" timestamp with time zone;