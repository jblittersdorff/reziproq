CREATE TABLE "meeting_agenda_goal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"agenda_item_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"space" text DEFAULT 'buyer_private' NOT NULL,
	CONSTRAINT "meeting_agenda_goal_once" UNIQUE("agenda_item_id"),
	CONSTRAINT "meeting_agenda_goal_space" CHECK ("meeting_agenda_goal"."space" = 'buyer_private')
);
--> statement-breakpoint
CREATE TABLE "meeting_goal" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"achieved_when" text,
	"value_ref" uuid,
	"origin" text DEFAULT 'human' NOT NULL,
	"space" text DEFAULT 'buyer_private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "meeting_goal_position" UNIQUE("meeting_id","position"),
	CONSTRAINT "meeting_goal_title" CHECK (length(trim("meeting_goal"."title")) between 1 and 300),
	CONSTRAINT "meeting_goal_origin" CHECK ("meeting_goal"."origin" in ('reziproq', 'human')),
	CONSTRAINT "meeting_goal_space" CHECK ("meeting_goal"."space" = 'buyer_private')
);
--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "agenda_shared_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting" ADD COLUMN "contributions_due" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD COLUMN "starts_at" time;--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD COLUMN "minutes" integer;--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD COLUMN "leads" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD COLUMN "topic_ref" uuid;--> statement-breakpoint
ALTER TABLE "meeting_agenda_goal" ADD CONSTRAINT "meeting_agenda_goal_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_agenda_goal" ADD CONSTRAINT "meeting_agenda_goal_agenda_item_id_meeting_agenda_item_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."meeting_agenda_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_agenda_goal" ADD CONSTRAINT "meeting_agenda_goal_goal_id_meeting_goal_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."meeting_goal"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD CONSTRAINT "meeting_goal_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_goal" ADD CONSTRAINT "meeting_goal_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "meeting_goal_meeting" ON "meeting_goal" USING btree ("meeting_id");--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD CONSTRAINT "meeting_agenda_item_minutes" CHECK ("meeting_agenda_item"."minutes" is null or "meeting_agenda_item"."minutes" between 1 and 600);--> statement-breakpoint
ALTER TABLE "meeting_agenda_item" ADD CONSTRAINT "meeting_agenda_item_leads" CHECK (jsonb_typeof("meeting_agenda_item"."leads") = 'array');--> statement-breakpoint
-- TE-01 (K3-a, E-K3-8): Ziele und die Verknüpfung Agendapunkt → Ziel sieht nur der Käufer
SELECT app_apply_layer('meeting_goal', 'buyer_private');--> statement-breakpoint
SELECT app_apply_layer('meeting_agenda_goal', 'buyer_private');
