-- WK-01 (K4-d.3a, E-K4-10, E-K4-22): Wert für Lieferanten, geschätzt, je Initiative und Jahr;
-- käuferprivat, nie Abrechnungsgrundlage.
CREATE TABLE "value_supplier_estimate" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"initiative_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"low_cents" bigint NOT NULL,
	"high_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"basis" text NOT NULL,
	"estimated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "value_supplier_estimate_je_jahr" UNIQUE("initiative_id","year"),
	CONSTRAINT "value_supplier_estimate_spanne" CHECK (0 <= "value_supplier_estimate"."low_cents" and "value_supplier_estimate"."low_cents" <= "value_supplier_estimate"."high_cents")
);
--> statement-breakpoint
ALTER TABLE "value_supplier_estimate" ADD CONSTRAINT "value_supplier_estimate_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_supplier_estimate" ADD CONSTRAINT "value_supplier_estimate_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
SELECT app_apply_layer('value_supplier_estimate', 'buyer_private');
