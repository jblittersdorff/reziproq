-- K2-f.1 (AK-01, E-K2-37): Thema im Gemeinsamen Plan aus der Lücke einer Feedback-Welle.
ALTER TABLE "jbp_topic" ADD COLUMN "survey_wave_id" uuid;--> statement-breakpoint
ALTER TABLE "jbp_topic" ADD CONSTRAINT "jbp_topic_survey_wave_id_survey_wave_id_fk" FOREIGN KEY ("survey_wave_id") REFERENCES "public"."survey_wave"("id") ON DELETE no action ON UPDATE no action;