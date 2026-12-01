-- Custom SQL migration file, put your code below! ---- WK-01, E-K4-8 (K4-a.2): Der Lieferant sieht nie Beträge, Rechenwege oder Spannen des Käufers, auch
-- nicht nach vereinbarter Teilung (T4-17, E-K0-31). Die Teilungsregel (PNL-07) bleibt als Anteil und
-- Text ohne Zahl; die berechnete Wirkung ist immer intern.
CREATE OR REPLACE FUNCTION app_initiative_value_visibility(p_initiative_id uuid) RETURNS text
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT 'internal'::text
  $$;--> statement-breakpoint
-- app_initiative_share_confirm: letzte Fassung aus 0131_k1a_uhr.sql, ohne die Freigabe der Beträge
CREATE OR REPLACE FUNCTION app_initiative_share_confirm(p_share_id uuid, p_name text) RETURNS void
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_relationship uuid;
  v_initiative uuid;
BEGIN
  SELECT s.relationship_id, s.initiative_id INTO v_relationship, v_initiative
  FROM initiative_share s WHERE s.id = p_share_id AND s.visibility = 'shared';
  IF v_relationship IS NULL OR NOT app_is_relationship_supplier(v_relationship) THEN
    RAISE EXCEPTION 'share_not_found';
  END IF;
  IF length(trim(coalesce(p_name, ''))) = 0 THEN
    RAISE EXCEPTION 'name_required';
  END IF;
  UPDATE initiative_share SET supplier_confirmed_by_name = p_name, agreed_at = app_now()
  WHERE id = p_share_id;
END
$$;--> statement-breakpoint
UPDATE initiative_value SET visibility = 'internal' WHERE visibility <> 'internal';
