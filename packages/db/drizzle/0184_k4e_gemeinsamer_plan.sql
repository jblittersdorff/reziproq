-- GP-01 (K4-e.1, E-K4-26): Der Gemeinsame Plan trägt Jahr, Änderungen gegenüber der geltenden Version
-- (je mit Quelle) und wer die Version entworfen hat; die eingefrorene Version friert Jahr, Änderungen
-- und den Termin mit ein. Kein neues plan_version: Erweiterung von jbp und jbp_version (K0-Inventar).
ALTER TABLE "jbp" ADD COLUMN "year" integer;--> statement-breakpoint
ALTER TABLE "jbp" ADD COLUMN "changes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "jbp" ADD COLUMN "drafted_by" text;--> statement-breakpoint
ALTER TABLE "jbp" ADD COLUMN "drafted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "jbp_version" ADD COLUMN "year" integer;--> statement-breakpoint
ALTER TABLE "jbp_version" ADD COLUMN "changes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "jbp_version" ADD COLUMN "meeting_id" uuid;--> statement-breakpoint
ALTER TABLE "jbp_version" ADD CONSTRAINT "jbp_version_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE set null ON UPDATE no action;