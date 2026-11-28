-- K2-d.5 (BL-01): app_bestaetigen_abschliessen liest von relationship nur die Spalten, die
-- reziproq_bestaetigen lesen darf (0152 las die ganze Zeile und scheiterte am Spaltenrecht).
CREATE OR REPLACE FUNCTION app_bestaetigen_abschliessen(p_token_hash text, p_session_hash text,
  p_result text, p_reason text)
RETURNS TABLE (link_id uuid, org_id uuid, relationship_id uuid, created_by text, name text,
  result text, confirmed integer)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_supplier uuid;
  v_status text;
  v_now timestamptz;
  v_count integer := 0;
  v_id uuid;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.supplier_org_id, r.status INTO v_supplier, v_status
  FROM relationship r WHERE r.id = l.relationship_id;
  v_now := app_bestaetigen_jetzt(l.org_id);
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= v_now OR v_status = 'ended' THEN RAISE EXCEPTION 'confirm_expired'; END IF;
  IF l.session_hash IS NULL OR p_session_hash IS NULL OR l.session_hash <> p_session_hash
    OR l.session_expires_at <= now() THEN
    RAISE EXCEPTION 'confirm_session';
  END IF;
  IF p_result IS NULL OR p_result NOT IN ('confirmed', 'declined')
    OR (p_result = 'declined' AND (p_reason IS NULL OR length(trim(p_reason)) = 0
      OR length(p_reason) > 1000)) THEN
    RAISE EXCEPTION 'confirm_result_invalid';
  END IF;
  IF p_result = 'confirmed' THEN
    FOR v_id IN
      UPDATE commitment z
      SET confirm_state = 'both_confirmed', supplier_confirmed_at = v_now, updated_at = v_now
      WHERE z.id = ANY (l.object_ids) AND z.relationship_id = l.relationship_id
        AND z.visibility = 'shared' AND z.status = 'open' AND z.confirm_state = 'buyer_confirmed'
      RETURNING z.id
    LOOP
      INSERT INTO audit_event (occurred_at, actor_user_id, actor_name, owner_org_id, visibility,
        relationship_id, object_type, object_id, action, changes)
      VALUES (v_now, 'link:' || l.id::text, l.name, v_supplier, 'shared',
        l.relationship_id, 'commitment', v_id::text, 'approved',
        jsonb_build_object('confirm_state',
          jsonb_build_object('from', 'buyer_confirmed', 'to', 'both_confirmed')));
      v_count := v_count + 1;
    END LOOP;
  END IF;
  UPDATE confirm_link
  SET used_at = v_now, result = p_result,
    reason = CASE WHEN p_result = 'declined' THEN trim(p_reason) END,
    session_hash = NULL, session_expires_at = NULL, challenge = NULL, challenge_expires_at = NULL
  WHERE id = l.id;
  RETURN QUERY SELECT l.id, l.org_id, l.relationship_id, l.created_by, l.name, p_result, v_count;
END
$$;--> statement-breakpoint
