CREATE TABLE "value_booking" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"relationship_id" uuid NOT NULL,
	"initiative_id" uuid NOT NULL,
	"month" date NOT NULL,
	"value_type" text NOT NULL,
	"value_cents" bigint NOT NULL,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"state" text DEFAULT 'gebucht' NOT NULL,
	"lever" text NOT NULL,
	"lever_template_version" integer NOT NULL,
	"baseline_version" integer NOT NULL,
	"inputs" jsonb NOT NULL,
	"booked_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"closed_at" timestamp with time zone,
	"released_by" text,
	"released_by_name" text,
	"released_at" timestamp with time zone,
	"confirmed_by" text,
	"confirmed_by_name" text,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "value_booking_monat" UNIQUE("initiative_id","month"),
	CONSTRAINT "value_booking_erster" CHECK (extract(day from "value_booking"."month") = 1),
	CONSTRAINT "value_booking_state" CHECK ("value_booking"."state" in ('gebucht', 'in_pruefung', 'freigegeben', 'bestaetigt')),
	CONSTRAINT "value_booking_art" CHECK ("value_booking"."value_type" in ('ebit', 'cost_avoidance', 'cash')),
	CONSTRAINT "value_booking_waehrung" CHECK ("value_booking"."currency" ~ '^[A-Z]{3}$'),
	CONSTRAINT "value_booking_folge" CHECK (("value_booking"."state" = 'gebucht') = ("value_booking"."closed_at" is null)
        and ("value_booking"."state" in ('freigegeben', 'bestaetigt')) = ("value_booking"."released_at" is not null)
        and ("value_booking"."state" = 'bestaetigt') = ("value_booking"."confirmed_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "value_period_close" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"org_id" uuid NOT NULL,
	"month" date NOT NULL,
	"source" text NOT NULL,
	"closed_at" timestamp with time zone DEFAULT app_now() NOT NULL,
	"closed_by" text NOT NULL,
	"closed_by_name" text NOT NULL,
	CONSTRAINT "value_period_close_monat" UNIQUE("org_id","month"),
	CONSTRAINT "value_period_close_erster" CHECK (extract(day from "value_period_close"."month") = 1),
	CONSTRAINT "value_period_close_quelle" CHECK ("value_period_close"."source" in ('erp_import', 'hand'))
);
--> statement-breakpoint
ALTER TABLE "value_booking" ADD CONSTRAINT "value_booking_relationship_id_relationship_id_fk" FOREIGN KEY ("relationship_id") REFERENCES "public"."relationship"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_booking" ADD CONSTRAINT "value_booking_initiative_id_initiative_id_fk" FOREIGN KEY ("initiative_id") REFERENCES "public"."initiative"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_period_close" ADD CONSTRAINT "value_period_close_org_id_organization_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "value_booking_beziehung" ON "value_booking" USING btree ("relationship_id","month");--> statement-breakpoint

-- WK-01, E-K4-6, E-K4-7 (K4-a.1): Buchungen der Wert-Engine und Monatsabschluss. Käuferprivat; nur die
-- Rechnung schreibt (wie initiative_value, PNL-05).
SELECT app_apply_layer('value_booking', 'buyer_private');--> statement-breakpoint
SELECT app_apply_layer('value_period_close', 'org_private');--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "value_booking" FROM reziproq_app;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE ON "value_period_close" FROM reziproq_app;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "value_booking" TO reziproq_wirkung_rechnung;--> statement-breakpoint
GRANT SELECT, INSERT ON "value_period_close" TO reziproq_wirkung_rechnung;--> statement-breakpoint
GRANT SELECT ON "initiative_value" TO reziproq_wirkung_rechnung;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_current_organization_id() TO reziproq_wirkung_rechnung;--> statement-breakpoint
CREATE POLICY value_booking_wirkung_rechnung ON "value_booking" FOR ALL TO reziproq_wirkung_rechnung USING (true) WITH CHECK (true);--> statement-breakpoint
CREATE POLICY value_period_close_wirkung_rechnung ON "value_period_close" FOR ALL TO reziproq_wirkung_rechnung USING (true) WITH CHECK (true);--> statement-breakpoint

-- Die Engine bucht je Monat mit Ist-Werten (T4-14: gleiche Eingaben, derselbe Betrag auf den Cent).
-- Offene Monate (gebucht) rechnet sie mit der aktuellen Fassung der Regel neu; Monate in Prüfung,
-- freigegeben oder bestätigt bleiben, wie sie sind (T4-15: eine neue Baseline ändert sie nicht).
-- Brücke (E-K4-6): Monate in einem vom Controlling freigegebenen Zeitraum (PNL-06) sind bestätigt,
-- mit dem Betrag, den das Controlling gesehen hat. Strategische Wirkung wird nie gebucht (E-K0-11).
-- Die Rechnung selbst, ohne Prüfung der Sitzung: nur über app_value_book und im Nachtrag unten.
CREATE FUNCTION app_value_book_rows(p_initiative_id uuid) RETURNS integer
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
  RETURN v_count;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_value_book_rows(uuid) OWNER TO reziproq_wirkung_rechnung;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_value_book_rows(uuid) FROM PUBLIC;--> statement-breakpoint

-- Buchen für eine Initiative: nur der Käufer der Beziehung
CREATE FUNCTION app_value_book(p_initiative_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_relationship uuid;
BEGIN
  SELECT relationship_id INTO v_relationship FROM initiative WHERE id = p_initiative_id;
  IF v_relationship IS NULL OR NOT app_is_relationship_buyer(v_relationship) THEN
    RAISE EXCEPTION 'initiative_not_found';
  END IF;
  RETURN app_value_book_rows(p_initiative_id);
END
$$;--> statement-breakpoint
ALTER FUNCTION app_value_book(uuid) OWNER TO reziproq_wirkung_rechnung;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_value_book(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_value_book(uuid) TO reziproq_app;--> statement-breakpoint

-- E-K4-7: Monatsabschluss der eigenen Organisation (Import des abgeschlossenen Monats oder von Hand).
-- Danach stehen die Buchungen des Monats fest: gebucht → in Prüfung. Später gebuchte Monate, die
-- schon abgeschlossen sind, kommen gleich in Prüfung (app_value_book).
CREATE FUNCTION app_value_close_month(p_month date, p_source text, p_by text, p_by_name text)
  RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_org uuid := app_current_organization_id();
  v_count integer;
BEGIN
  IF v_org IS NULL THEN
    RAISE EXCEPTION 'organisation_fehlt';
  END IF;
  INSERT INTO value_period_close (org_id, month, source, closed_by, closed_by_name)
  VALUES (v_org, date_trunc('month', p_month)::date, p_source, p_by, p_by_name)
  ON CONFLICT (org_id, month) DO NOTHING;
  UPDATE value_booking b SET state = 'in_pruefung', closed_at = app_now()
  FROM relationship r
  WHERE r.id = b.relationship_id AND r.buyer_org_id = v_org
    AND b.month = date_trunc('month', p_month)::date AND b.state = 'gebucht';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_value_close_month(date, text, text, text) OWNER TO reziproq_wirkung_rechnung;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_value_close_month(date, text, text, text) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_value_close_month(date, text, text, text) TO reziproq_app;--> statement-breakpoint

-- Jede Neuberechnung der Wirkung (Eingaben, Baseline, Hebel, Freigabe) bucht mit (E-K4-6).
CREATE OR REPLACE FUNCTION app_initiative_recompute(p_initiative_id uuid) RETURNS integer
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_relationship uuid;
  v_buyer uuid;
  v_count integer;
  v_visibility text;
BEGIN
  SELECT i.relationship_id, r.buyer_org_id INTO v_relationship, v_buyer
  FROM initiative i JOIN relationship r ON r.id = i.relationship_id
  WHERE i.id = p_initiative_id;
  IF v_relationship IS NULL OR NOT app_is_relationship_buyer(v_relationship) THEN
    RAISE EXCEPTION 'initiative_not_found';
  END IF;
  v_visibility := app_initiative_value_visibility(p_initiative_id);
  -- Gesperrt sind Monate in einem von Controlling freigegebenen Zeitraum.
  DELETE FROM initiative_value v
  WHERE v.initiative_id = p_initiative_id
    AND NOT EXISTS (SELECT 1 FROM initiative_validation f WHERE f.initiative_id = p_initiative_id
      AND f.status = 'approved' AND v.month BETWEEN f.period_from AND f.period_to);
  INSERT INTO initiative_value (relationship_id, owner_org_id, visibility, initiative_id, month,
    kind, value_cents, currency, effect_type)
  SELECT v_relationship, v_buyer, v_visibility, p_initiative_id, m.month, m.kind,
    app_lever_amount(w.lever, w.lever_template_version, b.inputs, m.inputs), 'EUR', w.effect_type
  FROM (
    SELECT DISTINCT ON (month, kind) month, kind, inputs
    FROM initiative_input_month
    WHERE initiative_id = p_initiative_id
    ORDER BY month, kind, entered_at DESC
  ) m
  CROSS JOIN LATERAL (
    SELECT lever, lever_template_version, effect_type FROM initiative_impact
    WHERE initiative_id = p_initiative_id ORDER BY updated_at DESC LIMIT 1
  ) w
  CROSS JOIN LATERAL (
    SELECT inputs FROM initiative_baseline
    WHERE initiative_id = p_initiative_id ORDER BY version DESC LIMIT 1
  ) b
  WHERE NOT EXISTS (SELECT 1 FROM initiative_validation f WHERE f.initiative_id = p_initiative_id
    AND f.status = 'approved' AND m.month BETWEEN f.period_from AND f.period_to);
  GET DIAGNOSTICS v_count = ROW_COUNT;
  -- PNL-07: auch gesperrte Monate folgen der Vereinbarung.
  UPDATE initiative_value SET visibility = v_visibility
  WHERE initiative_id = p_initiative_id AND visibility <> v_visibility;
  -- WK-01 (K4-a.1): die Buchungen der Wert-Engine (Käufer ist oben geprüft)
  PERFORM app_value_book_rows(p_initiative_id);
  RETURN v_count;
END
$$;--> statement-breakpoint

-- WK-01: Rechenregel je Initiative und Version (Vorlage des Hebels und eingefrorene Baseline) und das
-- Konto je Beziehung, Wertart und Zustand, ohne Summe über Wertarten (T4-12). Beide lesen mit den
-- Rechten der fragenden Rolle (käuferprivat wie ihre Tabellen).
CREATE VIEW value_rule WITH (security_invoker = true) AS
SELECT b.initiative_id, b.relationship_id, b.version, w.lever, b.lever_template_version,
  w.pnl_line_key, w.effect_type AS value_type, b.inputs AS baseline, b.frozen_at, b.frozen_by_name,
  b.change_reason
FROM initiative_baseline b
JOIN LATERAL (SELECT lever, pnl_line_key, effect_type FROM initiative_impact
  WHERE initiative_id = b.initiative_id ORDER BY updated_at DESC LIMIT 1) w ON true;--> statement-breakpoint
CREATE VIEW value_account WITH (security_invoker = true) AS
SELECT relationship_id, value_type, state, currency, sum(value_cents)::bigint AS value_cents,
  count(*)::integer AS months
FROM value_booking
GROUP BY relationship_id, value_type, state, currency;--> statement-breakpoint
GRANT SELECT ON value_rule, value_account TO reziproq_app;--> statement-breakpoint

-- Bestehende Wirkungen bekommen ihre Buchungen (Brücke, E-K4-6)
SELECT app_value_book_rows(initiative_id)
FROM (SELECT DISTINCT initiative_id FROM initiative_input_month WHERE kind = 'actual') i;
