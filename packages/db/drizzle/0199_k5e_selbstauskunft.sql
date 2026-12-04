-- LA-01 KN-50 (K5-e.5, E-K5-24): Selbstauskunft, die ein Kunde vom Lieferanten erbittet (geteilt im
-- Besitz des Kunden), und die Antworten des Lieferanten (geteilt in seinem Besitz, erst nach Senden
-- durch einen Menschen). Neue Entwurfsart self_assessment für die vorausgefüllten Antworten.
CREATE TABLE "self_assessment" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"title" text NOT NULL,
	"questions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requested_by_name" text NOT NULL,
	"requested_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"due_on" date,
	CONSTRAINT "self_assessment_titel" CHECK (length(trim("self_assessment"."title")) between 1 and 160),
	CONSTRAINT "self_assessment_fragen" CHECK (jsonb_typeof("self_assessment"."questions") = 'array')
);
--> statement-breakpoint
CREATE TABLE "self_assessment_response" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"self_assessment_id" uuid NOT NULL,
	"answers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sent_by" text NOT NULL,
	"sent_by_name" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "self_assessment_response_antworten" CHECK (jsonb_typeof("self_assessment_response"."answers") = 'array')
);
--> statement-breakpoint
ALTER TABLE "ai_draft" DROP CONSTRAINT "ai_draft_kind";--> statement-breakpoint
ALTER TABLE "self_assessment" ADD CONSTRAINT "self_assessment_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_assessment" ADD CONSTRAINT "self_assessment_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_assessment_response" ADD CONSTRAINT "self_assessment_response_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_assessment_response" ADD CONSTRAINT "self_assessment_response_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "self_assessment_response" ADD CONSTRAINT "self_assessment_response_self_assessment_id_self_assessment_id_fk" FOREIGN KEY ("self_assessment_id") REFERENCES "public"."self_assessment"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "self_assessment_relationship" ON "self_assessment" USING btree ("relationship_id","requested_at");--> statement-breakpoint
CREATE INDEX "self_assessment_response_assessment" ON "self_assessment_response" USING btree ("self_assessment_id","sent_at");--> statement-breakpoint
ALTER TABLE "ai_draft" ADD CONSTRAINT "ai_draft_kind" CHECK ("ai_draft"."kind" in ('deviation_explanation', 'feedback_themes', 'plan_summary', 'pre_read', 'market_analysis', 'data_request', 'qbr_topics', 'qbr_risks', 'qbr_open_points', 'hint_explanation', 'brief_situation', 'brief_goals', 'brief_agenda', 'brief_internal_questions', 'brief_supplier_questions', 'brief_expected_questions', 'brief_risks', 'brief_open_points', 'capture_commitment', 'capture_action', 'capture_decision', 'capture_question', 'capture_commitment_change', 'capture_goal_check', 'mail_summary', 'agent_result', 'share_request', 'binding_request', 'commitment_from_mail', 'rating_prefill', 'segment_proposal', 'round_proposal', 'feedback_wave', 'rules_share', 'invitation', 'self_assessment'));--> statement-breakpoint
SELECT app_apply_layer('self_assessment', 'shared');--> statement-breakpoint
SELECT app_apply_layer('self_assessment_response', 'shared');--> statement-breakpoint
-- ZA-01 Regel 3: kein Agent stellt Fragen oder Antworten ohne Token eines Menschen in die Mitte
SELECT app_guard_shared_attach('self_assessment');--> statement-breakpoint
SELECT app_guard_shared_attach('self_assessment_response');
