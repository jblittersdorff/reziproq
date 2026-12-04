-- LP-01 (K5-b.3b, T5-01): Ein angemeldeter Nutzer des Lieferanten bestätigt Zusagen, die der Kunde
-- eingetragen hat, in der App (bisher nur per Link, BL-01). Wie beim Link wechselt nur der Stand der
-- Bestätigung offener, geteilter Zusagen von buyer_confirmed nach both_confirmed; der Verlauf nennt
-- die Person. Die Funktion läuft als reziproq_bestaetigen (Spaltenrechte aus 0152) und prüft selbst,
-- dass die Sitzung der Lieferant genau dieser Beziehung im Kontext ihres Kunden ist. Ob der Stand
-- noch der gezeigte ist (Token), prüft die API vorher in derselben Transaktion.
CREATE OR REPLACE FUNCTION app_zusagen_bestaetigen(p_relationship_id uuid, p_ids uuid[]) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_supplier uuid;
  v_buyer uuid;
  v_status text;
  v_user text := nullif(current_setting('app.user_id', true), '');
  v_name text;
  v_now timestamptz;
  v_count integer := 0;
  v_id uuid;
BEGIN
  SELECT r.supplier_org_id, r.buyer_org_id, r.status INTO v_supplier, v_buyer, v_status
  FROM relationship r WHERE r.id = p_relationship_id;
  IF v_supplier IS NULL OR v_status <> 'active' OR v_user IS NULL
    OR v_supplier IS DISTINCT FROM nullif(current_setting('app.org_id', true), '')::uuid
    OR v_buyer IS DISTINCT FROM nullif(current_setting('app.customer_org_id', true), '')::uuid THEN
    RAISE EXCEPTION 'keine_berechtigung';
  END IF;
  SELECT u.name INTO v_name FROM app_user u WHERE u.id = v_user;
  v_now := app_bestaetigen_jetzt(v_buyer);
  FOR v_id IN
    UPDATE commitment z
    SET confirm_state = 'both_confirmed', supplier_confirmed_at = v_now, updated_at = v_now
    WHERE z.id = ANY (p_ids) AND z.relationship_id = p_relationship_id
      AND z.visibility = 'shared' AND z.status = 'open' AND z.confirm_state = 'buyer_confirmed'
    RETURNING z.id
  LOOP
    INSERT INTO audit_event (occurred_at, actor_user_id, actor_name, owner_org_id, visibility,
      relationship_id, object_type, object_id, action, changes)
    VALUES (v_now, v_user, coalesce(v_name, v_user), v_supplier, 'shared', p_relationship_id,
      'commitment', v_id::text, 'approved',
      jsonb_build_object('confirm_state',
        jsonb_build_object('from', 'buyer_confirmed', 'to', 'both_confirmed')));
    v_count := v_count + 1;
  END LOOP;
  RETURN v_count;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_zusagen_bestaetigen(uuid, uuid[]) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_zusagen_bestaetigen(uuid, uuid[]) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_zusagen_bestaetigen(uuid, uuid[]) TO reziproq_app;
