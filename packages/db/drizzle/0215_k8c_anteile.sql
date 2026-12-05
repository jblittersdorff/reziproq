CREATE TABLE "scenario_run" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"model_id" uuid NOT NULL,
	"version_id" uuid,
	"trigger_hypothesis_id" uuid,
	"inputs" jsonb NOT NULL,
	"rules" jsonb NOT NULL,
	"combinations" integer NOT NULL,
	"valid" integer NOT NULL,
	"options" jsonb NOT NULL,
	"run_at" timestamp with time zone DEFAULT app_now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "share_decision" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"scenario_run_id" uuid NOT NULL,
	"trigger_hypothesis_id" uuid,
	"option_code" text NOT NULL,
	"shares" jsonb NOT NULL,
	"valid_until" date,
	"decided_by" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"cascade" jsonb DEFAULT '[]'::jsonb NOT NULL,
	CONSTRAINT "share_decision_once" UNIQUE("scenario_run_id"),
	CONSTRAINT "share_decision_option" CHECK ("share_decision"."option_code" ~ '^[A-Z]$')
);
--> statement-breakpoint
CREATE TABLE "share_model" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"demand_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"suppliers" jsonb NOT NULL,
	"paths" jsonb NOT NULL,
	"stress" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "share_model_year" UNIQUE("material_group_id","year")
);
--> statement-breakpoint
ALTER TABLE "strategy_item" DROP CONSTRAINT "strategy_item_kind";--> statement-breakpoint
ALTER TABLE "scenario_run" ADD CONSTRAINT "scenario_run_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_run" ADD CONSTRAINT "scenario_run_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_run" ADD CONSTRAINT "scenario_run_model_id_share_model_id_fk" FOREIGN KEY ("model_id") REFERENCES "public"."share_model"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_run" ADD CONSTRAINT "scenario_run_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scenario_run" ADD CONSTRAINT "scenario_run_trigger_hypothesis_id_hypothesis_id_fk" FOREIGN KEY ("trigger_hypothesis_id") REFERENCES "public"."hypothesis"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_decision" ADD CONSTRAINT "share_decision_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_decision" ADD CONSTRAINT "share_decision_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_decision" ADD CONSTRAINT "share_decision_scenario_run_id_scenario_run_id_fk" FOREIGN KEY ("scenario_run_id") REFERENCES "public"."scenario_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_decision" ADD CONSTRAINT "share_decision_trigger_hypothesis_id_hypothesis_id_fk" FOREIGN KEY ("trigger_hypothesis_id") REFERENCES "public"."hypothesis"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_decision" ADD CONSTRAINT "share_decision_decided_by_app_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_model" ADD CONSTRAINT "share_model_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "share_model" ADD CONSTRAINT "share_model_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "scenario_run_group" ON "scenario_run" USING btree ("material_group_id","run_at");--> statement-breakpoint
ALTER TABLE "strategy_item" ADD CONSTRAINT "strategy_item_kind" CHECK ("strategy_item"."kind" in ('team', 'produktgruppe', 'meilenstein', 'ziel', 'begruendung', 'lage', 'swot', 'hebel', 'map', 'initiative', 'vergabe', 'mandat', 'regel'));--> statement-breakpoint
-- SZ-01 (K8-c.1): Modell, Läufe und Entscheidungen der Anteile nur beim Käufer
SELECT app_apply_layer('share_model', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('scenario_run', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('share_decision', 'org_private');
--> statement-breakpoint
-- ZA-01 Regel 3 (K8-b.3): auch die Roadmap-Anfrage geht nur mit dem Token eines Menschen in die Mitte
SELECT app_guard_shared_attach('roadmap_request');
