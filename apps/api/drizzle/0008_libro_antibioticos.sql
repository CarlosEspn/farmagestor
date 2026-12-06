ALTER TABLE "farmacias" ADD COLUMN "ultimo_registro_antibiotico" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD COLUMN "numero" integer;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD COLUMN "medico_domicilio" text;--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ADD COLUMN "receta_retenida" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Las ventas de antibióticos que ya había reciben su número, en el orden en que se hicieron (uno por venta).
UPDATE "registro_antibioticos" r SET "numero" = n.numero
FROM (
  SELECT "venta_id", dense_rank() OVER (PARTITION BY "farmacia_id" ORDER BY min("creado_en"), "venta_id")::int AS numero
  FROM "registro_antibioticos"
  GROUP BY "farmacia_id", "venta_id"
) n
WHERE n."venta_id" = r."venta_id";--> statement-breakpoint
UPDATE "farmacias" f SET "ultimo_registro_antibiotico" = m.ultimo
FROM (SELECT "farmacia_id", max("numero") AS ultimo FROM "registro_antibioticos" GROUP BY "farmacia_id") m
WHERE m."farmacia_id" = f."id";--> statement-breakpoint
ALTER TABLE "registro_antibioticos" ALTER COLUMN "numero" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "antibioticos_numero_idx" ON "registro_antibioticos" USING btree ("farmacia_id","numero");
