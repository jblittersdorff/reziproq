-- LA-01 Vorlagen (K5-e.4, E-K5-5, E-K5-23): Vorlagen des Lieferanten für Vorschläge, nur Aufbau und
-- Text mit Platzhaltern, nie Werte oder Bezüge auf eine Akte; je Organisation (org_private).
CREATE TABLE "supplier_template" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"title" text NOT NULL,
	"terms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text,
	"created_by" text NOT NULL,
	"created_by_name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "supplier_template_titel" CHECK (length(trim("supplier_template"."title")) between 1 and 120),
	CONSTRAINT "supplier_template_bedingungen" CHECK (jsonb_typeof("supplier_template"."terms") = 'array')
);
--> statement-breakpoint
ALTER TABLE "supplier_template" ADD CONSTRAINT "supplier_template_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "supplier_template_org" ON "supplier_template" USING btree ("org_id","created_at");--> statement-breakpoint
SELECT app_apply_layer('supplier_template', 'org_private');
