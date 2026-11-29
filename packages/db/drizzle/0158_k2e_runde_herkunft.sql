-- K2-e.4 (BZ-01, T2-I15): „Wie die Runde entstand“. Eine Runde merkt sich, ob Reziproq sie vorgeschlagen hat,
-- und die bestätigte Auswahl mit Grund je Lieferant. Bestätigt hat, wer die Runde angelegt hat.
ALTER TABLE "segmentation_round" ADD COLUMN "origin" text DEFAULT 'human' NOT NULL;--> statement-breakpoint
ALTER TABLE "segmentation_round" ADD COLUMN "selection" jsonb;--> statement-breakpoint
ALTER TABLE "segmentation_round" ADD CONSTRAINT "segmentation_round_origin" CHECK ("segmentation_round"."origin" in ('human', 'reziproq'));