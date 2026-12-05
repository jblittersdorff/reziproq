CREATE TABLE "assumption" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"hypothesis_id" uuid NOT NULL,
	"code" text NOT NULL,
	"text" text NOT NULL,
	"rule" jsonb NOT NULL,
	"due_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "assumption_code" UNIQUE("hypothesis_id","code"),
	CONSTRAINT "assumption_rule" CHECK (jsonb_typeof("assumption"."rule") = 'object')
);
--> statement-breakpoint
CREATE TABLE "assumption_check" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"assumption_id" uuid NOT NULL,
	"run_id" uuid,
	"checked_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"state" text NOT NULL,
	"evidence" jsonb NOT NULL,
	CONSTRAINT "assumption_check_state" CHECK ("assumption_check"."state" in ('im_plan', 'offen', 'verletzt'))
);
--> statement-breakpoint
CREATE TABLE "certainty_change" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"hypothesis_id" uuid NOT NULL,
	"from_level" text,
	"to_level" text NOT NULL,
	"reason" text NOT NULL,
	"status" text DEFAULT 'wirksam' NOT NULL,
	"by_run_id" uuid,
	"confirmed_by" text,
	"changed_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "certainty_change_levels" CHECK ("certainty_change"."to_level" in ('hoch', 'mittel', 'niedrig') and ("certainty_change"."from_level" is null or "certainty_change"."from_level" in ('hoch', 'mittel', 'niedrig'))),
	CONSTRAINT "certainty_change_status" CHECK ("certainty_change"."status" in ('wirksam', 'vorgeschlagen', 'verworfen'))
);
--> statement-breakpoint
CREATE TABLE "goal_watch" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"checked_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"actual" numeric,
	"planned" numeric,
	"state" text NOT NULL,
	"reason" text NOT NULL,
	CONSTRAINT "goal_watch_state" CHECK ("goal_watch"."state" in ('im_plan', 'gefaehrdet', 'offen'))
);
--> statement-breakpoint
CREATE TABLE "hypothesis" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"item_id" uuid,
	"code" text NOT NULL,
	"claim" text NOT NULL,
	"effects" jsonb NOT NULL,
	"certainty" text NOT NULL,
	"state" text DEFAULT 'im_plan' NOT NULL,
	"maturity" integer DEFAULT 2 NOT NULL,
	"owner_user_id" text,
	"breaks_if" text,
	"links" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "hypothesis_code" UNIQUE("version_id","code"),
	CONSTRAINT "hypothesis_certainty" CHECK ("hypothesis"."certainty" in ('hoch', 'mittel', 'niedrig')),
	CONSTRAINT "hypothesis_state" CHECK ("hypothesis"."state" in ('im_plan', 'gefaehrdet', 'bestaetigt', 'offen', 'verworfen')),
	CONSTRAINT "hypothesis_maturity" CHECK ("hypothesis"."maturity" between 1 and 5),
	CONSTRAINT "hypothesis_effects" CHECK (jsonb_typeof("hypothesis"."effects") = 'array')
);
--> statement-breakpoint
CREATE TABLE "kpi_reading" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid,
	"relationship_id" uuid,
	"key" text NOT NULL,
	"measured_on" date NOT NULL,
	"value" numeric NOT NULL,
	"count" integer,
	"source" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption" ADD CONSTRAINT "assumption_hypothesis_id_hypothesis_id_fk" FOREIGN KEY ("hypothesis_id") REFERENCES "public"."hypothesis"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption_check" ADD CONSTRAINT "assumption_check_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assumption_check" ADD CONSTRAINT "assumption_check_assumption_id_assumption_id_fk" FOREIGN KEY ("assumption_id") REFERENCES "public"."assumption"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certainty_change" ADD CONSTRAINT "certainty_change_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certainty_change" ADD CONSTRAINT "certainty_change_hypothesis_id_hypothesis_id_fk" FOREIGN KEY ("hypothesis_id") REFERENCES "public"."hypothesis"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certainty_change" ADD CONSTRAINT "certainty_change_confirmed_by_app_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_watch" ADD CONSTRAINT "goal_watch_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_watch" ADD CONSTRAINT "goal_watch_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_watch" ADD CONSTRAINT "goal_watch_item_id_strategy_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hypothesis" ADD CONSTRAINT "hypothesis_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hypothesis" ADD CONSTRAINT "hypothesis_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hypothesis" ADD CONSTRAINT "hypothesis_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hypothesis" ADD CONSTRAINT "hypothesis_item_id_strategy_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hypothesis" ADD CONSTRAINT "hypothesis_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_reading" ADD CONSTRAINT "kpi_reading_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_reading" ADD CONSTRAINT "kpi_reading_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kpi_reading" ADD CONSTRAINT "kpi_reading_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assumption_check_latest" ON "assumption_check" USING btree ("assumption_id","checked_at");--> statement-breakpoint
CREATE INDEX "certainty_change_hypothesis" ON "certainty_change" USING btree ("hypothesis_id","changed_at");--> statement-breakpoint
CREATE INDEX "goal_watch_latest" ON "goal_watch" USING btree ("item_id","checked_at");--> statement-breakpoint
CREATE INDEX "hypothesis_group" ON "hypothesis" USING btree ("org_id","material_group_id");--> statement-breakpoint
CREATE INDEX "kpi_reading_key" ON "kpi_reading" USING btree ("org_id","key","measured_on");--> statement-breakpoint
-- WT-01 (K8-a): Hypothesen, Annahmen, Prüfungen, Sicherheit, Zielwächter und Kennzahlen nur in der
-- Organisation des Käufers (T8-14)
SELECT app_apply_layer('hypothesis', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('assumption', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('assumption_check', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('certainty_change', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('goal_watch', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('kpi_reading', 'org_private');
