-- WB-01 (K4-f.1, E-K4-31 bis E-K4-33): Wertbericht je Organisation und Monat. Bis zum Senden ein
-- Entwurf mit dem Stand der Engine von heute; beim Senden eingefrorene Fassung (body, facts) mit
-- Empfängern. Nur die eigene Organisation. Empfänger in den Einstellungen „Wert“ (E-K4-32).
CREATE TABLE "value_report" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"period" date NOT NULL,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"drafted_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"due_on" date NOT NULL,
	"body" jsonb,
	"facts" jsonb,
	"recipients" text[] DEFAULT '{}'::text[] NOT NULL,
	"recipient_names" text[] DEFAULT '{}'::text[] NOT NULL,
	"sent_at" timestamp with time zone,
	"sent_by" text,
	"sent_by_name" text,
	CONSTRAINT "value_report_je_monat" UNIQUE("org_id","period"),
	CONSTRAINT "value_report_status" CHECK ("value_report"."status" in ('entwurf', 'gesendet')),
	CONSTRAINT "value_report_monat" CHECK (extract(day from "value_report"."period") = 1),
	CONSTRAINT "value_report_fassung" CHECK (("value_report"."status" = 'entwurf' and "value_report"."sent_at" is null and "value_report"."body" is null
        and "value_report"."facts" is null)
        or ("value_report"."status" = 'gesendet' and "value_report"."sent_at" is not null and "value_report"."sent_by" is not null
          and "value_report"."body" is not null and "value_report"."facts" is not null
          and cardinality("value_report"."recipients") > 0))
);
--> statement-breakpoint
ALTER TABLE "org_setting" DROP CONSTRAINT "org_setting_key";--> statement-breakpoint
ALTER TABLE "value_report" ADD CONSTRAINT "value_report_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_setting" ADD CONSTRAINT "org_setting_key" CHECK ("org_setting"."key" in ('action_reminder_days', 'fiscal_year_start_month', 'hint_max_focus_per_sro',
        'category_label_singular', 'category_label_plural', 'goal_ebit_year',
        'ai_public_research', 'ai_source_kinds', 'ai_budget_month_cents', 'ai_budget_run_cents',
        'ai_max_steps', 'ai_custom_agent_roles', 'ai_custom_agent_approval',
        'ai_agent_budget_overrides', 'ai_value_finder_segments', 'ai_value_assumptions', 'hint_rules', 'hint_thresholds', 'brief_lead_days', 'notify_teams_app', 'notify_mail', 'transcripts_enabled',
        'works_agreement_confirmed_at', 'works_agreement_confirmed_by', 'works_agreement_file_key',
        'transcript_retention_days', 'teams_transcript_mode', 'invite_notice_text', 'award_eligibility', 'category_approval', 'ai_workers', 'controlling_contact', 'value_report_recipient'));--> statement-breakpoint
SELECT app_apply_layer('value_report', 'org_private');
