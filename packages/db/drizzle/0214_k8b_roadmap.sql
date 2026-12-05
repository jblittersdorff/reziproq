CREATE TABLE "roadmap_request" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"owner_org_id" uuid NOT NULL,
	"visibility" text DEFAULT 'internal' NOT NULL,
	"group_name" text NOT NULL,
	"title" text NOT NULL,
	"question" text NOT NULL,
	"fields" jsonb NOT NULL,
	"status" text DEFAULT 'entwurf' NOT NULL,
	"due_on" date NOT NULL,
	"person_name" text,
	"person_email" text,
	"answer" jsonb,
	"answered_at" timestamp with time zone,
	"answered_by" text,
	"requested_by" text,
	"requested_at" timestamp with time zone,
	"created_by" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "roadmap_request_status" CHECK ("roadmap_request"."status" in ('entwurf', 'angefragt', 'beantwortet', 'abgelaufen')),
	CONSTRAINT "roadmap_request_entwurf_intern" CHECK (("roadmap_request"."status" = 'entwurf') = ("roadmap_request"."visibility" = 'internal')),
	CONSTRAINT "roadmap_request_fields" CHECK (jsonb_typeof("roadmap_request"."fields") = 'array')
);
--> statement-breakpoint
ALTER TABLE "confirm_link" DROP CONSTRAINT "confirm_link_purpose";--> statement-breakpoint
ALTER TABLE "roadmap_request" ADD CONSTRAINT "roadmap_request_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roadmap_request" ADD CONSTRAINT "roadmap_request_owner_org_id_organization_id_fk" FOREIGN KEY ("owner_org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "roadmap_request_relationship" ON "roadmap_request" USING btree ("relationship_id","created_at");--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_purpose" CHECK ("confirm_link"."purpose" in ('commitment', 'contribution', 'value_confirmation', 'roadmap'));--> statement-breakpoint
-- WZ-01 (K8-b.3, E-K8-13): Roadmap-Anfrage geteilt nach der Freigabe; als Entwurf nur beim Käufer
SELECT app_apply_layer('roadmap_request', 'shared');--> statement-breakpoint
-- Link-Zweck „roadmap“: Lesen und Abschließen wie beim Bestätigen von Wert (K4-c.4)
CREATE OR REPLACE FUNCTION app_bestaetigen_lesen(p_token_hash text, p_session_hash text)
RETURNS TABLE (
  link_id uuid, org_id uuid, relationship_id uuid, status text, stage text, name text, email text,
  buyer text, supplier text, sender text, mail_sent_at timestamptz, expires_at timestamptz,
  used_at timestamptz, result text, challenge text, credentials jsonb, commitments jsonb,
  purpose text, contributions jsonb, meeting_title text, meeting_starts_at timestamptz,
  objects jsonb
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
      mt.title, mt.starts_at,
      -- K4-c.4: Wert bestätigen (Controlling) nennt die Anfrage; was sie zeigt, liest die API im
      -- Mandanten der Käuferseite, erst mit gültiger Sitzung
      -- K8-b.3 (WZ-01): Roadmap-Anfrage wie Wert bestätigen: die API liest sie im Mandanten der
      -- Käuferseite, erst mit gültiger Sitzung
      CASE WHEN l.sitzung AND l.purpose IN ('value_confirmation', 'roadmap')
        THEN to_jsonb(l.object_ids) END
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
GRANT EXECUTE ON FUNCTION app_bestaetigen_lesen(text, text) TO reziproq_api;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_wert_link_abschliessen(p_token_hash text, p_session_hash text, p_result text,
  p_reason text)
RETURNS TABLE (link_id uuid, org_id uuid, relationship_id uuid, name text, email text,
  object_ids uuid[])
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
  v_now timestamptz;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  IF l.purpose NOT IN ('value_confirmation', 'roadmap') THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  IF p_result NOT IN ('confirmed', 'declined') THEN RAISE EXCEPTION 'confirm_result_invalid'; END IF;
  IF p_result = 'declined' AND length(trim(coalesce(p_reason, ''))) = 0 THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  v_now := app_bestaetigen_jetzt(l.org_id);
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= v_now OR v_status = 'ended' THEN RAISE EXCEPTION 'confirm_expired'; END IF;
  IF l.session_hash IS NULL OR p_session_hash IS NULL OR l.session_hash <> p_session_hash
    OR l.session_expires_at <= now() THEN
    RAISE EXCEPTION 'confirm_session';
  END IF;
  UPDATE confirm_link SET used_at = v_now, result = p_result,
    reason = CASE WHEN p_result = 'declined' THEN trim(p_reason) END
  WHERE id = l.id;
  RETURN QUERY SELECT l.id, l.org_id, l.relationship_id, l.name, l.email, l.object_ids;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_wert_link_abschliessen(text, text, text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_wert_link_abschliessen(text, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_wert_link_abschliessen(text, text, text, text) TO reziproq_api;
