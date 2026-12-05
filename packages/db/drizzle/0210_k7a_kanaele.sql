CREATE TABLE "channel_action" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"user_id" text NOT NULL,
	"tool" text NOT NULL,
	"object_type" text,
	"object_id" uuid,
	"confirm_token_hash" text,
	"result" text NOT NULL,
	"agent_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "channel_action_channel" CHECK ("channel_action"."channel" in ('mail', 'kalender', 'chat', 'sprache'))
);
--> statement-breakpoint
CREATE TABLE "channel_link" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"external_id" text NOT NULL,
	"object_type" text NOT NULL,
	"object_id" uuid NOT NULL,
	"relationship_id" uuid,
	"created_by" text,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "channel_link_once" UNIQUE("org_id","channel","external_id","object_type"),
	CONSTRAINT "channel_link_channel" CHECK ("channel_link"."channel" in ('mail', 'kalender', 'chat', 'sprache'))
);
--> statement-breakpoint
CREATE TABLE "channel_policy" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"channel" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"allowed_tools" text[] DEFAULT '{}'::text[] NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "channel_policy_once" UNIQUE("org_id","channel"),
	CONSTRAINT "channel_policy_channel" CHECK ("channel_policy"."channel" in ('mail', 'kalender', 'chat', 'sprache'))
);
--> statement-breakpoint
CREATE TABLE "channel_user_setting" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"channel" text NOT NULL,
	"enabled" boolean NOT NULL,
	"updated_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "channel_user_setting_once" UNIQUE("org_id","user_id","channel"),
	CONSTRAINT "channel_user_setting_channel" CHECK ("channel_user_setting"."channel" in ('mail', 'kalender', 'chat', 'sprache'))
);
--> statement-breakpoint
ALTER TABLE "channel_action" ADD CONSTRAINT "channel_action_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_action" ADD CONSTRAINT "channel_action_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_link" ADD CONSTRAINT "channel_link_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_link" ADD CONSTRAINT "channel_link_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_link" ADD CONSTRAINT "channel_link_created_by_app_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_policy" ADD CONSTRAINT "channel_policy_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_policy" ADD CONSTRAINT "channel_policy_updated_by_app_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_user_setting" ADD CONSTRAINT "channel_user_setting_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "channel_user_setting" ADD CONSTRAINT "channel_user_setting_user_id_app_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "channel_action_user" ON "channel_action" USING btree ("user_id","created_at");--> statement-breakpoint
-- KA-01 (K7-a, T7-KA4): Werkzeuge, die gegenüber Lieferanten binden (Registry MA-01, binding_scope
-- gegenueber; ein Test hält die Liste gleich). Keine Richtlinie eines Kanals darf eines davon erlauben.
CREATE FUNCTION app_werkzeuge_gegenueber() RETURNS text[]
  LANGUAGE sql IMMUTABLE
  AS $$ SELECT ARRAY['agenda.release', 'commitment.create_buyer', 'cost_range.share', 'deal.confirm',
    'deal.send', 'deck.share', 'feedback.release', 'invitation.send', 'mail.send', 'protocol.share',
    'reply.send', 'self_assessment.send', 'share.to_shared']::text[] $$;--> statement-breakpoint
CREATE FUNCTION app_kanal_richtlinie_pruefen() RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  IF NEW.allowed_tools && app_werkzeuge_gegenueber() THEN
    RAISE EXCEPTION 'Ein Kanal darf kein Werkzeug aufrufen, das gegenüber Lieferanten bindet'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;--> statement-breakpoint
CREATE TRIGGER channel_policy_gegenueber BEFORE INSERT OR UPDATE ON channel_policy
  FOR EACH ROW EXECUTE FUNCTION app_kanal_richtlinie_pruefen();--> statement-breakpoint
-- Alles nur in der eigenen Organisation
SELECT app_apply_layer('channel_link', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('channel_action', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('channel_policy', 'org_private');--> statement-breakpoint
SELECT app_apply_layer('channel_user_setting', 'org_private');
