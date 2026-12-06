-- K8-g (DM-01 Drehbuch K8): Stand „nach Runde 2“ (Anteile B entschieden, Angebote Mehrlagen da,
-- Verhandlung mit Saar nach zwei Runden, Angebot von Saar bestätigt). Wie die übrigen Stände
-- entsteht er beim ersten Laden aus den Schritten und kommt danach als Schnappschuss zurück.
CREATE OR REPLACE FUNCTION app_demo_stand_speichern(p_key text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_org uuid := nullif(current_setting('app.org_id', true), '')::uuid;
  v_start text;
  v_snap uuid;
BEGIN
  IF p_key NOT IN ('k4_2112', 'k5_vor5', 'k6_freigabe', 'k8_runde2') THEN
    RAISE EXCEPTION 'Stand % ist unbekannt', p_key USING ERRCODE = '22023';
  END IF;
  IF v_org IS NULL OR NOT EXISTS (SELECT 1 FROM organization o WHERE o.id = v_org AND o.is_demo) THEN
    RAISE EXCEPTION 'Stände gibt es nur im Demo-Mandanten' USING ERRCODE = '42501';
  END IF;
  SELECT s.seed_version INTO v_start FROM demo_snapshot s
  WHERE s.key = 'start' AND s.org_id IN (SELECT app_demo_orgs_von(v_org))
  ORDER BY s.created_at DESC LIMIT 1;
  IF v_start IS NULL THEN
    RAISE EXCEPTION 'Stand start fehlt' USING ERRCODE = 'P0002';
  END IF;
  v_snap := app_demo_schnappschuss(v_org, p_key);
  UPDATE demo_snapshot SET seed_version = v_start WHERE id = v_snap;
  RETURN v_snap;
END
$$;
