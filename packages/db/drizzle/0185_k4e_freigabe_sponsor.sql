-- GP-01 (K4-e.2a, E-K4-27): Freigabe nach GP-01. Der Plan merkt sich, wann der SRO ihn zur Freigabe
-- gegeben hat (Frist des Sponsors). Mit Sponsor gibt der SRO die Version zur internen
-- Freigabe; der Sponsor gibt frei (dann der Lieferant) oder gibt sie mit Grund zurück. Deshalb darf
-- jetzt auch die Seite des Käufers eine Version in Prüfung in den Entwurf zurückgeben; wer das darf,
-- prüft der Dienst (Sponsor). Alle übrigen Übergänge bleiben wie in Migration 0048.
ALTER TABLE "jbp" ADD COLUMN "review_requested_at" timestamp with time zone;--> statement-breakpoint
GRANT UPDATE ("review_requested_at") ON "jbp" TO reziproq_jbp_freigabe;--> statement-breakpoint
CREATE OR REPLACE FUNCTION app_jbp_transition(p_jbp_id uuid, p_to text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_relationship uuid;
  v_status text;
  v_version integer;
  v_buyer boolean;
BEGIN
  SELECT relationship_id, status, version INTO v_relationship, v_status, v_version
  FROM jbp WHERE id = p_jbp_id AND visibility = 'shared';
  IF v_relationship IS NULL OR NOT app_is_relationship_party(v_relationship) THEN
    RAISE EXCEPTION 'jbp_not_found';
  END IF;
  v_buyer := app_is_relationship_buyer(v_relationship);
  IF p_to = 'in_review' AND v_status = 'draft' AND v_buyer THEN
    UPDATE jbp SET status = 'in_review', review_requested_at = app_now() WHERE id = p_jbp_id;
  ELSIF p_to = 'draft' AND v_status = 'in_review' THEN
    UPDATE jbp SET status = 'draft' WHERE id = p_jbp_id;
  ELSIF p_to = 'approved' AND v_status = 'in_review' AND NOT v_buyer
    AND EXISTS (SELECT 1 FROM jbp_approval a WHERE a.jbp_id = p_jbp_id AND a.version = v_version
      AND a.side = 'buyer' AND a.decision = 'approved')
    AND EXISTS (SELECT 1 FROM jbp_approval a WHERE a.jbp_id = p_jbp_id AND a.version = v_version
      AND a.side = 'supplier' AND a.decision = 'approved') THEN
    UPDATE jbp SET status = 'approved' WHERE id = p_jbp_id;
  ELSIF p_to = 'new_version' AND v_status = 'approved' THEN
    UPDATE jbp SET status = 'draft', version = v_version + 1 WHERE id = p_jbp_id;
  ELSE
    RAISE EXCEPTION 'jbp_transition_not_allowed';
  END IF;
END
$$;
