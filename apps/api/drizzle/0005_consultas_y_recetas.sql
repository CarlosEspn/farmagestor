CREATE TYPE "public"."sexo" AS ENUM('FEMENINO', 'MASCULINO');--> statement-breakpoint
CREATE TABLE "consultas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"paciente_id" uuid NOT NULL,
	"doctor_id" uuid NOT NULL,
	"motivo" text NOT NULL,
	"peso_kg" numeric(5, 2),
	"talla_cm" integer,
	"temperatura_c" numeric(4, 1),
	"presion_arterial" text,
	"frecuencia_cardiaca" integer,
	"frecuencia_respiratoria" integer,
	"saturacion_oxigeno" integer,
	"exploracion" text,
	"diagnostico" text,
	"notas" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "pacientes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"nombre" text NOT NULL,
	"sexo" "sexo",
	"fecha_nacimiento" date,
	"telefono" text,
	"domicilio" text,
	"alergias" text,
	"notas" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "receta_versiones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receta_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"indicaciones" text,
	"items" jsonb NOT NULL,
	"creado_por" uuid NOT NULL,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recetas" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid NOT NULL,
	"consulta_id" uuid NOT NULL,
	"folio" integer NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizada_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recetas_consulta_id_unique" UNIQUE("consulta_id")
);
--> statement-breakpoint
ALTER TABLE "farmacias" ADD COLUMN "ultimo_folio_receta" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "ventas" ADD COLUMN "receta_id" uuid;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_paciente_id_pacientes_id_fk" FOREIGN KEY ("paciente_id") REFERENCES "public"."pacientes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_doctor_id_usuarios_id_fk" FOREIGN KEY ("doctor_id") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pacientes" ADD CONSTRAINT "pacientes_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receta_versiones" ADD CONSTRAINT "receta_versiones_receta_id_recetas_id_fk" FOREIGN KEY ("receta_id") REFERENCES "public"."recetas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "receta_versiones" ADD CONSTRAINT "receta_versiones_creado_por_usuarios_id_fk" FOREIGN KEY ("creado_por") REFERENCES "public"."usuarios"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recetas" ADD CONSTRAINT "recetas_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recetas" ADD CONSTRAINT "recetas_consulta_id_consultas_id_fk" FOREIGN KEY ("consulta_id") REFERENCES "public"."consultas"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consultas_farmacia_idx" ON "consultas" USING btree ("farmacia_id","creado_en");--> statement-breakpoint
CREATE INDEX "consultas_paciente_idx" ON "consultas" USING btree ("paciente_id");--> statement-breakpoint
CREATE INDEX "pacientes_farmacia_idx" ON "pacientes" USING btree ("farmacia_id","nombre");--> statement-breakpoint
CREATE UNIQUE INDEX "receta_version_unica" ON "receta_versiones" USING btree ("receta_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "recetas_folio_unico" ON "recetas" USING btree ("farmacia_id","folio");--> statement-breakpoint
ALTER TABLE "ventas" ADD CONSTRAINT "ventas_receta_id_recetas_id_fk" FOREIGN KEY ("receta_id") REFERENCES "public"."recetas"("id") ON DELETE no action ON UPDATE no action;