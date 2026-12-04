-- LP-01 (K5-b.4, BE-01, T5-12): Ein angemeldeter Nutzer des Lieferanten sendet einen Beitrag, den der
-- Kunde angefragt hat, in der App (bisher nur per Link, K3-c.3). Dieselbe Regel wie beim Link: nur
-- geteilte Anfragen an den Lieferanten im Stand angefragt oder fehlt; nur die Felder der Anfrage,
-- je höchstens 1.000 Zeichen; danach liegt_vor mit Zeitpunkt, der Verlauf nennt die Person. Läuft als
-- reziproq_bestaetigen (Spaltenrechte aus 0168) und prüft selbst, dass die Sitzung der Lieferant
-- genau dieser Beziehung im Kontext ihres Kunden ist.
CREATE OR REPLACE FUNCTION app_beitrag_in_app_senden(p_contribution_id uuid, p_answers jsonb)
  RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  c record;
  v_supplier uuid;
  v_buyer uuid;
  v_status text;
  v_user text := nullif(current_setting('app.user_id', true), '');
  v_name text;
  v_now timestamptz;
  v_answer jsonb := '{}'::jsonb;
  v_field jsonb;
  v_value text;
BEGIN
  SELECT z.id, z.relationship_id, z.side, z.status, z.form_schema INTO c
  FROM contribution z WHERE z.id = p_contribution_id AND z.visibility = 'shared';
  IF NOT FOUND THEN RAISE EXCEPTION 'nicht_gefunden'; END IF;
  SELECT r.supplier_org_id, r.buyer_org_id, r.status INTO v_supplier, v_buyer, v_status
  FROM relationship r WHERE r.id = c.relationship_id;
  IF v_status <> 'active' OR v_user IS NULL
    OR v_supplier IS DISTINCT FROM nullif(current_setting('app.org_id', true), '')::uuid
    OR v_buyer IS DISTINCT FROM nullif(current_setting('app.customer_org_id', true), '')::uuid THEN
    RAISE EXCEPTION 'keine_berechtigung';
  END IF;
  IF c.side <> 'supplier' OR c.status NOT IN ('angefragt', 'fehlt') THEN
    RAISE EXCEPTION 'nicht_offen';
  END IF;
  IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'object' THEN
    RAISE EXCEPTION 'beitrag_ungueltig';
  END IF;
  FOR v_field IN SELECT * FROM jsonb_array_elements(c.form_schema) LOOP
    v_value := trim(coalesce(p_answers ->> (v_field ->> 'key'), ''));
    IF length(v_value) > 1000 THEN RAISE EXCEPTION 'beitrag_ungueltig'; END IF;
    IF length(v_value) > 0 THEN
      v_answer := v_answer || jsonb_build_object(v_field ->> 'key', v_value);
    END IF;
  END LOOP;
  IF v_answer = '{}'::jsonb THEN RAISE EXCEPTION 'beitrag_ungueltig'; END IF;
  SELECT u.name INTO v_name FROM app_user u WHERE u.id = v_user;
  v_now := app_bestaetigen_jetzt(v_buyer);
  UPDATE contribution SET answer = v_answer, status = 'liegt_vor', answered_at = v_now
  WHERE id = c.id;
  INSERT INTO audit_event (occurred_at, actor_user_id, actor_name, owner_org_id, visibility,
    relationship_id, object_type, object_id, action, changes)
  VALUES (v_now, v_user, coalesce(v_name, v_user), v_supplier, 'shared', c.relationship_id,
    'contribution', c.id::text, 'updated',
    jsonb_build_object('status', jsonb_build_object('from', c.status, 'to', 'liegt_vor')));
  RETURN 1;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_beitrag_in_app_senden(uuid, jsonb) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_beitrag_in_app_senden(uuid, jsonb) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_beitrag_in_app_senden(uuid, jsonb) TO reziproq_app;
