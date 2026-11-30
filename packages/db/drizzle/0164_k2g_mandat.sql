-- K2-g.1 (MD-01, E-K2-51 bis E-K2-54): Mandat je Beziehung mit Versionen, nur für den Käufer.
CREATE TABLE "mandate" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"goals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"limits" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"autonomy_caps" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_plan_id" uuid,
	"source_plan_version" integer,
	"source_rule_set_version" integer,
	"derived_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"confirmed_by" text,
	"confirmed_by_name" text,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "mandate_relationship_version" UNIQUE("relationship_id","version"),
	CONSTRAINT "mandate_version" CHECK ("mandate"."version" > 0),
	CONSTRAINT "mandate_status" CHECK ("mandate"."status" in ('draft', 'confirmed', 'superseded', 'discarded')),
	CONSTRAINT "mandate_confirmed" CHECK (("mandate"."status" in ('confirmed', 'superseded')) = ("mandate"."confirmed_at" is not null)),
	CONSTRAINT "mandate_goals_list" CHECK (jsonb_typeof("mandate"."goals") = 'array'),
	CONSTRAINT "mandate_limits_list" CHECK (jsonb_typeof("mandate"."limits") = 'array'),
	CONSTRAINT "mandate_caps_object" CHECK (jsonb_typeof("mandate"."autonomy_caps") = 'object'),
	CONSTRAINT "mandate_sources_list" CHECK (jsonb_typeof("mandate"."sources") = 'array')
);
--> statement-breakpoint
ALTER TABLE "mandate" ADD CONSTRAINT "mandate_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "mandate_one_draft" ON "mandate" USING btree ("relationship_id") WHERE "mandate"."status" = 'draft';--> statement-breakpoint
CREATE UNIQUE INDEX "mandate_one_confirmed" ON "mandate" USING btree ("relationship_id") WHERE "mandate"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX "mandate_relationship" ON "mandate" USING btree ("relationship_id");--> statement-breakpoint
SELECT app_apply_layer('mandate', 'buyer_private');
