CREATE TABLE "strategy_item" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"part_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"code" text,
	"position" integer DEFAULT 0 NOT NULL,
	"body" jsonb NOT NULL,
	"origin" text NOT NULL,
	"sources" jsonb NOT NULL,
	"state" text NOT NULL,
	"changed_since_previous" boolean DEFAULT false NOT NULL,
	"change_note" text,
	"initiative_id" uuid,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "strategy_item_kind" CHECK ("strategy_item"."kind" in ('team', 'produktgruppe', 'meilenstein', 'ziel', 'begruendung', 'lage', 'swot', 'hebel', 'map', 'initiative', 'vergabe', 'mandat')),
	CONSTRAINT "strategy_item_origin" CHECK ("strategy_item"."origin" in ('human', 'reziproq', 'signal')),
	CONSTRAINT "strategy_item_state" CHECK ("strategy_item"."state" in ('vorschlag', 'gewaehlt', 'bestaetigt', 'verworfen')),
	CONSTRAINT "strategy_item_sources" CHECK (jsonb_typeof("strategy_item"."sources") = 'array' and jsonb_array_length("strategy_item"."sources") > 0)
);
--> statement-breakpoint
CREATE TABLE "strategy_part" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"part" integer NOT NULL,
	"state" text DEFAULT 'entwurf' NOT NULL,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "strategy_part_once" UNIQUE("version_id","part"),
	CONSTRAINT "strategy_part_number" CHECK ("strategy_part"."part" between 1 and 4),
	CONSTRAINT "strategy_part_state" CHECK ("strategy_part"."state" in ('entwurf', 'jetzt', 'bestaetigt')),
	CONSTRAINT "strategy_part_confirmed" CHECK (("strategy_part"."state" = 'bestaetigt') = ("strategy_part"."confirmed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "strategy_signoff" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"role" text NOT NULL,
	"signed_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "strategy_signoff_once" UNIQUE("version_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "strategy_version" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"previous_id" uuid,
	"release_planned_on" date,
	"released_by" text,
	"released_at" timestamp with time zone,
	"release_note" text,
	"board" text,
	"conditions" jsonb,
	"resubmit_on" date,
	"continued_at" timestamp with time zone,
	"continued_note" text,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "strategy_version_once" UNIQUE("material_group_id","year","version"),
	CONSTRAINT "strategy_version_status" CHECK ("strategy_version"."status" in ('entwurf', 'vorgelegt', 'freigegeben', 'wiedervorlage', 'abgeloest')),
	CONSTRAINT "strategy_version_year" CHECK ("strategy_version"."year" between 2000 and 2100),
	CONSTRAINT "strategy_version_number" CHECK ("strategy_version"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "team_question" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"item_id" uuid,
	"topic" text,
	"to_user_id" text NOT NULL,
	"question" text NOT NULL,
	"answer" text,
	"unknown" boolean DEFAULT false NOT NULL,
	"asked_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"answered_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "strategy_item" ADD CONSTRAINT "strategy_item_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_item" ADD CONSTRAINT "strategy_item_part_id_strategy_part_id_fk" FOREIGN KEY ("part_id") REFERENCES "public"."strategy_part"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_item" ADD CONSTRAINT "strategy_item_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_item" ADD CONSTRAINT "strategy_item_decided_by_app_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_part" ADD CONSTRAINT "strategy_part_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_part" ADD CONSTRAINT "strategy_part_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_part" ADD CONSTRAINT "strategy_part_confirmed_by_app_user_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_signoff" ADD CONSTRAINT "strategy_signoff_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_signoff" ADD CONSTRAINT "strategy_signoff_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_signoff" ADD CONSTRAINT "strategy_signoff_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_version" ADD CONSTRAINT "strategy_version_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_version" ADD CONSTRAINT "strategy_version_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_version" ADD CONSTRAINT "strategy_version_released_by_app_user_id_fk" FOREIGN KEY ("released_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "strategy_version" ADD CONSTRAINT "strategy_version_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_question" ADD CONSTRAINT "team_question_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_question" ADD CONSTRAINT "team_question_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_question" ADD CONSTRAINT "team_question_item_id_strategy_item_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."strategy_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_question" ADD CONSTRAINT "team_question_to_user_id_app_user_id_fk" FOREIGN KEY ("to_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "strategy_item_part" ON "strategy_item" USING btree ("part_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_version_valid" ON "strategy_version" USING btree ("material_group_id","year") WHERE status = 'freigegeben';--> statement-breakpoint
CREATE UNIQUE INDEX "strategy_version_open" ON "strategy_version" USING btree ("material_group_id","year") WHERE status in ('entwurf', 'vorgelegt', 'wiedervorlage');--> statement-breakpoint
CREATE INDEX "strategy_version_org" ON "strategy_version" USING btree ("org_id","material_group_id");--> statement-breakpoint
CREATE INDEX "team_question_version" ON "team_question" USING btree ("version_id");--> statement-breakpoint
-- ST-01 (K6-a): Strategie nur in der Organisation des Käufers; Lieferanten sehen keine Zeile (T6-ST2)
SELECT app_apply_layer('strategy_version', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('strategy_part', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('strategy_item', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('strategy_signoff', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('team_question', 'org_private');
