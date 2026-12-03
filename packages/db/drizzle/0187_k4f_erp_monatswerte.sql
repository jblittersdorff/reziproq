-- K4-f.4 (E-K4-35): Ist-Werte aus dem Monatsabschluss des ERP (Anbindung, Elementart erp_month_close)

ALTER TABLE "initiative_input_month" DROP CONSTRAINT "initiative_input_month_source";--> statement-breakpoint
ALTER TABLE "initiative_input_month" ADD CONSTRAINT "initiative_input_month_source" CHECK ("initiative_input_month"."source" in ('manual', 'csv', 'erp'));