CREATE TABLE "mandate_proposal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"mandate_id" uuid,
	"strategy_version_id" uuid NOT NULL,
	"points" jsonb NOT NULL,
	"owner_user_id" text NOT NULL,
	"state" text DEFAULT 'offen' NOT NULL,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"decline_reason" text,
	"new_mandate_id" uuid,
	"reminded_at" timestamp with time zone,
	"lead_notified_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "mandate_proposal_once" UNIQUE("relationship_id","strategy_version_id"),
	CONSTRAINT "mandate_proposal_state" CHECK ("mandate_proposal"."state" in ('offen', 'uebernommen', 'teilweise', 'abgelehnt')),
	CONSTRAINT "mandate_proposal_points_list" CHECK (jsonb_typeof("mandate_proposal"."points") = 'array')
);
--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_mandate_id_mandate_id_fk" FOREIGN KEY ("mandate_id") REFERENCES "public"."mandate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_strategy_version_id_strategy_version_id_fk" FOREIGN KEY ("strategy_version_id") REFERENCES "public"."strategy_version"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_decided_by_app_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mandate_proposal" ADD CONSTRAINT "mandate_proposal_new_mandate_id_mandate_id_fk" FOREIGN KEY ("new_mandate_id") REFERENCES "public"."mandate"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mandate_proposal_owner" ON "mandate_proposal" USING btree ("owner_user_id","state");--> statement-breakpoint
-- MV-01 (K6-d): Mandat-Vorschläge nur für den Käufer (wie das Mandat)
SELECT app_apply_layer('mandate_proposal', 'buyer_private');
