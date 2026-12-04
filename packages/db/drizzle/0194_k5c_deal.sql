-- DL-01 (K5-c.1, E-K5-14): Deal zwischen beiden Seiten einer Akte. Der Deal gehört der Seite, die
-- ihn vorschlägt, jede Fassung (deal_offer) der Seite, die sie sendet; beide sind geteilt und werden
-- nie überschrieben. Der Stand folgt im Dienst aus der jüngsten Fassung, so schreibt keine Seite in
-- Zeilen der anderen. Die Freigaberegel des Lieferanten (E-K5-3, T5-LP2) ist je Organisation privat.
CREATE TABLE "deal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"title" text NOT NULL,
	"proposed_by_side" text NOT NULL,
	"answer_due" date,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "deal_titel" CHECK (length(trim("deal"."title")) between 1 and 120),
	CONSTRAINT "deal_seite" CHECK ("deal"."proposed_by_side" in ('buyer', 'supplier'))
);
--> statement-breakpoint
CREATE TABLE "deal_offer" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"deal_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text,
	"value_cents" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"author_kind" text NOT NULL,
	"sent_by" text NOT NULL,
	"sent_by_name" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"second_required" boolean DEFAULT false NOT NULL,
	"second_by" text,
	"second_by_name" text,
	"second_at" timestamp with time zone,
	CONSTRAINT "deal_offer_fassung" UNIQUE("deal_id","version"),
	CONSTRAINT "deal_offer_art" CHECK ("deal_offer"."kind" in ('vorschlag', 'gegenvorschlag', 'annahme_mit_bedingung', 'annahme', 'bestaetigung', 'ablehnung', 'zurueckgezogen')),
	CONSTRAINT "deal_offer_seite" CHECK ("deal_offer"."side" in ('buyer', 'supplier')),
	CONSTRAINT "deal_offer_kennzeichnung" CHECK ("deal_offer"."author_kind" in ('mensch', 'mit_reziproq', 'reziproq')),
	CONSTRAINT "deal_offer_wert" CHECK ("deal_offer"."value_cents" is null or "deal_offer"."value_cents" >= 0),
	CONSTRAINT "deal_offer_waehrung_iso" CHECK ("deal_offer"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "deal_offer_bedingungen" CHECK (jsonb_typeof("deal_offer"."terms") = 'array')
);
--> statement-breakpoint
CREATE TABLE "supplier_approval_rule" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"second_person_from_cents" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"updated_by" text NOT NULL,
	"updated_by_name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "supplier_approval_rule_wert" CHECK ("supplier_approval_rule"."second_person_from_cents" is null or "supplier_approval_rule"."second_person_from_cents" >= 0),
	CONSTRAINT "supplier_approval_rule_waehrung_iso" CHECK ("supplier_approval_rule"."currency" ~ '^[A-Z]{3}$')
);
--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal" ADD CONSTRAINT "deal_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_offer" ADD CONSTRAINT "deal_offer_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_offer" ADD CONSTRAINT "deal_offer_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deal_offer" ADD CONSTRAINT "deal_offer_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_approval_rule" ADD CONSTRAINT "supplier_approval_rule_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deal_relationship" ON "deal" USING btree ("relationship_id","created_at");--> statement-breakpoint
CREATE INDEX "deal_offer_deal" ON "deal_offer" USING btree ("deal_id","version");--> statement-breakpoint
CREATE INDEX "supplier_approval_rule_org" ON "supplier_approval_rule" USING btree ("org_id","updated_at");--> statement-breakpoint
SELECT app_apply_layer('deal', 'shared');--> statement-breakpoint
SELECT app_apply_layer('deal_offer', 'shared');--> statement-breakpoint
SELECT app_apply_layer('supplier_approval_rule', 'org_private');
