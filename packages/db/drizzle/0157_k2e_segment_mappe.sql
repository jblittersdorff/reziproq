-- K2-e.3 (BZ-01, E-K2-22): Strittig sind Bewertungen ab einer Spanne von 2 Stufen auf der Skala 1 bis 5.
-- Die Segment-Mappe hält die festgelegten Werte strittiger Kriterien an der Entscheidung fest.
ALTER TABLE "segment_model" DROP CONSTRAINT "segment_model_deviation";--> statement-breakpoint
-- E-K2-22: Der Wert heißt jetzt Spanne in Stufen (1 bis 4); der bisherige Punktwert entfällt
UPDATE "segment_model" SET "deviation_threshold" = 2;--> statement-breakpoint
ALTER TABLE "segment_model" ALTER COLUMN "deviation_threshold" SET DEFAULT 2;--> statement-breakpoint
ALTER TABLE "segment_decision" ADD COLUMN "consolidated" jsonb;--> statement-breakpoint
ALTER TABLE "segment_model" ADD CONSTRAINT "segment_model_deviation" CHECK ("segment_model"."deviation_threshold" between 1 and 4);