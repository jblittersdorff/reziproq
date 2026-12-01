CREATE TABLE "capture_item" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"meeting_id" uuid NOT NULL,
	"agenda_item_id" uuid,
	"kind" text NOT NULL,
	"text" text NOT NULL,
	"people" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"side" text,
	"due_on" date,
	"due_from" boolean DEFAULT false NOT NULL,
	"origin" text DEFAULT 'human' NOT NULL,
	"quote" text,
	"quote_at" time,
	"quote_by" text,
	"source_text" text,
	"internal" boolean DEFAULT false NOT NULL,
	"accepted" boolean,
	"decided_by" text,
	"decided_at" timestamp with time zone,
	"target_commitment_id" uuid,
	"change" jsonb,
	"related_point_id" uuid,
	"commitment_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"note" text,
	"captured_at" timestamp with time zone NOT NULL,
	"captured_by" text NOT NULL,
	"captured_by_name" text NOT NULL,
	"space" text DEFAULT 'buyer_private' NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "capture_item_kind" CHECK ("capture_item"."kind" in ('zusage', 'entscheidung', 'frage', 'aenderung')),
	CONSTRAINT "capture_item_origin" CHECK ("capture_item"."origin" in ('human', 'transcript', 'notes')),
	CONSTRAINT "capture_item_side" CHECK ("capture_item"."side" is null or "capture_item"."side" in ('buyer', 'supplier', 'both')),
	CONSTRAINT "capture_item_text" CHECK (length(trim("capture_item"."text")) between 1 and 500),
	CONSTRAINT "capture_item_people" CHECK (jsonb_typeof("capture_item"."people") = 'array'),
	CONSTRAINT "capture_item_note" CHECK ("capture_item"."note" is null or length("capture_item"."note") <= 2000),
	CONSTRAINT "capture_item_quote" CHECK ("capture_item"."origin" <> 'transcript' or ("capture_item"."quote" is not null and "capture_item"."quote_at" is not null)),
	CONSTRAINT "capture_item_source" CHECK ("capture_item"."origin" <> 'notes' or "capture_item"."source_text" is not null),
	CONSTRAINT "capture_item_human" CHECK ("capture_item"."origin" <> 'human' or "capture_item"."accepted" is true),
	CONSTRAINT "capture_item_space" CHECK ("capture_item"."space" = 'buyer_private')
);
--> statement-breakpoint
ALTER TABLE "capture_item" ADD CONSTRAINT "capture_item_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_item" ADD CONSTRAINT "capture_item_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_item" ADD CONSTRAINT "capture_item_agenda_item_id_meeting_agenda_item_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."meeting_agenda_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_item" ADD CONSTRAINT "capture_item_target_commitment_id_commitment_id_fk" FOREIGN KEY ("target_commitment_id") REFERENCES "public"."commitment"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "capture_item" ADD CONSTRAINT "capture_item_related_point_id_capture_item_id_fk" FOREIGN KEY ("related_point_id") REFERENCES "public"."capture_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "capture_item_meeting" ON "capture_item" USING btree ("meeting_id","captured_at");--> statement-breakpoint
-- PR-01 (K3-e.1): Festgehaltenes und Ergänzungen sieht nur der Käufer
SELECT app_apply_layer('capture_item', 'buyer_private');
