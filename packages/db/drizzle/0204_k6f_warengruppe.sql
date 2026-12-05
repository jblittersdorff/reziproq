CREATE TABLE "material_group_target" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"ebit_target_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "material_group_target_once" UNIQUE("material_group_id","year"),
	CONSTRAINT "material_group_target_amount" CHECK ("material_group_target"."ebit_target_cents" > 0),
	CONSTRAINT "material_group_target_year" CHECK ("material_group_target"."year" between 2000 and 2100)
);
--> statement-breakpoint
ALTER TABLE "strategy_version" ADD COLUMN "review_on" date;--> statement-breakpoint
ALTER TABLE "material_group_target" ADD CONSTRAINT "material_group_target_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "material_group_target" ADD CONSTRAINT "material_group_target_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
-- E-K0-18 (K6-f): Ziel je Warengruppe nur in der Organisation des Käufers
SELECT app_apply_layer('material_group_target', 'org_private');
