-- K2-e.1 (BZ-01, E-K2-19): Bewertung vorausfüllen. Eine Bewertung trägt Herkunft (reziproq, wenn ein
-- Entwurf übernommen wurde), Begründung je Kriterium, Quellen und den Grund einer Anpassung. Neue
-- Entwurfsarten: vorausgefüllte Bewertung (rating_prefill) und Segmentvorschlag (segment_proposal).
ALTER TABLE "ai_draft" DROP CONSTRAINT "ai_draft_kind";--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "origin" text DEFAULT 'human' NOT NULL;--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "origin_run_id" uuid;--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "origin_user_id" text;--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "rationale" text;--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "sources" jsonb;--> statement-breakpoint
ALTER TABLE "rating" ADD COLUMN "deviation_reason" text;--> statement-breakpoint
ALTER TABLE "ai_draft" ADD CONSTRAINT "ai_draft_kind" CHECK ("ai_draft"."kind" in ('deviation_explanation', 'feedback_themes', 'plan_summary', 'pre_read', 'market_analysis', 'data_request', 'qbr_topics', 'qbr_risks', 'qbr_open_points', 'hint_explanation', 'brief_situation', 'brief_goals', 'brief_agenda', 'brief_internal_questions', 'brief_supplier_questions', 'brief_expected_questions', 'brief_risks', 'brief_open_points', 'capture_commitment', 'capture_action', 'capture_decision', 'capture_question', 'capture_commitment_change', 'capture_goal_check', 'mail_summary', 'agent_result', 'share_request', 'binding_request', 'commitment_from_mail', 'rating_prefill', 'segment_proposal'));--> statement-breakpoint
ALTER TABLE "rating" ADD CONSTRAINT "rating_origin" CHECK ("rating"."origin" in ('human', 'reziproq', 'engine', 'import'));--> statement-breakpoint
ALTER TABLE "rating" ADD CONSTRAINT "rating_rationale" CHECK ("rating"."rationale" is null or length("rating"."rationale") <= 1000);--> statement-breakpoint
ALTER TABLE "rating" ADD CONSTRAINT "rating_deviation_reason" CHECK ("rating"."deviation_reason" is null or length("rating"."deviation_reason") <= 1000);