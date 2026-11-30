-- K3-d.2 (BE-01, E-K3-22): „Beitrag senden“ mit Dateien. Die Person hängt an eine Anfrage eine Datei
-- (PDF oder PPTX). Erst das Senden legt sie zusammen mit den Feldern ab: geteilt, im Besitz des
-- Käufers, dem der Link gehört, mit Text je Seite. Vorher sieht der Käufer nichts. Die Datei selbst
-- legt die API unter <org>/unterlagen/<id> ab; die Funktion prüft den Schlüssel. Die Fundstelle der
-- Anfrage bleibt ohne Datei, wie sie ist; dafür liest die Funktion sie.
GRANT SELECT ("found_ref", "found_at") ON "contribution" TO reziproq_bestaetigen;--> statement-breakpoint
-- „Beitrag senden“ mit Dateien: p_files ist eine Liste je Anfrage mit documentId, Titel, Dateiname,
-- Art, Typ, Größe, Schlüssel, Prüfsumme, Seitenzahl (pages), Stand und den Seiten (pageList: Seite,
-- Titel, Text, ausgeblendet, ersetzte Schriften). Eine Anfrage mit Feldern oder Datei liegt danach vor.
DROP FUNCTION IF EXISTS app_beitrag_senden(text, text, jsonb);--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_beitrag_senden(p_token_hash text, p_session_hash text, p_answers jsonb,
  p_files jsonb)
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
  v_file jsonb;
  v_doc uuid;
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
  IF p_files IS NULL OR jsonb_typeof(p_files) <> 'array' OR jsonb_array_length(p_files) > 20 THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  -- Jede Datei gehört zu einer offenen Anfrage dieses Links
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_files) f
    WHERE NOT EXISTS (
      SELECT 1 FROM contribution z
      WHERE z.id::text = f->>'contributionId' AND z.id = ANY (l.object_ids)
        AND z.relationship_id = l.relationship_id AND z.visibility = 'shared'
        AND z.status IN ('angefragt', 'fehlt'))
      OR f->>'fileKey' IS DISTINCT FROM l.org_id::text || '/unterlagen/' || (f->>'documentId'))
  THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  FOR c IN
    SELECT z.id, z.form_schema, z.meeting_id, z.agenda_item_id FROM contribution z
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
    v_file := (SELECT f FROM jsonb_array_elements(p_files) f
      WHERE f->>'contributionId' = c.id::text LIMIT 1);
    v_doc := NULL;
    IF v_file IS NOT NULL THEN
      v_doc := (v_file->>'documentId')::uuid;
      INSERT INTO document (id, relationship_id, owner_org_id, visibility, meeting_id,
        agenda_item_id, contribution_id, assigned_by, kind, title, file_name, mime, size, file_key,
        file_hash, pages, status, uploaded_by, uploaded_by_name, uploaded_by_side, created_at)
      VALUES (v_doc, l.relationship_id, l.org_id, 'shared', c.meeting_id, c.agenda_item_id, c.id,
        'human', v_file->>'kind', left(v_file->>'title', 200), left(v_file->>'fileName', 200),
        v_file->>'mime', (v_file->>'size')::integer, v_file->>'fileKey', v_file->>'fileHash',
        (v_file->>'pages')::integer, v_file->>'status', 'link:' || l.id::text, l.name, 'supplier',
        v_now);
      INSERT INTO document_page (relationship_id, owner_org_id, visibility, document_id, page,
        title, text, hidden, fonts_replaced)
      SELECT l.relationship_id, l.org_id, 'shared', v_doc, (p->>'page')::integer, p->>'title',
        coalesce(p->>'text', ''), coalesce((p->>'hidden')::boolean, false),
        coalesce(ARRAY(SELECT jsonb_array_elements_text(p->'fontsReplaced')), '{}'::text[])
      FROM jsonb_array_elements(coalesce(v_file->'pageList', '[]'::jsonb)) p;
    END IF;
    IF v_answer <> '{}'::jsonb OR v_doc IS NOT NULL THEN
      UPDATE contribution
      SET answer = v_answer, status = 'liegt_vor', answered_at = v_now,
        found_ref = CASE WHEN v_doc IS NULL THEN found_ref ELSE jsonb_build_object(
          'objectType', 'document', 'objectId', v_doc::text,
          'title', left(v_file->>'title', 160) || ' von ' || l.name) END,
        found_at = CASE WHEN v_doc IS NULL THEN found_at
          ELSE (v_now AT TIME ZONE 'Europe/Berlin')::date END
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
ALTER FUNCTION app_beitrag_senden(text, text, jsonb, jsonb) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_beitrag_senden(text, text, jsonb, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_beitrag_senden(text, text, jsonb, jsonb) TO reziproq_api;
