-- K4-f.5 (E-K4-36, DM-01 „Stand laden“): Die Regie speichert einen Stand, den sie aus genau den
-- Schritten eines Drehbuchs erzeugt hat, als Schnappschuss der Organisationen der Demo der Sitzung.
-- Nur bekannte Stände (K4 „21.12.“), nur im Demo-Mandanten. Der Stand trägt als seed_version die
-- Version des Stands „start“, aus dem er entstand: Spielt pnpm demo:hollmann einen anderen Seed ein,
-- passt sie nicht mehr, und der Stand entsteht beim nächsten Laden neu.
CREATE FUNCTION app_demo_stand_speichern(p_key text) RETURNS uuid
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_org uuid := nullif(current_setting('app.org_id', true), '')::uuid;
  v_start text;
  v_snap uuid;
BEGIN
  IF p_key NOT IN ('k4_2112') THEN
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
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_demo_stand_speichern(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_demo_stand_speichern(text) TO reziproq_app;--> statement-breakpoint

-- Gibt es den Stand für die Demo der Sitzung, und entstand er aus dem heutigen Stand „start“?
CREATE FUNCTION app_demo_stand_gueltig(p_key text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM demo_snapshot s
      JOIN demo_snapshot b ON b.key = 'start' AND b.org_id IN (SELECT app_demo_orgs())
      WHERE s.key = p_key AND s.org_id IN (SELECT app_demo_orgs())
        AND s.seed_version = b.seed_version)
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_demo_stand_gueltig(text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_demo_stand_gueltig(text) TO reziproq_app;
