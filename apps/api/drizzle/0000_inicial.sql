CREATE TYPE "public"."rol" AS ENUM('ADMIN', 'GERENTE', 'CAJERO', 'DOCTOR');--> statement-breakpoint
CREATE TABLE "farmacias" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nombre" text NOT NULL,
	"direccion" text,
	"telefono" text,
	"activa" boolean DEFAULT true NOT NULL,
	"creada_en" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usuarios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"farmacia_id" uuid,
	"nombre" text NOT NULL,
	"usuario" text NOT NULL,
	"password_hash" text NOT NULL,
	"rol" "rol" NOT NULL,
	"activo" boolean DEFAULT true NOT NULL,
	"cedula" text,
	"institucion_cedula" text,
	"especialidad" text,
	"domicilio_consultorio" text,
	"telefono_consultorio" text,
	"creado_en" timestamp with time zone DEFAULT now() NOT NULL,
	"actualizado_en" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usuarios_usuario_unique" UNIQUE("usuario")
);
--> statement-breakpoint
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_farmacia_id_farmacias_id_fk" FOREIGN KEY ("farmacia_id") REFERENCES "public"."farmacias"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usuarios_farmacia_idx" ON "usuarios" USING btree ("farmacia_id");