CREATE TABLE "value_deferral" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"initiative_id" uuid NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"reason" text NOT NULL,
	"deferred_by" text NOT NULL,
	"deferred_by_name" text NOT NULL,
	"deferred_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	CONSTRAINT "value_deferral_grund" CHECK (length(trim("value_deferral"."reason")) between 1 and 1000),
	CONSTRAINT "value_deferral_zeitraum" CHECK ("value_deferral"."period_from" <= "value_deferral"."period_to")
);
--> statement-breakpoint
ALTER TABLE "confirm_link" DROP CONSTRAINT "confirm_link_purpose";--> statement-breakpoint
ALTER TABLE "org_setting" DROP CONSTRAINT "org_setting_key";--> statement-breakpoint
ALTER TABLE "value_deferral" ADD CONSTRAINT "value_deferral_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_deferral" ADD CONSTRAINT "value_deferral_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "value_deferral_initiative" ON "value_deferral" USING btree ("initiative_id");--> statement-breakpoint
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_purpose" CHECK ("confirm_link"."purpose" in ('commitment', 'contribution', 'value_confirmation'));--> statement-breakpoint
ALTER TABLE "org_setting" ADD CONSTRAINT "org_setting_key" CHECK ("org_setting"."key" in ('action_reminder_days', 'fiscal_year_start_month', 'hint_max_focus_per_sro',
        'category_label_singular', 'category_label_plural', 'goal_ebit_year',
        'ai_public_research', 'ai_source_kinds', 'ai_budget_month_cents', 'ai_budget_run_cents',
        'ai_max_steps', 'ai_custom_agent_roles', 'ai_custom_agent_approval',
        'ai_agent_budget_overrides', 'ai_value_finder_segments', 'ai_value_assumptions', 'hint_rules', 'hint_thresholds', 'brief_lead_days', 'notify_teams_app', 'notify_mail', 'transcripts_enabled',
        'works_agreement_confirmed_at', 'works_agreement_confirmed_by', 'works_agreement_file_key',
        'transcript_retention_days', 'teams_transcript_mode', 'invite_notice_text', 'award_eligibility', 'category_approval', 'ai_workers', 'controlling_contact'));--> statement-breakpoint

-- WK-01, E-K4-12 bis E-K4-15 (K4-c.1): Mappe „Wirkung freigeben“. An das Controlling geben ist eine
-- Anfrage (initiative_validation, PNL-06); die Engine setzt die Monate darauf freigegeben, mit der
-- Bestätigung bestätigt. Zurückstellen hält die Monate in Prüfung (value_deferral, käuferprivat).
SELECT app_apply_layer('value_deferral', 'buyer_private');--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_value_book_rows(p_initiative_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_relationship uuid;
  v_buyer uuid;
  v_lever text;
  v_template integer;
  v_type text;
  v_version integer;
  v_baseline jsonb;
  v_count integer;
BEGIN
  SELECT i.relationship_id, r.buyer_org_id INTO v_relationship, v_buyer
  FROM initiative i JOIN relationship r ON r.id = i.relationship_id
  WHERE i.id = p_initiative_id;
  IF v_relationship IS NULL THEN
    RAISE EXCEPTION 'initiative_not_found';
  END IF;
  SELECT lever, lever_template_version, effect_type INTO v_lever, v_template, v_type
  FROM initiative_impact WHERE initiative_id = p_initiative_id ORDER BY updated_at DESC LIMIT 1;
  SELECT version, inputs INTO v_version, v_baseline
  FROM initiative_baseline WHERE initiative_id = p_initiative_id ORDER BY version DESC LIMIT 1;
  IF v_lever IS NULL OR v_version IS NULL OR v_type NOT IN ('ebit', 'cost_avoidance', 'cash') THEN
    DELETE FROM value_booking WHERE initiative_id = p_initiative_id AND state = 'gebucht';
    RETURN 0;
  END IF;
  DELETE FROM value_booking b
  WHERE b.initiative_id = p_initiative_id AND b.state = 'gebucht'
    AND NOT EXISTS (SELECT 1 FROM initiative_input_month m WHERE m.initiative_id = p_initiative_id
      AND m.kind = 'actual' AND m.month = b.month);
  WITH latest AS (
    SELECT DISTINCT ON (month) month, inputs
    FROM initiative_input_month
    WHERE initiative_id = p_initiative_id AND kind = 'actual'
    ORDER BY month, entered_at DESC, id DESC
  ), months AS (
    SELECT l.month, l.inputs,
      app_lever_amount(v_lever, v_template, v_baseline, l.inputs) AS cents,
      (SELECT c.closed_at FROM value_period_close c WHERE c.org_id = v_buyer AND c.month = l.month)
        AS closed_at,
      (SELECT f.id FROM initiative_validation f WHERE f.initiative_id = p_initiative_id
        AND f.status = 'approved' AND l.month BETWEEN f.period_from AND f.period_to
        ORDER BY f.decided_at DESC, f.id DESC LIMIT 1) AS approval
    FROM latest l
  )
  INSERT INTO value_booking (relationship_id, initiative_id, month, value_type, value_cents, currency,
    state, lever, lever_template_version, baseline_version, inputs, closed_at, released_by,
    released_by_name, released_at, confirmed_by, confirmed_by_name, confirmed_at)
  SELECT v_relationship, p_initiative_id, m.month, v_type,
    coalesce(
      CASE WHEN m.approval IS NOT NULL THEN (SELECT v.value_cents FROM initiative_value v
        WHERE v.initiative_id = p_initiative_id AND v.month = m.month AND v.kind = 'actual'
        ORDER BY v.computed_at DESC LIMIT 1) END,
      m.cents),
    'EUR',
    CASE WHEN m.approval IS NOT NULL THEN 'bestaetigt'
      WHEN m.closed_at IS NOT NULL THEN 'in_pruefung' ELSE 'gebucht' END,
    v_lever, v_template, v_version, m.inputs,
    CASE WHEN m.approval IS NOT NULL THEN f.decided_at ELSE m.closed_at END,
    f.requested_by, f.requested_by_name, f.requested_at,
    f.decided_by, f.decided_by_name, f.decided_at
  FROM months m
  LEFT JOIN initiative_validation f ON f.id = m.approval
  WHERE m.cents IS NOT NULL
  ON CONFLICT (initiative_id, month) DO UPDATE SET
    value_type = excluded.value_type, value_cents = excluded.value_cents,
    currency = excluded.currency, state = excluded.state, lever = excluded.lever,
    lever_template_version = excluded.lever_template_version,
    baseline_version = excluded.baseline_version, inputs = excluded.inputs,
    closed_at = excluded.closed_at, released_by = excluded.released_by,
    released_by_name = excluded.released_by_name, released_at = excluded.released_at,
    confirmed_by = excluded.confirmed_by, confirmed_by_name = excluded.confirmed_by_name,
    confirmed_at = excluded.confirmed_at, booked_at = app_now()
  WHERE value_booking.state = 'gebucht'
    AND (value_booking.value_cents, value_booking.state, value_booking.baseline_version,
      value_booking.inputs) IS DISTINCT FROM
      (excluded.value_cents, excluded.state, excluded.baseline_version, excluded.inputs);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  -- Brücke: Eine Freigabe des Controllings aus dem Bestand bestätigt auch feste Monate
  UPDATE value_booking b SET state = 'bestaetigt',
    closed_at = coalesce(b.closed_at, f.decided_at),
    released_by = coalesce(b.released_by, f.requested_by),
    released_by_name = coalesce(b.released_by_name, f.requested_by_name),
    released_at = coalesce(b.released_at, f.requested_at),
    confirmed_by = f.decided_by, confirmed_by_name = f.decided_by_name, confirmed_at = f.decided_at
  FROM initiative_validation f
  WHERE b.initiative_id = p_initiative_id AND b.state IN ('in_pruefung', 'freigegeben')
    AND f.initiative_id = p_initiative_id AND f.status = 'approved'
    AND b.month BETWEEN f.period_from AND f.period_to;
  -- K4-c.1: An das Controlling gegeben (Anfrage offen): freigegeben, mit der Person, die freigab
  UPDATE value_booking b SET state = 'freigegeben',
    released_by = f.requested_by, released_by_name = f.requested_by_name,
    released_at = f.requested_at
  FROM initiative_validation f
  WHERE b.initiative_id = p_initiative_id AND b.state = 'in_pruefung'
    AND f.initiative_id = p_initiative_id AND f.status = 'requested'
    AND b.month BETWEEN f.period_from AND f.period_to;
  -- Zurückgewiesen oder ohne offene Anfrage: wieder in Prüfung (E-K4-13, BL-01 Regel 6)
  UPDATE value_booking b SET state = 'in_pruefung',
    released_by = NULL, released_by_name = NULL, released_at = NULL
  WHERE b.initiative_id = p_initiative_id AND b.state = 'freigegeben'
    AND NOT EXISTS (SELECT 1 FROM initiative_validation f
      WHERE f.initiative_id = p_initiative_id AND f.status IN ('requested', 'approved')
        AND b.month BETWEEN f.period_from AND f.period_to);
  RETURN v_count;
END
$$;--> statement-breakpoint

-- BL-01, E-K4-1 (K4-c.4): der Link des Controllings. Er nennt die Anfrage (object_ids); lesen und
-- entscheiden tut die API im Mandanten der Käuferseite, nachdem die Sitzung des Links geprüft ist.
DROP FUNCTION app_bestaetigen_lesen(text, text);--> statement-breakpoint
CREATE FUNCTION app_bestaetigen_lesen(p_token_hash text, p_session_hash text)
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
      CASE WHEN l.sitzung AND l.purpose = 'value_confirmation' THEN to_jsonb(l.object_ids) END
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

-- Link des Controllings abschließen: nur mit gültiger Sitzung, einmal; die Entscheidung selbst trifft
-- die API in derselben Anfrage (bestätigt oder „Etwas stimmt nicht“ mit Grund)
CREATE FUNCTION app_wert_link_abschliessen(p_token_hash text, p_session_hash text, p_result text,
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
  IF l.purpose <> 'value_confirmation' THEN RAISE EXCEPTION 'confirm_result_invalid'; END IF;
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
