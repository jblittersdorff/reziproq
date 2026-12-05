CREATE TABLE "cost_family" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text NOT NULL,
	"parts" integer NOT NULL,
	"parts_total" integer NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"model" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "cost_family_key" UNIQUE("material_group_id","key"),
	CONSTRAINT "cost_family_parts" CHECK ("cost_family"."parts" >= 0 and "cost_family"."parts_total" >= "cost_family"."parts")
);
--> statement-breakpoint
CREATE TABLE "cost_price" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"relationship_id" uuid NOT NULL,
	"measured_on" date NOT NULL,
	"unit_cents" integer NOT NULL,
	"volume_cents" bigint NOT NULL,
	"scrap_percent" numeric,
	"breakdown" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "cost_price_once" UNIQUE("family_id","relationship_id","measured_on"),
	CONSTRAINT "cost_price_amounts" CHECK ("cost_price"."unit_cents" > 0 and "cost_price"."volume_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "should_cost_line" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"relationship_id" uuid NOT NULL,
	"should_cents" integer NOT NULL,
	"actual_cents" integer NOT NULL,
	"gap_percent" numeric NOT NULL,
	"volume_cents" bigint NOT NULL,
	"drivers" jsonb NOT NULL,
	"certainty" text NOT NULL,
	CONSTRAINT "should_cost_line_once" UNIQUE("model_id","relationship_id"),
	CONSTRAINT "should_cost_line_certainty" CHECK ("should_cost_line"."certainty" in ('hoch', 'mittel', 'niedrig'))
);
--> statement-breakpoint
CREATE TABLE "should_cost_model" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"family_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"built_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"should_cents" integer NOT NULL,
	"blocks" jsonb NOT NULL,
	"lines" jsonb NOT NULL,
	"sources" jsonb NOT NULL,
	"certainty" text NOT NULL,
	"weighted_gap_percent" numeric,
	"skipped" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "should_cost_model_version" UNIQUE("family_id","version"),
	CONSTRAINT "should_cost_model_certainty" CHECK ("should_cost_model"."certainty" in ('hoch', 'mittel', 'niedrig'))
);
--> statement-breakpoint
ALTER TABLE "cost_family" ADD CONSTRAINT "cost_family_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_family" ADD CONSTRAINT "cost_family_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price" ADD CONSTRAINT "cost_price_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price" ADD CONSTRAINT "cost_price_family_id_cost_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."cost_family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_price" ADD CONSTRAINT "cost_price_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "should_cost_line" ADD CONSTRAINT "should_cost_line_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "should_cost_line" ADD CONSTRAINT "should_cost_line_model_id_should_cost_model_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."should_cost_model"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "should_cost_line" ADD CONSTRAINT "should_cost_line_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "should_cost_model" ADD CONSTRAINT "should_cost_model_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "should_cost_model" ADD CONSTRAINT "should_cost_model_family_id_cost_family_id_fk" FOREIGN KEY ("family_id") REFERENCES "public"."cost_family"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "should_cost_model_latest" ON "should_cost_model" USING btree ("family_id","built_at");--> statement-breakpoint
-- WZ-01 (K8-b.1): Kostenmodell, Ist je Lieferant und Läufe der Wert-Engine nur beim Käufer (T8-06)
SELECT app_apply_layer('cost_family', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('cost_price', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('should_cost_model', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('should_cost_line', 'org_private');
