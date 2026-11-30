CREATE TABLE "document" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"meeting_id" uuid NOT NULL,
	"agenda_item_id" uuid,
	"contribution_id" uuid,
	"assigned_by" text,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"file_name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"file_key" text,
	"file_hash" text NOT NULL,
	"pages" integer NOT NULL,
	"status" text NOT NULL,
	"uploaded_by" text NOT NULL,
	"uploaded_by_name" text NOT NULL,
	"uploaded_by_side" text NOT NULL,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "document_kind" CHECK ("document"."kind" in ('pdf', 'pptx')),
	CONSTRAINT "document_status" CHECK ("document"."status" in ('ready', 'unreadable')),
	CONSTRAINT "document_assigned_by" CHECK ("document"."assigned_by" in ('reziproq', 'human')),
	CONSTRAINT "document_uploaded_by_side" CHECK ("document"."uploaded_by_side" in ('buyer', 'supplier')),
	CONSTRAINT "document_title" CHECK (length(trim("document"."title")) between 1 and 200),
	CONSTRAINT "document_pages" CHECK ("document"."pages" between 0 and 500),
	CONSTRAINT "document_size" CHECK ("document"."size" > 0),
	CONSTRAINT "document_file_hash" CHECK ("document"."file_hash" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
CREATE TABLE "document_page" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"document_id" uuid NOT NULL,
	"page" integer NOT NULL,
	"title" text,
	"text" text NOT NULL,
	"hidden" boolean DEFAULT false NOT NULL,
	"fonts_replaced" text[] DEFAULT '{}'::text[] NOT NULL,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	CONSTRAINT "document_page_unique" UNIQUE("document_id","page"),
	CONSTRAINT "document_page_page" CHECK ("document_page"."page" >= 1),
	CONSTRAINT "document_page_text" CHECK (length("document_page"."text") <= 20000)
);
--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_agenda_item_id_meeting_agenda_item_id_fk" FOREIGN KEY ("agenda_item_id") REFERENCES "public"."meeting_agenda_item"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document" ADD CONSTRAINT "document_contribution_id_contribution_id_fk" FOREIGN KEY ("contribution_id") REFERENCES "public"."contribution"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_page" ADD CONSTRAINT "document_page_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_page" ADD CONSTRAINT "document_page_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_page" ADD CONSTRAINT "document_page_document_id_document_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_meeting" ON "document" USING btree ("meeting_id");--> statement-breakpoint
CREATE INDEX "document_page_search" ON "document_page" USING gin (to_tsvector('german', coalesce("title", '') || ' ' || "text"));--> statement-breakpoint
-- KI-18 schlank (K3-d.1, E-K3-23): Unterlagen gehören dem Käufer; der Lieferant sieht sie erst geteilt
SELECT app_apply_layer('document', 'shared');--> statement-breakpoint
SELECT app_apply_layer('document_page', 'shared');--> statement-breakpoint
-- ZA-01 Regel 3: Wechsel in die Mitte nur mit Token eines Menschen
SELECT app_guard_shared_attach('document');--> statement-breakpoint
SELECT app_guard_shared_attach('document_page');
