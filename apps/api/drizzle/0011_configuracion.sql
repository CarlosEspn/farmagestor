ALTER TABLE "farmacias" ADD COLUMN "ajustes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "turnos_caja" ADD COLUMN "tarjeta_esperada" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "turnos_caja" ADD COLUMN "tarjeta_terminal" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN "referencia_pago" text;