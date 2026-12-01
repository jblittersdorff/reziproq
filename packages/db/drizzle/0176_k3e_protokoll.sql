CREATE TABLE "transcript_consent" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"name" text NOT NULL,
	"side" text NOT NULL,
	"source" text NOT NULL,
	"given_at" timestamp with time zone NOT NULL,
	"recorded_by" text NOT NULL,
	"recorded_by_name" text NOT NULL,
	"space" text DEFAULT 'buyer_private' NOT NULL,
	CONSTRAINT "transcript_consent_side" CHECK ("transcript_consent"."side" in ('buyer', 'supplier')),
	CONSTRAINT "transcript_consent_source" CHECK ("transcript_consent"."source" in ('einladung', 'termin')),
	CONSTRAINT "transcript_consent_name" CHECK (length(trim("transcript_consent"."name")) between 1 and 200),
	CONSTRAINT "transcript_consent_space" CHECK ("transcript_consent"."space" = 'buyer_private')
);
--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "held_from" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "held_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD COLUMN "check_status" text;--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD COLUMN "check_reason" text;--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transcript_consent" ADD CONSTRAINT "transcript_consent_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transcript_consent" ADD CONSTRAINT "transcript_consent_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "transcript_consent_person" ON "transcript_consent" USING btree ("meeting_id","side",lower("name"));--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD CONSTRAINT "meeting_goal_check" CHECK ("meeting_goal"."check_status" is null or "meeting_goal"."check_status" in ('reached', 'partly', 'not_reached'));--> statement-breakpoint
-- PR-01 (K3-e.3, E-K3-31): Zustimmung zum Transkript sieht nur der Käufer
SELECT app_apply_layer('transcript_consent', 'buyer_private');
