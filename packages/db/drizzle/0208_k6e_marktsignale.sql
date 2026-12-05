CREATE TABLE "market_exposure" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"cost_share_percent" numeric(6, 2) NOT NULL,
	"base_period" date NOT NULL,
	"threshold_percent" numeric(6, 2) DEFAULT 5 NOT NULL,
	"note" text NOT NULL,
	"source_label" text DEFAULT 'Kostenstruktur' NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "market_exposure_once" UNIQUE("source_id","material_group_id"),
	CONSTRAINT "market_exposure_share" CHECK ("market_exposure"."cost_share_percent" > 0 and "market_exposure"."cost_share_percent" <= 100),
	CONSTRAINT "market_exposure_threshold" CHECK ("market_exposure"."threshold_percent" > 0),
	CONSTRAINT "market_exposure_month" CHECK (extract(day from "market_exposure"."base_period") = 1)
);
--> statement-breakpoint
CREATE TABLE "market_series_point" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"period" date NOT NULL,
	"value" numeric(14, 4) NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "market_series_point_once" UNIQUE("source_id","period"),
	CONSTRAINT "market_series_point_month" CHECK (extract(day from "market_series_point"."period") = 1),
	CONSTRAINT "market_series_point_value" CHECK ("market_series_point"."value" > 0)
);
--> statement-breakpoint
CREATE TABLE "market_signal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_id" uuid,
	"material_group_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"detail" text,
	"change_percent" numeric(8, 2),
	"base_period" date,
	"period" date,
	"detected_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"sentence" text,
	"sources" jsonb NOT NULL,
	"effects" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"proposals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"state" text DEFAULT 'neu' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"applied_version_id" uuid,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "market_signal_once" UNIQUE("source_id","material_group_id","period"),
	CONSTRAINT "market_signal_kind" CHECK ("market_signal"."kind" in ('rohstoff', 'vorlauf', 'kapazitaet')),
	CONSTRAINT "market_signal_state" CHECK ("market_signal"."state" in ('neu', 'uebernommen', 'verworfen')),
	CONSTRAINT "market_signal_sources" CHECK (jsonb_array_length("market_signal"."sources") > 0),
	CONSTRAINT "market_signal_decline" CHECK ("market_signal"."state" <> 'verworfen' or length(trim(coalesce("market_signal"."decline_reason", ''))) > 0)
);
--> statement-breakpoint
CREATE TABLE "market_source" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"material" text NOT NULL,
	"license" text NOT NULL,
	"licensed" boolean DEFAULT false NOT NULL,
	"schedule" text DEFAULT 'täglich 06:00' NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "market_source_name" UNIQUE("org_id","name"),
	CONSTRAINT "market_source_kind" CHECK ("market_source"."kind" in ('index', 'statistik', 'vertrag', 'demo')),
	CONSTRAINT "market_source_license" CHECK ("market_source"."license" in ('frei', 'eigene', 'lizenzpflichtig'))
);
--> statement-breakpoint
CREATE TABLE "market_term" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"relationship_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"base_period" date,
	"threshold_percent" numeric(6, 2),
	"starts_on" date,
	"fixed_until" date,
	"volume_cents" bigint,
	"note" text,
	"source_label" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "market_term_once" UNIQUE("source_id","relationship_id"),
	CONSTRAINT "market_term_kind" CHECK ("market_term"."kind" in ('klausel', 'keine', 'festpreis', 'beobachten')),
	CONSTRAINT "market_term_clause" CHECK ("market_term"."kind" <> 'klausel' or ("market_term"."base_period" is not null and "market_term"."threshold_percent" is not null)),
	CONSTRAINT "market_term_fixed" CHECK ("market_term"."kind" <> 'festpreis' or "market_term"."fixed_until" is not null),
	CONSTRAINT "market_term_volume" CHECK ("market_term"."volume_cents" is null or "market_term"."volume_cents" >= 0)
);
--> statement-breakpoint
ALTER TABLE "market_exposure" ADD CONSTRAINT "market_exposure_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_exposure" ADD CONSTRAINT "market_exposure_source_id_market_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."market_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_exposure" ADD CONSTRAINT "market_exposure_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_series_point" ADD CONSTRAINT "market_series_point_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_series_point" ADD CONSTRAINT "market_series_point_source_id_market_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."market_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_signal" ADD CONSTRAINT "market_signal_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_signal" ADD CONSTRAINT "market_signal_source_id_market_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."market_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_signal" ADD CONSTRAINT "market_signal_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_signal" ADD CONSTRAINT "market_signal_decided_by_app_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_signal" ADD CONSTRAINT "market_signal_applied_version_id_strategy_version_id_fk" FOREIGN KEY ("applied_version_id") REFERENCES "public"."strategy_version"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_source" ADD CONSTRAINT "market_source_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_source" ADD CONSTRAINT "market_source_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_term" ADD CONSTRAINT "market_term_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_term" ADD CONSTRAINT "market_term_source_id_market_source_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."market_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_term" ADD CONSTRAINT "market_term_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "market_signal_group" ON "market_signal" USING btree ("material_group_id","detected_at");--> statement-breakpoint
-- MS-01 (K6-e): Quellen, Reihen, Kostenstruktur, Vertragsangaben und Signale nur in der eigenen
-- Organisation des Käufers; Lieferanten sehen keine Zeile (T6-20, T6-MS3)
SELECT app_apply_layer('market_source', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('market_series_point', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('market_exposure', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('market_term', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('market_signal', 'org_private');
