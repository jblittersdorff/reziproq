-- BE-01 (K3-c.3, E-K3-18): Beitrag per Link wie BL-01. Code aus der Mail, dann Passkey; erst mit
-- gültiger Sitzung zeigt der Link genau die Anfragen seiner Person (T3-05). Nach der Frist ist der
-- Link geschlossen (expires_at = Frist der Beiträge). Die Funktionen laufen als reziproq_bestaetigen.
GRANT SELECT ("id", "relationship_id", "visibility", "meeting_id", "agenda_item_id", "side",
  "status", "title", "question", "form_schema", "answer", "due_at", "person_name")
  ON "contribution" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT UPDATE ("answer", "status", "answered_at") ON "contribution" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "visibility", "title", "starts_at") ON "meeting" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "visibility", "title", "position") ON "meeting_agenda_item"
  TO reziproq_bestaetigen;--> statement-breakpoint
-- Nur Geteiltes; ändern nur offene Anfragen
CREATE POLICY contribution_bestaetigen_lesen ON "contribution" FOR SELECT TO reziproq_bestaetigen
  USING (visibility = 'shared');--> statement-breakpoint
CREATE POLICY contribution_bestaetigen ON "contribution" FOR UPDATE TO reziproq_bestaetigen
  USING (visibility = 'shared' AND status IN ('angefragt', 'fehlt'))
  WITH CHECK (visibility = 'shared');--> statement-breakpoint
CREATE POLICY meeting_bestaetigen ON "meeting" FOR SELECT TO reziproq_bestaetigen
  USING (visibility = 'shared');--> statement-breakpoint
CREATE POLICY meeting_agenda_item_bestaetigen ON "meeting_agenda_item" FOR SELECT
  TO reziproq_bestaetigen USING (visibility = 'shared');--> statement-breakpoint
ALTER POLICY audit_event_bestaetigen ON "audit_event"
  WITH CHECK (object_type IN ('commitment', 'contribution') AND visibility = 'shared');--> statement-breakpoint

-- Was die Seite /b/<token> zeigen darf, dazu der Zweck des Links und bei Beiträgen die Anfragen
-- der Person mit Frage, Feldern, Frist und Termin (nur mit gültiger Sitzung).
DROP FUNCTION app_bestaetigen_lesen(text, text);--> statement-breakpoint
CREATE FUNCTION app_bestaetigen_lesen(p_token_hash text, p_session_hash text)
RETURNS TABLE (
  link_id uuid, org_id uuid, relationship_id uuid, status text, stage text, name text, email text,
  buyer text, supplier text, sender text, mail_sent_at timestamptz, expires_at timestamptz,
  used_at timestamptz, result text, challenge text, credentials jsonb, commitments jsonb,
  purpose text, contributions jsonb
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
      END
    FROM l
    JOIN relationship r ON r.id = l.relationship_id
    JOIN organization b ON b.id = r.buyer_org_id
    JOIN organization s ON s.id = r.supplier_org_id
    LEFT JOIN app_user u ON u.id = l.created_by
    LEFT JOIN filed_mail m ON m.id = l.source_mail_id
  $$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_lesen(text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_lesen(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_lesen(text, text) TO reziproq_api;--> statement-breakpoint

-- „Beitrag senden“: Antworten je Anfrage, nur Felder ihrer Vorlage, je höchstens 1000 Zeichen. Eine
-- Anfrage mit mindestens einem Wert liegt danach vor; der Link ist danach geschlossen.
CREATE FUNCTION app_beitrag_senden(p_token_hash text, p_session_hash text, p_answers jsonb)
RETURNS TABLE (link_id uuid, org_id uuid, relationship_id uuid, created_by text, name text,
  answered integer)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_supplier uuid;
  v_status text;
  v_now timestamptz;
  v_count integer := 0;
  c record;
  v_answer jsonb;
  v_field jsonb;
  v_value text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  IF l.purpose <> 'contribution' THEN RAISE EXCEPTION 'confirm_result_invalid'; END IF;
  SELECT r.supplier_org_id, r.status INTO v_supplier, v_status
  FROM relationship r WHERE r.id = l.relationship_id;
  v_now := app_bestaetigen_jetzt(l.org_id);
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= v_now OR v_status = 'ended' THEN RAISE EXCEPTION 'confirm_expired'; END IF;
  IF l.session_hash IS NULL OR p_session_hash IS NULL OR l.session_hash <> p_session_hash
    OR l.session_expires_at <= now() THEN
    RAISE EXCEPTION 'confirm_session';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  FOR c IN
    SELECT z.id, z.form_schema FROM contribution z
    WHERE z.id = ANY (l.object_ids) AND z.relationship_id = l.relationship_id
      AND z.visibility = 'shared' AND z.status IN ('angefragt', 'fehlt')
  LOOP
    v_answer := '{}'::jsonb;
    FOR v_field IN SELECT * FROM jsonb_array_elements(c.form_schema) LOOP
      v_value := trim(coalesce(p_answers -> c.id::text ->> (v_field ->> 'key'), ''));
      IF length(v_value) > 1000 THEN RAISE EXCEPTION 'confirm_result_invalid'; END IF;
      IF length(v_value) > 0 THEN
        v_answer := v_answer || jsonb_build_object(v_field ->> 'key', v_value);
      END IF;
    END LOOP;
    IF v_answer <> '{}'::jsonb THEN
      UPDATE contribution
      SET answer = v_answer, status = 'liegt_vor', answered_at = v_now
      WHERE id = c.id;
      INSERT INTO audit_event (occurred_at, actor_user_id, actor_name, owner_org_id, visibility,
        relationship_id, object_type, object_id, action, changes)
      VALUES (v_now, 'link:' || l.id::text, l.name, v_supplier, 'shared',
        l.relationship_id, 'contribution', c.id::text, 'updated',
        jsonb_build_object('status', jsonb_build_object('from', 'angefragt', 'to', 'liegt_vor')));
      v_count := v_count + 1;
    END IF;
  END LOOP;
  IF v_count = 0 THEN RAISE EXCEPTION 'confirm_result_invalid'; END IF;
  UPDATE confirm_link
  SET used_at = v_now, result = 'confirmed',
    session_hash = NULL, session_expires_at = NULL, challenge = NULL, challenge_expires_at = NULL
  WHERE id = l.id;
  RETURN QUERY SELECT l.id, l.org_id, l.relationship_id, l.created_by, l.name, v_count;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_beitrag_senden(text, text, jsonb) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_beitrag_senden(text, text, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_beitrag_senden(text, text, jsonb) TO reziproq_api;
