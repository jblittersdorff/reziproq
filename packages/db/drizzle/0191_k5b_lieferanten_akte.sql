-- LP-01 (K5-b.1, E-K5-9): Nur für dich in der Akte des Lieferanten. Kundenwert (customer_rating,
-- A-, B- oder C-Kunde mit Umsatz und Anteil) und Notizen des Lieferanten je Kunde. Beide
-- lieferantenprivat: Der Käufer sieht weder Zeilen noch Anzahlen, und der Lieferant sieht sie nur im
-- Kontext genau dieses Kunden (app_is_relationship_supplier mit app_current_customer_id).
CREATE TABLE "customer_rating" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"rating" text NOT NULL,
	"product_line" text,
	"year" integer,
	"revenue_cents" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"share_percent" smallint,
	"updated_by" text NOT NULL,
	"updated_by_name" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "customer_rating_klasse" CHECK ("customer_rating"."rating" in ('A', 'B', 'C')),
	CONSTRAINT "customer_rating_produktlinie" CHECK ("customer_rating"."product_line" is null or length(trim("customer_rating"."product_line")) between 1 and 100),
	CONSTRAINT "customer_rating_jahr" CHECK ("customer_rating"."year" is null or "customer_rating"."year" between 2000 and 2100),
	CONSTRAINT "customer_rating_umsatz" CHECK ("customer_rating"."revenue_cents" is null or ("customer_rating"."revenue_cents" >= 0 and "customer_rating"."year" is not null)),
	CONSTRAINT "customer_rating_waehrung_iso" CHECK ("customer_rating"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "customer_rating_anteil" CHECK ("customer_rating"."share_percent" is null or "customer_rating"."share_percent" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "supplier_note" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"author_user_id" text NOT NULL,
	"author_name" text NOT NULL,
	"text" text NOT NULL,
	"context" text,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "supplier_note_text" CHECK (length(trim("supplier_note"."text")) between 1 and 2000),
	CONSTRAINT "supplier_note_zusatz" CHECK ("supplier_note"."context" is null or length(trim("supplier_note"."context")) between 1 and 200)
);
--> statement-breakpoint
ALTER TABLE "customer_rating" ADD CONSTRAINT "customer_rating_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_note" ADD CONSTRAINT "supplier_note_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "customer_rating_relationship" ON "customer_rating" USING btree ("relationship_id","updated_at");--> statement-breakpoint
CREATE INDEX "supplier_note_relationship" ON "supplier_note" USING btree ("relationship_id","created_at");--> statement-breakpoint
SELECT app_apply_layer('customer_rating', 'supplier_private');--> statement-breakpoint
SELECT app_apply_layer('supplier_note', 'supplier_private');
