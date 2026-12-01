CREATE TABLE "meeting_protocol" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'shared' NOT NULL,
	"meeting_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"participants" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"held_from" timestamp with time zone,
	"held_until" timestamp with time zone,
	"shared_at" timestamp with time zone NOT NULL,
	"shared_by" text NOT NULL,
	"shared_by_name" text NOT NULL,
	"space" text GENERATED ALWAYS AS (case when visibility = 'shared' then 'shared' else 'buyer_private' end) STORED NOT NULL,
	CONSTRAINT "meeting_protocol_version" UNIQUE("meeting_id","version"),
	CONSTRAINT "meeting_protocol_items" CHECK (jsonb_typeof("meeting_protocol"."items") = 'array'),
	CONSTRAINT "meeting_protocol_version_positive" CHECK ("meeting_protocol"."version" >= 1)
);
--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "source_meeting_id" uuid;--> statement-breakpoint
ALTER TABLE "meeting_protocol" ADD CONSTRAINT "meeting_protocol_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_protocol" ADD CONSTRAINT "meeting_protocol_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "meeting_protocol" ADD CONSTRAINT "meeting_protocol_meeting_id_meeting_id_fk" FOREIGN KEY ("meeting_id") REFERENCES "public"."meeting"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_source_meeting_id_meeting_id_fk" FOREIGN KEY ("source_meeting_id") REFERENCES "public"."meeting"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- PR-01 (K3-e.4, T3-12): das geteilte Protokoll liegt in der Mitte; in die Mitte nur mit Token
SELECT app_apply_layer('meeting_protocol', 'shared');--> statement-breakpoint
SELECT app_guard_shared_attach('meeting_protocol');--> statement-breakpoint
-- K3-e.4 (T3-13): Links aus einem Protokoll nennen den Termin („aus dem JBP am 04.12.“)
DROP FUNCTION app_bestaetigen_lesen(text, text);--> statement-breakpoint
CREATE FUNCTION app_bestaetigen_lesen(p_token_hash text, p_session_hash text)
RETURNS TABLE (
  link_id uuid, org_id uuid, relationship_id uuid, status text, stage text, name text, email text,
  buyer text, supplier text, sender text, mail_sent_at timestamptz, expires_at timestamptz,
  used_at timestamptz, result text, challenge text, credentials jsonb, commitments jsonb,
  purpose text, contributions jsonb, meeting_title text, meeting_starts_at timestamptz
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    WITH l AS (
      SELECT k.*, app_bestaetigen_jetzt(k.org_id) AS jetzt,
        (k.session_hash IS NOT NULL AND k.session_hash = p_session_hash
          AND k.session_expires_at > now()) AS sitzung
      FROM confirm_link k WHERE k.token_hash = p_token_hash
    )
    SELECT l.id, l.org_id, l.relationship_id,
      CASE
        WHEN l.used_at IS NOT NULL THEN 'used'
        WHEN l.expires_at <= l.jetzt OR r.status = 'ended' THEN 'expired'
        ELSE 'open'
      END,
      CASE
        WHEN l.sitzung THEN 'ready'
        WHEN EXISTS (SELECT 1 FROM confirm_credential c WHERE c.link_id = l.id) THEN 'login'
        WHEN l.verified_at IS NOT NULL AND l.challenge IS NOT NULL
          AND l.challenge_expires_at > now() THEN 'passkey'
        ELSE 'code'
      END,
      l.name, l.email, b.name, s.name, u.name, m.sent_at, l.expires_at, l.used_at, l.result,
      CASE WHEN l.challenge_expires_at > now() THEN l.challenge END,
      (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.credential_id, 'publicKey', c.public_key,
          'counter', c.counter, 'transports', c.transports) ORDER BY c.created_at), '[]'::jsonb)
        FROM confirm_credential c WHERE c.link_id = l.id),
      CASE WHEN l.sitzung AND l.purpose = 'commitment' THEN
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'title', z.title, 'side', z.side,
            'ownerName', z.owner_name, 'dueOn', z.due_on, 'status', z.status,
            'confirmState', z.confirm_state) ORDER BY array_position(l.object_ids, z.id)), '[]'::jsonb)
          FROM commitment z
          WHERE z.id = ANY (l.object_ids) AND z.relationship_id = l.relationship_id
            AND z.visibility = 'shared')
      END,
      l.purpose,
      CASE WHEN l.sitzung AND l.purpose = 'contribution' THEN
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title,
            'question', c.question, 'fields', c.form_schema, 'answer', c.answer, 'status', c.status,
            'dueAt', c.due_at, 'meetingTitle', t.title, 'meetingStartsAt', t.starts_at,
            'agendaPosition', a.position, 'agendaTitle', a.title)
            ORDER BY array_position(l.object_ids, c.id)), '[]'::jsonb)
          FROM contribution c
          JOIN meeting t ON t.id = c.meeting_id
          JOIN meeting_agenda_item a ON a.id = c.agenda_item_id
          WHERE c.id = ANY (l.object_ids) AND c.relationship_id = l.relationship_id
            AND c.visibility = 'shared')
      END,
      mt.title, mt.starts_at
    FROM l
    JOIN relationship r ON r.id = l.relationship_id
    JOIN organization b ON b.id = r.buyer_org_id
    JOIN organization s ON s.id = r.supplier_org_id
    LEFT JOIN app_user u ON u.id = l.created_by
    LEFT JOIN filed_mail m ON m.id = l.source_mail_id
    LEFT JOIN meeting mt ON mt.id = l.source_meeting_id
  $$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_lesen(text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_lesen(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_lesen(text, text) TO reziproq_api;
