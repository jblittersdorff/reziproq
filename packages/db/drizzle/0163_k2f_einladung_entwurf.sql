-- K2-f.4 (AK-01, E-K2-47 bis E-K2-50): Einladung als Entwurf, vorgeschlagene Rolle, Erinnerung.
ALTER TABLE "ai_draft" DROP CONSTRAINT "ai_draft_kind";--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "team_role_suggested" text;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "reminder_token_hash" text;--> statement-breakpoint
ALTER TABLE "invitation" ADD COLUMN "reminded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_reminder_token_hash" UNIQUE("reminder_token_hash");--> statement-breakpoint
ALTER TABLE "ai_draft" ADD CONSTRAINT "ai_draft_kind" CHECK ("ai_draft"."kind" in ('deviation_explanation', 'feedback_themes', 'plan_summary', 'pre_read', 'market_analysis', 'data_request', 'qbr_topics', 'qbr_risks', 'qbr_open_points', 'hint_explanation', 'brief_situation', 'brief_goals', 'brief_agenda', 'brief_internal_questions', 'brief_supplier_questions', 'brief_expected_questions', 'brief_risks', 'brief_open_points', 'capture_commitment', 'capture_action', 'capture_decision', 'capture_question', 'capture_commitment_change', 'capture_goal_check', 'mail_summary', 'agent_result', 'share_request', 'binding_request', 'commitment_from_mail', 'rating_prefill', 'segment_proposal', 'round_proposal', 'feedback_wave', 'rules_share', 'invitation'));--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_team_role_suggested" CHECK ("invitation"."team_role_suggested" IS NULL OR "invitation"."team_role_suggested" in ('sro', 'sponsor', 'member'));--> statement-breakpoint
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_reminder_token_hash_form" CHECK ("invitation"."reminder_token_hash" IS NULL OR "invitation"."reminder_token_hash" ~ '^[0-9a-f]{64}$');--> statement-breakpoint

-- K2-f.4 (AK-01, LP-01, E-K2-49, E-K2-50): Einladung lesen und annehmen über den ersten Link oder
-- den Link der Erinnerung. Ob sie abgelaufen ist, sagt die Fachzeit der einladenden Organisation
-- (in der Demo ihre Uhr, sonst Echtzeit), wie bei den Bestätigungslinks (BL-01). Dazu nennt die
-- Seite, wer einlädt, die vorgeschlagene Rolle und bis wann der Link gilt.
DROP FUNCTION app_einladung_lesen(text);--> statement-breakpoint
CREATE FUNCTION app_einladung_lesen(p_token_hash text)
RETURNS TABLE (
  status text, customer text, sro text, supplier text, supplier_org_id uuid,
  zitadel_org_id text, email text, expires_at timestamptz, kam_taken boolean,
  inviter text, team_role_suggested text
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT
      CASE
        WHEN i.accepted_at IS NOT NULL THEN 'used'
        WHEN i.revoked_at IS NOT NULL OR r.status = 'ended' THEN 'revoked'
        WHEN i.expires_at <= coalesce(app_org_demo_now(i.org_id), now()) THEN 'expired'
        ELSE 'open'
      END,
      b.name,
      (SELECT u.name FROM relationship_member m JOIN app_user u ON u.id = m.user_id
        WHERE m.relationship_id = r.id AND m.org_id = r.buyer_org_id AND m.team_role = 'sro'),
      s.name, s.id, s.zitadel_org_id, i.email, i.expires_at,
      EXISTS (SELECT 1 FROM relationship_member m
        WHERE m.relationship_id = r.id AND m.org_id = r.supplier_org_id AND m.team_role = 'sro'),
      (SELECT u.name FROM app_user u WHERE u.id = i.invited_by),
      i.team_role_suggested
    FROM invitation i
    JOIN relationship r ON r.id = i.relationship_id
    JOIN organization b ON b.id = r.buyer_org_id
    JOIN organization s ON s.id = r.supplier_org_id
    WHERE i.token_hash = p_token_hash OR i.reminder_token_hash = p_token_hash
  $$;--> statement-breakpoint
ALTER FUNCTION app_einladung_lesen(text) OWNER TO reziproq_einladung;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_einladung_lesen(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_einladung_lesen(text) TO reziproq_api;--> statement-breakpoint

CREATE OR REPLACE FUNCTION app_einladung_annehmen(
  p_token_hash text, p_user_id text, p_name text, p_given_name text, p_email text,
  p_zitadel_org_id text, p_team_role text, p_locale text
) RETURNS TABLE (org_role text, relationship_id uuid)
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
#variable_conflict use_column
DECLARE
  inv invitation%ROWTYPE;
  rel relationship%ROWTYPE;
  supplier organization%ROWTYPE;
  existing app_user%ROWTYPE;
  v_role text;
  v_event uuid;
BEGIN
  IF p_team_role IS NULL OR p_team_role NOT IN ('sro', 'sponsor', 'member') THEN
    RAISE EXCEPTION 'invitation_team_role';
  END IF;
  SELECT * INTO inv FROM invitation i
    WHERE i.token_hash = p_token_hash OR i.reminder_token_hash = p_token_hash FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_not_found'; END IF;
  SELECT * INTO rel FROM relationship r WHERE r.id = inv.relationship_id FOR UPDATE;
  -- Eine beendete Beziehung ist für diese Rolle nicht sperrbar und fehlt hier.
  IF NOT FOUND THEN RAISE EXCEPTION 'invitation_unavailable'; END IF;
  IF inv.accepted_at IS NOT NULL OR inv.revoked_at IS NOT NULL OR inv.expires_at <= coalesce(app_org_demo_now(inv.org_id), now())
    OR rel.status = 'ended' THEN
    RAISE EXCEPTION 'invitation_unavailable';
  END IF;

  -- Sperrt die Lieferantenorganisation: Zwei gleichzeitige Annahmen machen nicht beide zum Admin.
  SELECT * INTO supplier FROM organization o WHERE o.id = rel.supplier_org_id FOR UPDATE;
  IF supplier.zitadel_org_id IS NULL THEN
    UPDATE organization SET zitadel_org_id = p_zitadel_org_id WHERE id = supplier.id;
  ELSIF supplier.zitadel_org_id <> p_zitadel_org_id THEN
    RAISE EXCEPTION 'invitation_zitadel_mismatch';
  END IF;

  SELECT * INTO existing FROM app_user u WHERE u.id = p_user_id FOR UPDATE;
  IF FOUND THEN
    IF existing.organization_id IS NOT NULL AND existing.organization_id <> supplier.id THEN
      RAISE EXCEPTION 'invitation_user_other_org';
    END IF;
    v_role := CASE
      WHEN existing.organization_id = supplier.id THEN existing.org_role
      WHEN NOT EXISTS (SELECT 1 FROM app_user u WHERE u.organization_id = supplier.id) THEN 'admin'
      ELSE inv.role
    END;
    UPDATE app_user SET
      name = p_name, organization_id = supplier.id, org_role = v_role,
      roles_imported_at = coalesce(roles_imported_at, now()), updated_at = now()
    WHERE id = p_user_id;
  ELSE
    v_role := CASE
      WHEN EXISTS (SELECT 1 FROM app_user u WHERE u.organization_id = supplier.id) THEN inv.role
      ELSE 'admin'
    END;
    -- roles_imported_at gesetzt: Der erste Login übernimmt keine Rollen aus dem Token.
    INSERT INTO app_user (id, name, given_name, email, organization_id, org_role, roles_imported_at, locale)
    VALUES (p_user_id, p_name, p_given_name, p_email, supplier.id, v_role, now(), p_locale);
  END IF;

  IF p_team_role = 'sro' AND EXISTS (
    SELECT 1 FROM relationship_member m
    WHERE m.relationship_id = rel.id AND m.org_id = supplier.id AND m.team_role = 'sro'
      AND m.user_id <> p_user_id
  ) THEN
    RAISE EXCEPTION 'invitation_kam_taken';
  END IF;
  INSERT INTO relationship_member (relationship_id, org_id, user_id, team_role)
  VALUES (rel.id, supplier.id, p_user_id, p_team_role)
  ON CONFLICT (relationship_id, org_id, user_id) DO UPDATE SET team_role = excluded.team_role;

  IF rel.status = 'draft' THEN
    UPDATE relationship SET status = 'active' WHERE id = rel.id;
    -- ID vorab, damit die Rolle den Verlauf nicht lesen muss (kein RETURNING).
    v_event := uuidv7();
    INSERT INTO audit_event (
      id, actor_user_id, actor_name, owner_org_id, visibility, relationship_id,
      object_type, object_id, action, changes
    )
    VALUES (
      v_event, p_user_id, p_name, supplier.id, 'shared', rel.id, 'relationship', rel.id::text, 'updated',
      jsonb_build_object('status', jsonb_build_object('from', 'draft', 'to', 'active'))
    );
    INSERT INTO outbox_event (event_type, object_type, object_id, audit_event_id, org_id)
    VALUES ('relationship.updated', 'relationship', rel.id::text, v_event, supplier.id);
  END IF;

  UPDATE invitation SET accepted_at = coalesce(app_org_demo_now(inv.org_id), now()), accepted_user_id = p_user_id WHERE id = inv.id;
  RETURN QUERY SELECT v_role, rel.id;
END
$$;--> statement-breakpoint
