-- LA-01 KN-48 (K5-e.2, E-K5-21): Reibung eines Kunden beim Lieferanten aus den eigenen Daten, je
-- Kostenart mit Quelle, dazu die eigene Untergrenze. Lieferantenprivat: Der Kunde sieht weder Zeilen
-- noch Anzahlen; in die Mitte geht höchstens die Spanne als cost_range (T5-LA3).
CREATE TABLE "supplier_friction" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"events" integer NOT NULL,
	"parts" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"low_cents" bigint NOT NULL,
	"high_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"floor" jsonb,
	"computed_by" text NOT NULL,
	"computed_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "supplier_friction_zeitraum" CHECK ("supplier_friction"."period_to" >= "supplier_friction"."period_from"),
	CONSTRAINT "supplier_friction_spanne" CHECK ("supplier_friction"."low_cents" >= 0 and "supplier_friction"."high_cents" >= "supplier_friction"."low_cents"),
	CONSTRAINT "supplier_friction_teile" CHECK (jsonb_typeof("supplier_friction"."parts") = 'array'),
	CONSTRAINT "supplier_friction_waehrung_iso" CHECK ("supplier_friction"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "supplier_friction" ADD CONSTRAINT "supplier_friction_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_friction_relationship" ON "supplier_friction" USING btree ("relationship_id","computed_at");--> statement-breakpoint
SELECT app_apply_layer('supplier_friction', 'supplier_private');
