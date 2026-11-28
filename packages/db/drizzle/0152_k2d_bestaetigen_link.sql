-- K2-d.5 (BL-01, E-K0-06, E-K2-14): Bestätigen per Link ohne Konto. Einmalcode an die Adresse der
-- Person (Mailvorlage confirm_code, ohne Link), danach Passkey; erst mit ihm sieht der Link seine
-- Zusagen und bestätigt sie. Gespeichert sind nur SHA-256 von Token, Code und Sitzung.
ALTER TABLE "outbox_event" DROP CONSTRAINT "outbox_event_email_payload";--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "challenge" text;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "challenge_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "session_hash" text;--> statement-breakpoint
ALTER TABLE "confirm_link" ADD COLUMN "session_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_email_payload" CHECK ((
        ("outbox_event"."email_template" IS NULL AND "outbox_event"."email_locale" IS NULL
          AND "outbox_event"."email_recipient" IS NULL AND "outbox_event"."email_first_name" IS NULL
          AND "outbox_event"."email_title" IS NULL AND "outbox_event"."email_deadline" IS NULL
          AND "outbox_event"."email_link" IS NULL AND "outbox_event"."email_sender" IS NULL
          AND "outbox_event"."email_message" IS NULL AND "outbox_event"."email_reply_to" IS NULL)
        OR
        ("outbox_event"."email_template" IS NOT NULL
          AND "outbox_event"."email_template" IN (
            'invitation', 'reminder', 'approval', 'escalation', 'supplier_invitation', 'survey',
            'mention', 'export_ready', 'notification', 'digest', 'commitment_followup',
            'mail_reply', 'confirm_link', 'confirm_code'
          )
          AND "outbox_event"."email_locale" IS NOT NULL
          AND "outbox_event"."email_locale" IN ('de', 'en')
          AND "outbox_event"."email_recipient" IS NOT NULL
          AND length(trim("outbox_event"."email_recipient")) > 0
          AND "outbox_event"."email_title" IS NOT NULL
          AND length(trim("outbox_event"."email_title")) > 0
          AND ("outbox_event"."email_reply_to" IS NULL OR "outbox_event"."email_template" = 'mail_reply')
          AND (("outbox_event"."email_template" = 'mail_reply' AND "outbox_event"."email_link" IS NULL
              AND "outbox_event"."email_message" IS NOT NULL AND "outbox_event"."email_reply_to" IS NOT NULL)
            OR ("outbox_event"."email_template" = 'confirm_code' AND "outbox_event"."email_link" IS NULL)
            OR ("outbox_event"."email_template" NOT IN ('mail_reply', 'confirm_code')
              AND "outbox_event"."email_link" IS NOT NULL
              AND "outbox_event"."email_link" LIKE '/%'
              AND "outbox_event"."email_link" NOT LIKE '//%'
              AND position('?' in "outbox_event"."email_link") = 0
              AND position('#' in "outbox_event"."email_link") = 0
              AND position(chr(92) in "outbox_event"."email_link") = 0)))
      ));--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_session_hash_form" CHECK ("confirm_link"."session_hash" is null or "confirm_link"."session_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint
-- Funktionen als reziproq_bestaetigen, ausführbar nur für reziproq_api (wie Einladung und Umfrage).
-- Der Link liest nur geteilte Zusagen seiner Beziehung (T2-S02). Fristen des Links folgen der Uhr
-- des Mandanten; Code, Challenge und Sitzung laufen auf Echtzeit, auch in der Demo.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'reziproq_bestaetigen') THEN
    CREATE ROLE reziproq_bestaetigen NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END
$$;--> statement-breakpoint
GRANT reziproq_bestaetigen TO CURRENT_USER;--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ON "confirm_link" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT UPDATE ("code_hash", "code_expires_at", "code_attempts", "verified_at", "challenge",
  "challenge_expires_at", "session_hash", "session_expires_at", "used_at", "result", "reason")
  ON "confirm_link" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT, INSERT ON "confirm_credential" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT UPDATE ("counter") ON "confirm_credential" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "buyer_org_id", "supplier_org_id", "status") ON "relationship" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "name") ON "organization" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "name") ON "app_user" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "sent_at") ON "filed_mail" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT SELECT ("id", "relationship_id", "visibility", "side", "title", "owner_name", "due_on",
  "status", "confirm_state") ON "commitment" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT UPDATE ("confirm_state", "supplier_confirmed_at", "updated_at") ON "commitment"
  TO reziproq_bestaetigen;--> statement-breakpoint
GRANT INSERT ON "audit_event" TO reziproq_bestaetigen;--> statement-breakpoint
CREATE POLICY confirm_link_bestaetigen ON "confirm_link" FOR ALL TO reziproq_bestaetigen
  USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY confirm_credential_bestaetigen ON "confirm_credential" FOR ALL TO reziproq_bestaetigen
  USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY relationship_bestaetigen ON "relationship" FOR SELECT TO reziproq_bestaetigen
  USING (true);--> statement-breakpoint
CREATE POLICY organization_bestaetigen ON "organization" FOR SELECT TO reziproq_bestaetigen
  USING (true);--> statement-breakpoint
CREATE POLICY app_user_bestaetigen ON "app_user" FOR SELECT TO reziproq_bestaetigen
  USING (true);--> statement-breakpoint
CREATE POLICY filed_mail_bestaetigen ON "filed_mail" FOR SELECT TO reziproq_bestaetigen
  USING (true);--> statement-breakpoint
-- Nur geteilte Zusagen; ändern nur die Bestätigung offener
CREATE POLICY commitment_bestaetigen_lesen ON "commitment" FOR SELECT TO reziproq_bestaetigen
  USING (visibility = 'shared');--> statement-breakpoint
CREATE POLICY commitment_bestaetigen ON "commitment" FOR UPDATE TO reziproq_bestaetigen
  USING (visibility = 'shared' AND status = 'open') WITH CHECK (visibility = 'shared');--> statement-breakpoint
CREATE POLICY audit_event_bestaetigen ON "audit_event" FOR INSERT TO reziproq_bestaetigen
  WITH CHECK (object_type = 'commitment' AND visibility = 'shared');--> statement-breakpoint

-- Fachzeit eines Links: Demo-Uhr seines Mandanten, sonst Echtzeit
CREATE FUNCTION app_bestaetigen_jetzt(p_org uuid) RETURNS timestamptz
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT coalesce(app_org_demo_now(p_org), now())
  $$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_jetzt(uuid) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_jetzt(uuid) FROM PUBLIC;--> statement-breakpoint

-- Was die Seite /b/<token> zeigen darf. status: open, used, expired (abgelaufen oder Beziehung
-- beendet). stage: code (Einmalcode fehlt), passkey (Code richtig, Passkey anlegen), login (Passkey
-- da, anmelden), ready (Sitzung gültig). Die Zusagen nur mit gültiger Sitzung (T2-BL1).
CREATE FUNCTION app_bestaetigen_lesen(p_token_hash text, p_session_hash text)
RETURNS TABLE (
  link_id uuid, org_id uuid, relationship_id uuid, status text, stage text, name text, email text,
  buyer text, supplier text, sender text, mail_sent_at timestamptz, expires_at timestamptz,
  used_at timestamptz, result text, challenge text, credentials jsonb, commitments jsonb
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
      CASE WHEN l.sitzung THEN
        (SELECT coalesce(jsonb_agg(jsonb_build_object('id', z.id, 'title', z.title, 'side', z.side,
            'ownerName', z.owner_name, 'dueOn', z.due_on, 'status', z.status,
            'confirmState', z.confirm_state) ORDER BY array_position(l.object_ids, z.id)), '[]'::jsonb)
          FROM commitment z
          WHERE z.id = ANY (l.object_ids) AND z.relationship_id = l.relationship_id
            AND z.visibility = 'shared')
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

-- Einmalcode setzen (E-K0-06): nur für offene Links ohne Passkey, höchstens einer je Minute,
-- 10 Minuten gültig, fünf Versuche. Die API schickt ihn danach über die Ausgangspost.
CREATE FUNCTION app_bestaetigen_code_setzen(p_token_hash text, p_code_hash text)
RETURNS TABLE (link_id uuid, org_id uuid, relationship_id uuid, name text, email text, buyer text)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= app_bestaetigen_jetzt(l.org_id) OR v_status = 'ended' THEN
    RAISE EXCEPTION 'confirm_expired';
  END IF;
  IF EXISTS (SELECT 1 FROM confirm_credential c WHERE c.link_id = l.id) THEN
    RAISE EXCEPTION 'confirm_passkey_exists';
  END IF;
  IF l.code_expires_at IS NOT NULL AND l.code_expires_at > now() + interval '9 minutes' THEN
    RAISE EXCEPTION 'confirm_code_wait';
  END IF;
  UPDATE confirm_link
  SET code_hash = p_code_hash, code_expires_at = now() + interval '10 minutes', code_attempts = 0
  WHERE id = l.id;
  RETURN QUERY
    SELECT l.id, l.org_id, l.relationship_id, l.name, l.email, b.name
    FROM relationship r JOIN organization b ON b.id = r.buyer_org_id
    WHERE r.id = l.relationship_id;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_code_setzen(text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_code_setzen(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_code_setzen(text, text) TO reziproq_api;--> statement-breakpoint

-- Code prüfen: ok (Challenge für den Passkey gesetzt, 5 Minuten), wrong, expired oder locked
-- (fünf Fehlversuche). Ein falscher Code zählt; deshalb keine Ausnahme, sondern ein Ergebnis.
CREATE FUNCTION app_bestaetigen_code_pruefen(p_token_hash text, p_code_hash text, p_challenge text)
RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= app_bestaetigen_jetzt(l.org_id) OR v_status = 'ended' THEN
    RAISE EXCEPTION 'confirm_expired';
  END IF;
  IF EXISTS (SELECT 1 FROM confirm_credential c WHERE c.link_id = l.id) THEN
    RAISE EXCEPTION 'confirm_passkey_exists';
  END IF;
  IF l.code_attempts >= 5 THEN RETURN 'locked'; END IF;
  IF l.code_hash IS NULL OR l.code_expires_at <= now() THEN RETURN 'expired'; END IF;
  IF l.code_hash <> p_code_hash THEN
    UPDATE confirm_link SET code_attempts = code_attempts + 1 WHERE id = l.id;
    RETURN CASE WHEN l.code_attempts + 1 >= 5 THEN 'locked' ELSE 'wrong' END;
  END IF;
  UPDATE confirm_link
  SET verified_at = app_bestaetigen_jetzt(l.org_id), code_hash = NULL, code_expires_at = NULL,
    code_attempts = 0, challenge = p_challenge, challenge_expires_at = now() + interval '5 minutes'
  WHERE id = l.id;
  RETURN 'ok';
END
$$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_code_pruefen(text, text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_code_pruefen(text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_code_pruefen(text, text, text) TO reziproq_api;--> statement-breakpoint

-- Passkey anlegen (E-K2-14): nur nach richtigem Code, mit der Challenge daraus, genau einer je
-- Link. Die API hat die Antwort des Geräts schon geprüft. Danach gilt eine Sitzung (30 Minuten).
CREATE FUNCTION app_bestaetigen_passkey_anlegen(p_token_hash text, p_challenge text,
  p_credential_id text, p_public_key text, p_counter bigint, p_transports jsonb, p_session_hash text)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= app_bestaetigen_jetzt(l.org_id) OR v_status = 'ended' THEN
    RAISE EXCEPTION 'confirm_expired';
  END IF;
  IF EXISTS (SELECT 1 FROM confirm_credential c WHERE c.link_id = l.id) THEN
    RAISE EXCEPTION 'confirm_passkey_exists';
  END IF;
  IF l.verified_at IS NULL OR l.challenge IS NULL OR l.challenge <> p_challenge
    OR l.challenge_expires_at <= now() THEN
    RAISE EXCEPTION 'confirm_challenge';
  END IF;
  INSERT INTO confirm_credential (org_id, relationship_id, link_id, credential_id, public_key,
    counter, transports)
  VALUES (l.org_id, l.relationship_id, l.id, p_credential_id, p_public_key, p_counter,
    coalesce(p_transports, '[]'::jsonb));
  UPDATE confirm_link
  SET challenge = NULL, challenge_expires_at = NULL, session_hash = p_session_hash,
    session_expires_at = now() + interval '30 minutes'
  WHERE id = l.id;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_passkey_anlegen(text, text, text, text, bigint, jsonb, text)
  OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_passkey_anlegen(text, text, text, text, bigint, jsonb, text)
  FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_passkey_anlegen(text, text, text, text, bigint, jsonb, text)
  TO reziproq_api;--> statement-breakpoint

-- Anmelden mit dem Passkey des Links: erst die Challenge (5 Minuten), dann mit geprüfter Antwort
-- die Sitzung (30 Minuten) und der neue Zähler des Passkeys.
CREATE FUNCTION app_bestaetigen_anmeldung(p_token_hash text, p_challenge text)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= app_bestaetigen_jetzt(l.org_id) OR v_status = 'ended' THEN
    RAISE EXCEPTION 'confirm_expired';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM confirm_credential c WHERE c.link_id = l.id) THEN
    RAISE EXCEPTION 'confirm_no_passkey';
  END IF;
  UPDATE confirm_link
  SET challenge = p_challenge, challenge_expires_at = now() + interval '5 minutes'
  WHERE id = l.id;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_anmeldung(text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_anmeldung(text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_anmeldung(text, text) TO reziproq_api;--> statement-breakpoint

CREATE FUNCTION app_bestaetigen_anmelden(p_token_hash text, p_challenge text,
  p_credential_id text, p_counter bigint, p_session_hash text)
RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  l confirm_link%ROWTYPE;
  v_status text;
BEGIN
  SELECT * INTO l FROM confirm_link k WHERE k.token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_not_found'; END IF;
  SELECT r.status INTO v_status FROM relationship r WHERE r.id = l.relationship_id;
  IF l.used_at IS NOT NULL THEN RAISE EXCEPTION 'confirm_used'; END IF;
  IF l.expires_at <= app_bestaetigen_jetzt(l.org_id) OR v_status = 'ended' THEN
    RAISE EXCEPTION 'confirm_expired';
  END IF;
  IF l.challenge IS NULL OR l.challenge <> p_challenge OR l.challenge_expires_at <= now() THEN
    RAISE EXCEPTION 'confirm_challenge';
  END IF;
  UPDATE confirm_credential SET counter = p_counter
  WHERE link_id = l.id AND credential_id = p_credential_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'confirm_no_passkey'; END IF;
  UPDATE confirm_link
  SET challenge = NULL, challenge_expires_at = NULL, session_hash = p_session_hash,
    session_expires_at = now() + interval '30 minutes'
  WHERE id = l.id;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_bestaetigen_anmelden(text, text, text, bigint, text)
  OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_anmelden(text, text, text, bigint, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_anmelden(text, text, text, bigint, text) TO reziproq_api;--> statement-breakpoint

-- Bestätigen oder „Etwas stimmt nicht“ (BL-01 Regeln 3 und 6): nur mit gültiger Sitzung, einmal.
-- Bestätigt werden genau die Zusagen des Links, die geteilt, offen und von der Käuferseite
-- bestätigt sind; je Zusage ein Eintrag im geteilten Verlauf, im Namen der Person beim Lieferanten.
-- Eine Ablehnung braucht einen Grund; die Zusagen bleiben, wie sie sind.
CREATE FUNCTION app_bestaetigen_abschliessen(p_token_hash text, p_session_hash text,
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
ALTER FUNCTION app_bestaetigen_abschliessen(text, text, text, text) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_bestaetigen_abschliessen(text, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_bestaetigen_abschliessen(text, text, text, text) TO reziproq_api;
