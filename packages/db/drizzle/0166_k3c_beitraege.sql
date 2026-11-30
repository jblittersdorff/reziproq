CREATE TABLE "contribution" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"meeting_id" uuid NOT NULL,
	"agenda_item_id" uuid NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"status" text NOT NULL,
	"title" text NOT NULL,
	"question" text,
	"form_schema" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"answer" jsonb,
	"person_name" text,
	"person_user_id" text,
	"person_contact_id" uuid,
	"person_email" text,
	"found_ref" jsonb,
	"found_at" date,
	"due_at" timestamp with time zone,
	"requested_at" timestamp with time zone,
	"answered_at" timestamp with time zone,
	"task_id" uuid,
	"origin" text DEFAULT 'human' NOT NULL,
	"origin_run_id" uuid,
	"origin_user_id" text,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "contribution_side" CHECK ("contribution"."side" in ('buyer', 'supplier')),
	CONSTRAINT "contribution_kind" CHECK ("contribution"."kind" in ('auto', 'form', 'file')),
	CONSTRAINT "contribution_status" CHECK ("contribution"."status" in ('automatisch', 'liegt_vor', 'offen', 'angefragt', 'fehlt')),
	CONSTRAINT "contribution_title" CHECK (length(trim("contribution"."title")) between 1 and 200),
	CONSTRAINT "contribution_found" CHECK ("contribution"."status" <> 'liegt_vor' or "contribution"."found_ref" is not null or "contribution"."answer" is not null),
	CONSTRAINT "contribution_form" CHECK (jsonb_typeof("contribution"."form_schema") = 'array'),
	CONSTRAINT "contribution_origin" CHECK ("contribution"."origin" in ('human', 'reziproq', 'engine', 'import'))
);
--> statement-breakpoint
ALTER TABLE "contribution" ADD CONSTRAINT "contribution_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution" ADD CONSTRAINT "contribution_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution" ADD CONSTRAINT "contribution_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution" ADD CONSTRAINT "contribution_agenda_item_id_meeting_agenda_item_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."meeting_agenda_item"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contribution_meeting" ON "contribution" USING btree ("meeting_id");--> statement-breakpoint
-- BE-01 (K3-c.1): Beiträge gehören dem Käufer; der Lieferant sieht sie erst geteilt
SELECT app_apply_layer('contribution', 'shared');
--> statement-breakpoint
-- ZA-01 Regel 3: Wechsel in die Mitte nur mit Token eines Menschen
SELECT app_guard_shared_attach('contribution');
