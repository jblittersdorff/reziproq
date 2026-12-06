CREATE TABLE "review_pack" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"material_group_id" uuid NOT NULL,
	"version_id" uuid,
	"next_version_id" uuid,
	"review_on" date NOT NULL,
	"draft_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"content" jsonb NOT NULL,
	"facts" jsonb NOT NULL,
	"state" text DEFAULT 'entwurf' NOT NULL,
	"sent_by" text,
	"sent_at" timestamp with time zone,
	"recorded_by" text,
	"recorded_at" timestamp with time zone,
	CONSTRAINT "review_pack_once" UNIQUE("material_group_id","review_on"),
	CONSTRAINT "review_pack_state" CHECK ("review_pack"."state" in ('entwurf', 'gesendet', 'beschlossen'))
);
--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_material_group_id_material_group_id_fk" FOREIGN KEY ("material_group_id") REFERENCES "public"."material_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_version_id_strategy_version_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."strategy_version"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_next_version_id_strategy_version_id_fk" FOREIGN KEY ("next_version_id") REFERENCES "public"."strategy_version"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_sent_by_app_user_id_fk" FOREIGN KEY ("sent_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_pack" ADD CONSTRAINT "review_pack_recorded_by_app_user_id_fk" FOREIGN KEY ("recorded_by") REFERENCES "public"."app_user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_pack_group" ON "review_pack" USING btree ("material_group_id","review_on");--> statement-breakpoint
-- RV-01 (K8-f): Vorlage des Reviews nur beim Käufer
SELECT app_apply_layer('review_pack', 'org_private');
