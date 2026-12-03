-- K5-a.3 (LP-01): Gehört die Beziehung der Organisation der Sitzung, als Käufer oder als Lieferant?
-- Für die Prüfung des Gateways, ob ein Lauf den Kontext genau einer eigenen Beziehung hat. Liefert
-- nur ja oder nein, keine Daten; die Daten der Beziehung sieht der Lieferant weiter nur im Kontext
-- des Kunden (app_is_relationship_supplier, PLT-04).
CREATE FUNCTION app_is_own_relationship(p_relationship_id uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM relationship r
      WHERE r.id = p_relationship_id
        AND app_current_organization_id() IN (r.buyer_org_id, r.supplier_org_id)
    )
  $$;--> statement-breakpoint
REVOKE ALL ON FUNCTION app_is_own_relationship(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_is_own_relationship(uuid) TO reziproq_app;
