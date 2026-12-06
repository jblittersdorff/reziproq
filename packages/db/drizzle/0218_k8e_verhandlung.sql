CREATE TABLE "negotiation_frame" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"sourcing_event_id" uuid NOT NULL,
	"invite_id" uuid NOT NULL,
	"body" jsonb NOT NULL,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"released_by" text,
	"released_by_name" text,
	"released_at" timestamp with time zone,
	"released_rounds" integer DEFAULT 0 NOT NULL,
	"stopped_by" text,
	"stopped_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "negotiation_frame_status" CHECK ("negotiation_frame"."status" in ('entwurf', 'freigegeben', 'gestoppt', 'beendet'))
);
--> statement-breakpoint
CREATE TABLE "negotiation_round" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"invite_id" uuid NOT NULL,
	"round_no" integer NOT NULL,
	"side" text NOT NULL,
	"proposal" jsonb NOT NULL,
	"text" text NOT NULL,
	"author_kind" text DEFAULT 'reziproq' NOT NULL,
	"author_org" text NOT NULL,
	"state" text DEFAULT 'gesendet' NOT NULL,
	"sent_by" text,
	"sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "negotiation_round_no" CHECK ("negotiation_round"."round_no" between 1 and 3),
	CONSTRAINT "negotiation_round_side" CHECK ("negotiation_round"."side" in ('buyer', 'supplier')),
	CONSTRAINT "negotiation_round_state" CHECK ("negotiation_round"."state" in ('entwurf', 'gesendet')),
	CONSTRAINT "negotiation_round_author" CHECK ("negotiation_round"."author_kind" in ('reziproq', 'mit_reziproq', 'mensch')),
	CONSTRAINT "negotiation_round_entwurf_intern" CHECK (("negotiation_round"."state" = 'entwurf') = ("negotiation_round"."visibility" = 'internal'))
);
--> statement-breakpoint
CREATE TABLE "supplier_negotiation_setting" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"invite_id" uuid NOT NULL,
	"allowed" boolean DEFAULT false NOT NULL,
	"floor_percent" numeric,
	"min_volume_cents" bigint,
	"note" text,
	"set_by" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "negotiation_frame" ADD CONSTRAINT "negotiation_frame_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_frame" ADD CONSTRAINT "negotiation_frame_sourcing_event_id_sourcing_event_id_fk" FOREIGN KEY ("sourcing_event_id") REFERENCES "public"."sourcing_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_frame" ADD CONSTRAINT "negotiation_frame_invite_id_sourcing_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."sourcing_invite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_round" ADD CONSTRAINT "negotiation_round_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_round" ADD CONSTRAINT "negotiation_round_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "negotiation_round" ADD CONSTRAINT "negotiation_round_invite_id_sourcing_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."sourcing_invite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_negotiation_setting" ADD CONSTRAINT "supplier_negotiation_setting_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "supplier_negotiation_setting" ADD CONSTRAINT "supplier_negotiation_setting_invite_id_sourcing_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."sourcing_invite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "negotiation_frame_invite" ON "negotiation_frame" USING btree ("invite_id");--> statement-breakpoint
CREATE INDEX "negotiation_round_invite" ON "negotiation_round" USING btree ("invite_id","round_no");--> statement-breakpoint
CREATE INDEX "supplier_negotiation_setting_invite" ON "supplier_negotiation_setting" USING btree ("invite_id");--> statement-breakpoint
-- VG-01 (K8-e.1): Rahmen käuferprivat, Runden geteilt in der Akte, Untergrenze beim Lieferanten
SELECT app_apply_layer('negotiation_frame', 'buyer_private');--> statement-breakpoint
SELECT app_apply_layer('negotiation_round', 'shared');--> statement-breakpoint
SELECT app_apply_layer('supplier_negotiation_setting', 'supplier_private');--> statement-breakpoint
-- ZA-01 Regel 3: in die Mitte nur mit Token, wenn ein Lauf es tut
SELECT app_guard_shared_attach('negotiation_round');
