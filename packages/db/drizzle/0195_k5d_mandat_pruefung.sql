-- DL-01 Ablauf 2 (K5-d.1, E-K5-16): Prüfung jeder Fassung eines Deals gegen das geltende Mandat,
-- nur auf der Käuferseite (buyer_private). Nennt Mandat und Version, damit der Verweis nach einer
-- Änderung des Mandats bleibt (T5-DL4).
CREATE TABLE "mandate_check" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"deal_id" uuid NOT NULL,
	"deal_offer_id" uuid NOT NULL,
	"mandate_id" uuid,
	"mandate_version" integer,
	"results" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"outside" boolean DEFAULT false NOT NULL,
	"checked_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "mandate_check_results" CHECK (jsonb_typeof("mandate_check"."results") = 'object'),
	CONSTRAINT "mandate_check_version" CHECK (("mandate_check"."mandate_id" is null) = ("mandate_check"."mandate_version" is null))
);
--> statement-breakpoint
ALTER TABLE "mandate_check" ADD CONSTRAINT "mandate_check_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_check" ADD CONSTRAINT "mandate_check_deal_id_deal_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deal"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_check" ADD CONSTRAINT "mandate_check_deal_offer_id_deal_offer_id_fk" FOREIGN KEY ("deal_offer_id") REFERENCES "public"."deal_offer"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_check" ADD CONSTRAINT "mandate_check_mandate_id_mandate_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."mandate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mandate_check_offer" ON "mandate_check" USING btree ("deal_offer_id","checked_at");--> statement-breakpoint
SELECT app_apply_layer('mandate_check', 'buyer_private');--> statement-breakpoint
-- ZA-01 Regel 3 (nachgeholt aus K5-c.1): Deal und Fassungen bekommen den Token-Schutz geteilter
-- Tabellen; ein Agent stellt nichts ohne Token eines Menschen in die Mitte (T5-19)
SELECT app_guard_shared_attach('deal');--> statement-breakpoint
SELECT app_guard_shared_attach('deal_offer');
