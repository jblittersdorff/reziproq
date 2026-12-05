-- AU-01 (K6-b, Nachtrag zu K5-f): Doppelte offene Angebote aus gleichzeitigen Abfragen entfernen
-- (das älteste bleibt), dann höchstens ein offenes Angebot je Person und Aufgabe
DELETE FROM "autonomy_offer" a USING "autonomy_offer" b
WHERE a."decision" = 'offen' AND b."decision" = 'offen'
  AND a."org_id" = b."org_id" AND a."user_id" = b."user_id" AND a."agent_key" = b."agent_key"
  AND (a."offered_at", a."id") > (b."offered_at", b."id");--> statement-breakpoint
CREATE UNIQUE INDEX "autonomy_offer_open_once" ON "autonomy_offer" USING btree ("org_id","user_id","agent_key") WHERE decision = 'offen';