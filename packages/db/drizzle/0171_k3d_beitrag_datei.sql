-- K3-d.2 (BE-01, DK-01, E-K3-22, E-K3-26): Dateien als Beitrag.
-- 1. Beitrag per Link (BL-01): Rechte für Unterlagen aus „Beitrag senden“ (Funktion in 0172).
-- 2. Lieferant mit Konto (E-K3-26): Eine geteilte Unterlage des Lieferanten, die einem Punkt
--    zugeordnet ist, setzt seinen Beitrag zu diesem Punkt auf „liegt vor“ mit der Datei als
--    Fundstelle. Ein gefundener Beitrag wird so ersetzt (E-K3-5), ein beantworteter nicht.
GRANT SELECT ("id", "relationship_id", "owner_org_id", "visibility", "meeting_id",
  "agenda_item_id", "title", "uploaded_by_name", "uploaded_by_side")
  ON "document" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT INSERT ON "document", "document_page" TO reziproq_bestaetigen;--> statement-breakpoint
GRANT UPDATE ("found_ref", "found_at", "person_name") ON "contribution"
  TO reziproq_bestaetigen;--> statement-breakpoint
CREATE POLICY document_bestaetigen_lesen ON "document" FOR SELECT TO reziproq_bestaetigen
  USING (visibility = 'shared');--> statement-breakpoint
CREATE POLICY document_bestaetigen ON "document" FOR INSERT TO reziproq_bestaetigen
  WITH CHECK (visibility = 'shared' AND uploaded_by_side = 'supplier');--> statement-breakpoint
CREATE POLICY document_page_bestaetigen ON "document_page" FOR INSERT TO reziproq_bestaetigen
  WITH CHECK (visibility = 'shared');--> statement-breakpoint
-- Ersetzen nur gefundener Beiträge des Lieferanten (ohne Antwort aus einem Link)
CREATE POLICY contribution_bestaetigen_unterlage ON "contribution" FOR UPDATE
  TO reziproq_bestaetigen
  USING (visibility = 'shared' AND side = 'supplier' AND status = 'liegt_vor' AND answer IS NULL)
  WITH CHECK (visibility = 'shared');--> statement-breakpoint

-- E-K3-26: Unterlage des Lieferanten (eigene Session) setzt seinen Beitrag zum Punkt auf „liegt vor“
CREATE FUNCTION app_beitrag_unterlage(p_document uuid) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  d record;
  v_buyer uuid;
  v_now timestamptz;
  v_id uuid;
BEGIN
  SELECT x.id, x.relationship_id, x.owner_org_id, x.agenda_item_id, x.title, x.uploaded_by_name
  INTO d FROM document x
  WHERE x.id = p_document AND x.visibility = 'shared' AND x.uploaded_by_side = 'supplier'
    AND x.owner_org_id = app_current_organization_id();
  IF NOT FOUND OR d.agenda_item_id IS NULL THEN RETURN NULL; END IF;
  SELECT r.buyer_org_id INTO v_buyer FROM relationship r
  WHERE r.id = d.relationship_id AND r.supplier_org_id = d.owner_org_id AND r.status <> 'ended';
  IF NOT FOUND THEN RETURN NULL; END IF;
  v_now := app_bestaetigen_jetzt(v_buyer);
  UPDATE contribution c
  SET status = 'liegt_vor', answered_at = v_now, person_name = d.uploaded_by_name,
    found_ref = jsonb_build_object('objectType', 'document', 'objectId', d.id::text,
      'title', left(d.title, 160) || ' von ' || d.uploaded_by_name),
    found_at = (v_now AT TIME ZONE 'Europe/Berlin')::date
  WHERE c.agenda_item_id = d.agenda_item_id AND c.side = 'supplier' AND c.visibility = 'shared'
    AND (c.status IN ('angefragt', 'fehlt') OR (c.status = 'liegt_vor' AND c.answer IS NULL))
  RETURNING c.id INTO v_id;
  IF v_id IS NOT NULL THEN
    INSERT INTO audit_event (occurred_at, actor_user_id, actor_name, owner_org_id, visibility,
      relationship_id, object_type, object_id, action, changes)
    VALUES (v_now, coalesce(app_current_user_id(), 'unbekannt'), d.uploaded_by_name,
      d.owner_org_id, 'shared', d.relationship_id, 'contribution', v_id::text, 'updated',
      jsonb_build_object('found_ref', jsonb_build_object('from', null, 'to', d.id::text)));
  END IF;
  RETURN v_id;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_beitrag_unterlage(uuid) OWNER TO reziproq_bestaetigen;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_beitrag_unterlage(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_beitrag_unterlage(uuid) TO reziproq_app;
