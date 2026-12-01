-- WK-01 (K4-d.1, KN-16, E-K4-3): Reibung. Kostensätze je Ereignisart (versioniert, nur anfügen,
-- eigene Organisation) und Ereignisse je Beziehung mit der Spanne beim Lieferanten (käuferprivat).
CREATE TABLE "friction_event" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"source" text NOT NULL,
	"lead_days" integer,
	"reference" text,
	"rate_version" integer NOT NULL,
	"low_cents" bigint NOT NULL,
	"high_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "friction_event_art" CHECK ("friction_event"."kind" in ('eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit')),
	CONSTRAINT "friction_event_quelle" CHECK ("friction_event"."source" in ('erp_import', 'verlauf', 'feedback', 'regie')),
	CONSTRAINT "friction_event_eilabruf" CHECK ("friction_event"."kind" <> 'eilabruf' or ("friction_event"."lead_days" is not null and "friction_event"."lead_days" < 10)),
	CONSTRAINT "friction_event_spanne" CHECK (0 <= "friction_event"."low_cents" and "friction_event"."low_cents" <= "friction_event"."high_cents")
);
--> statement-breakpoint
CREATE TABLE "friction_rate" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"version" integer NOT NULL,
	"low_cents" bigint NOT NULL,
	"high_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"source" text NOT NULL,
	"changed_by" text NOT NULL,
	"changed_by_name" text NOT NULL,
	"changed_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "friction_rate_je_version" UNIQUE("org_id","kind","version"),
	CONSTRAINT "friction_rate_art" CHECK ("friction_rate"."kind" in ('eilabruf', 'abrufaenderung', 'reklamation', 'wartezeit')),
	CONSTRAINT "friction_rate_spanne" CHECK (0 <= "friction_rate"."low_cents" and "friction_rate"."low_cents" <= "friction_rate"."high_cents")
);
--> statement-breakpoint
ALTER TABLE "friction_event" ADD CONSTRAINT "friction_event_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "friction_rate" ADD CONSTRAINT "friction_rate_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "friction_event_beziehung" ON "friction_event" USING btree ("relationship_id","occurred_at");--> statement-breakpoint
SELECT app_apply_layer('friction_rate', 'org_private');--> statement-breakpoint
-- E-K4-3: Jede Änderung eines Kostensatzes ist eine neue Version; nur anfügen.
REVOKE UPDATE, DELETE ON "friction_rate" FROM reziproq_app;--> statement-breakpoint
SELECT app_apply_layer('friction_event', 'buyer_private');
