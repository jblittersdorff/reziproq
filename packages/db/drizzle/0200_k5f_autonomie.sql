CREATE TABLE "autonomy_offer" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"agent_key" text NOT NULL,
	"from_level" text NOT NULL,
	"to_level" text NOT NULL,
	"total_n" integer NOT NULL,
	"accepted_n" integer NOT NULL,
	"breakdown" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"goldset_passed" integer NOT NULL,
	"goldset_total" integer NOT NULL,
	"goldset_at" timestamp with time zone NOT NULL,
	"since" date NOT NULL,
	"offered_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"decision" text DEFAULT 'offen' NOT NULL,
	"decided_at" timestamp with time zone,
	"defer_until" timestamp with time zone,
	"reset_at" timestamp with time zone,
	"reset_reason" text,
	"reset_run_id" uuid,
	CONSTRAINT "autonomy_offer_levels" CHECK ("autonomy_offer"."from_level" in ('suggest', 'prepare', 'do') and "autonomy_offer"."to_level" in ('suggest', 'prepare', 'do')),
	CONSTRAINT "autonomy_offer_decision" CHECK ("autonomy_offer"."decision" in ('offen', 'angenommen', 'nicht_jetzt')),
	CONSTRAINT "autonomy_offer_counts" CHECK ("autonomy_offer"."accepted_n" between 0 and "autonomy_offer"."total_n" and "autonomy_offer"."goldset_passed" between 0 and "autonomy_offer"."goldset_total")
);
--> statement-breakpoint
ALTER TABLE "ai_draft" DROP CONSTRAINT "ai_draft_kind";--> statement-breakpoint
ALTER TABLE "autonomy_offer" ADD CONSTRAINT "autonomy_offer_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "autonomy_offer" ADD CONSTRAINT "autonomy_offer_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "autonomy_offer_person" ON "autonomy_offer" USING btree ("org_id","user_id","agent_key","offered_at");--> statement-breakpoint
ALTER TABLE "ai_draft" ADD CONSTRAINT "ai_draft_kind" CHECK ("ai_draft"."kind" in ('deviation_explanation', 'feedback_themes', 'plan_summary', 'pre_read', 'market_analysis', 'data_request', 'qbr_topics', 'qbr_risks', 'qbr_open_points', 'hint_explanation', 'brief_situation', 'brief_goals', 'brief_agenda', 'brief_internal_questions', 'brief_supplier_questions', 'brief_expected_questions', 'brief_risks', 'brief_open_points', 'capture_commitment', 'capture_action', 'capture_decision', 'capture_question', 'capture_commitment_change', 'capture_goal_check', 'mail_summary', 'agent_result', 'share_request', 'binding_request', 'commitment_from_mail', 'rating_prefill', 'segment_proposal', 'round_proposal', 'feedback_wave', 'rules_share', 'invitation', 'self_assessment', 'routine_receipt', 'routine_meeting'));--> statement-breakpoint
-- AU-01 (K5-f.1, E-K5-25): Angebote sieht und ändert nur die Person selbst (wie worker_setting)
SELECT app_apply_layer('autonomy_offer', 'org_private');--> statement-breakpoint
CREATE POLICY autonomy_offer_own ON autonomy_offer AS RESTRICTIVE FOR ALL TO reziproq_app
  USING (user_id = app_current_user_id()) WITH CHECK (user_id = app_current_user_id());
