CREATE TABLE "sourcing_award" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"sourcing_event_id" uuid NOT NULL,
	"option_code" text NOT NULL,
	"allocation" jsonb NOT NULL,
	"ebit_year_cents" bigint NOT NULL,
	"gap_to_should_permille" integer NOT NULL,
	"notices" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"decided_by" text NOT NULL,
	"decided_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "sourcing_award_once" UNIQUE("sourcing_event_id"),
	CONSTRAINT "sourcing_award_option" CHECK ("sourcing_award"."option_code" ~ '^[A-Z]$')
);
--> statement-breakpoint
CREATE TABLE "sourcing_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"version_id" uuid,
	"hypothesis_id" uuid,
	"title" text NOT NULL,
	"family" text NOT NULL,
	"volume_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"starts_on" date NOT NULL,
	"criteria" jsonb NOT NULL,
	"mandatory" jsonb NOT NULL,
	"shortlist" jsonb NOT NULL,
	"paths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"state" text DEFAULT 'vorbereiten' NOT NULL,
	"owner_user_id" text,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "sourcing_event_state" CHECK ("sourcing_event"."state" in ('vorbereiten', 'anfragen', 'angebote', 'verhandeln', 'vergeben', 'abgeschlossen')),
	CONSTRAINT "sourcing_event_title" CHECK (length(trim("sourcing_event"."title")) between 1 and 200),
	CONSTRAINT "sourcing_event_volume" CHECK ("sourcing_event"."volume_cents" > 0)
);
--> statement-breakpoint
CREATE TABLE "sourcing_invite" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"event_ref" uuid NOT NULL,
	"title" text NOT NULL,
	"body" jsonb NOT NULL,
	"due_on" date,
	"state" text DEFAULT 'entwurf' NOT NULL,
	"author_kind" text,
	"sent_by" text,
	"sent_by_name" text,
	"sent_at" timestamp with time zone,
	"outcome" text,
	"outcome_text" text,
	"outcome_sent_by" text,
	"outcome_sent_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "sourcing_invite_once" UNIQUE("event_ref","relationship_id"),
	CONSTRAINT "sourcing_invite_state" CHECK ("sourcing_invite"."state" in ('entwurf', 'gesendet')),
	CONSTRAINT "sourcing_invite_entwurf_intern" CHECK (("sourcing_invite"."state" = 'entwurf') = ("sourcing_invite"."visibility" = 'internal')),
	CONSTRAINT "sourcing_invite_outcome" CHECK ("sourcing_invite"."outcome" is null or ("sourcing_invite"."outcome" in ('zuschlag', 'absage') and "sourcing_invite"."state" = 'gesendet'))
);
--> statement-breakpoint
CREATE TABLE "sourcing_offer" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"invite_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"body" jsonb NOT NULL,
	"received_on" date NOT NULL,
	"confirmed_by" text,
	"confirmed_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "sourcing_offer_invite_version" UNIQUE("invite_id","version"),
	CONSTRAINT "sourcing_offer_version" CHECK ("sourcing_offer"."version" > 0)
);
--> statement-breakpoint
ALTER TABLE "sourcing_award" ADD CONSTRAINT "sourcing_award_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_award" ADD CONSTRAINT "sourcing_award_sourcing_event_id_sourcing_event_id_fk" FOREIGN KEY ("sourcing_event_id") REFERENCES "public"."sourcing_event"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_award" ADD CONSTRAINT "sourcing_award_decided_by_app_user_id_fk" FOREIGN KEY ("decided_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_event" ADD CONSTRAINT "sourcing_event_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_event" ADD CONSTRAINT "sourcing_event_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_event" ADD CONSTRAINT "sourcing_event_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_event" ADD CONSTRAINT "sourcing_event_hypothesis_id_hypothesis_id_fk" FOREIGN KEY ("hypothesis_id") REFERENCES "public"."hypothesis"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_event" ADD CONSTRAINT "sourcing_event_owner_user_id_app_user_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_invite" ADD CONSTRAINT "sourcing_invite_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_invite" ADD CONSTRAINT "sourcing_invite_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_offer" ADD CONSTRAINT "sourcing_offer_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_offer" ADD CONSTRAINT "sourcing_offer_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sourcing_offer" ADD CONSTRAINT "sourcing_offer_invite_id_sourcing_invite_id_fk" FOREIGN KEY ("invite_id") REFERENCES "public"."sourcing_invite"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sourcing_event_group" ON "sourcing_event" USING btree ("material_group_id","created_at");--> statement-breakpoint
CREATE INDEX "sourcing_invite_relationship" ON "sourcing_invite" USING btree ("relationship_id","created_at");--> statement-breakpoint
CREATE INDEX "sourcing_offer_relationship" ON "sourcing_offer" USING btree ("relationship_id","created_at");--> statement-breakpoint
-- VG-01 (K8-d.1): Vergabe und Entscheidung nur beim Käufer, Anfrage und Angebot geteilt je Akte
SELECT app_apply_layer('sourcing_event', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('sourcing_award', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('sourcing_invite', 'shared');--> statement-breakpoint
SELECT app_apply_layer('sourcing_offer', 'shared');--> statement-breakpoint
-- ZA-01 Regel 3: in die Mitte nur mit Token, wenn ein Lauf es tut
SELECT app_guard_shared_attach('sourcing_invite');--> statement-breakpoint
SELECT app_guard_shared_attach('sourcing_offer');
