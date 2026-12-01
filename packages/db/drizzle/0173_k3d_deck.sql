CREATE TABLE "deck" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"meeting_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"built_at" timestamp with time zone NOT NULL,
	"built_by" text NOT NULL,
	"slide_count" integer NOT NULL,
	"upload_pages" integer NOT NULL,
	"gaps" integer NOT NULL,
	"contribution_count" integer NOT NULL,
	"shared_at" timestamp with time zone,
	"shared_by" text,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "deck_version" UNIQUE("meeting_id","version","visibility"),
	CONSTRAINT "deck_status" CHECK ("deck"."status" in ('draft', 'shared')),
	CONSTRAINT "deck_version_positive" CHECK ("deck"."version" >= 1)
);
--> statement-breakpoint
CREATE TABLE "slide" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"deck_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"agenda_item_id" uuid,
	"agenda_position" integer,
	"kind" text NOT NULL,
	"side" text,
	"title" text NOT NULL,
	"claim" text,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sources" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"chart" jsonb,
	"gap" boolean DEFAULT false NOT NULL,
	"gap_person" text,
	"document_id" uuid,
	"upload_pages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"speaker_note" text,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	CONSTRAINT "slide_position" UNIQUE("deck_id","position"),
	CONSTRAINT "slide_kind" CHECK ("slide"."kind" in ('title', 'agenda', 'point', 'chart', 'found', 'answer', 'upload', 'gap')),
	CONSTRAINT "slide_side" CHECK ("slide"."side" is null or "slide"."side" in ('buyer', 'supplier')),
	CONSTRAINT "slide_title" CHECK (length(trim("slide"."title")) between 1 and 200),
	CONSTRAINT "slide_note_private" CHECK ("slide"."visibility" = 'internal' or "slide"."speaker_note" is null)
);
--> statement-breakpoint
ALTER TABLE "deck" ADD CONSTRAINT "deck_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck" ADD CONSTRAINT "deck_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deck" ADD CONSTRAINT "deck_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slide" ADD CONSTRAINT "slide_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slide" ADD CONSTRAINT "slide_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slide" ADD CONSTRAINT "slide_deck_id_deck_id_fk" FOREIGN KEY ("deck_id") REFERENCES "public"."deck"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slide" ADD CONSTRAINT "slide_agenda_item_id_meeting_agenda_item_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."meeting_agenda_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deck_meeting" ON "deck" USING btree ("meeting_id");--> statement-breakpoint
-- DK-01 (K3-d.3): Deck und Folien gehören dem Käufer; die geteilte Fassung kommt mit K3-d.4
SELECT app_apply_layer('deck', 'shared');--> statement-breakpoint
SELECT app_apply_layer('slide', 'shared');--> statement-breakpoint
-- ZA-01 Regel 3: Wechsel in die Mitte nur mit Token eines Menschen
SELECT app_guard_shared_attach('deck');--> statement-breakpoint
SELECT app_guard_shared_attach('slide');
