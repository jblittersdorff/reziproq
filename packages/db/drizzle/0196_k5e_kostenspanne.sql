-- LA-01 KN-49 (K5-e.1, E-K5-20): Kostenspanne des Lieferanten, freiwillig und nur durch einen
-- Menschen geteilt. Geteilt (shared) im Besitz des Lieferanten; der Kunde sieht nur die Spanne.
-- Zurückziehen setzt withdrawn_*, die Zeile bleibt für den Verlauf (E-K5-4).
CREATE TABLE "cost_range" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"deal_id" uuid,
	"low_cents" bigint NOT NULL,
	"high_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"shared_by" text NOT NULL,
	"shared_by_name" text NOT NULL,
	"shared_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"withdrawn_by" text,
	"withdrawn_by_name" text,
	"withdrawn_at" timestamp with time zone,
	CONSTRAINT "cost_range_spanne" CHECK ("cost_range"."low_cents" >= 0 and "cost_range"."high_cents" >= "cost_range"."low_cents"),
	CONSTRAINT "cost_range_waehrung_iso" CHECK ("cost_range"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "cost_range_zurueckgezogen" CHECK (("cost_range"."withdrawn_at" is null) = ("cost_range"."withdrawn_by" is null))
);
--> statement-breakpoint
ALTER TABLE "cost_range" ADD CONSTRAINT "cost_range_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_range" ADD CONSTRAINT "cost_range_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_range" ADD CONSTRAINT "cost_range_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cost_range_relationship" ON "cost_range" USING btree ("relationship_id","shared_at");--> statement-breakpoint
SELECT app_apply_layer('cost_range', 'shared');--> statement-breakpoint
-- ZA-01 Regel 3: kein Agent stellt eine Spanne ohne Token eines Menschen in die Mitte
SELECT app_guard_shared_attach('cost_range');
