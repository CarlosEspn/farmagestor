ALTER TABLE "detalle_venta" ADD COLUMN "costo_unitario" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "movimientos_inventario" ADD COLUMN "costo_unitario" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "productos" ADD COLUMN "costo" numeric(10, 2);--> statement-breakpoint
ALTER TABLE "productos" ADD CONSTRAINT "productos_costo_no_negativo" CHECK ("productos"."costo" is null or "productos"."costo" >= 0);