-- K2-d.5c (BL-01 Regel 6): Eine Ablehnung über den Link ist ein Fokus-Thema beim Absender, bis er sie
-- als geklärt markiert (handled_at, handled_by); nur bei abgelehnten Links.
ALTER TABLE "confirm_link" ADD COLUMN "handled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "handled_by" text;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_handled_by_app_user_id_fk" FOREIGN KEY ("handled_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_handled" CHECK ("confirm_link"."handled_at" is null or "confirm_link"."result" = 'declined');