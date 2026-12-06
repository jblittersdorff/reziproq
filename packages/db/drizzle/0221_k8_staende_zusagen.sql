-- E-K8-25 (DM-01, Demo-Folge K8): Der Stand „nach Freigabe“ enthält jetzt die Zusagen von Rheintal
-- aus dem JBP, der Stand „nach Runde 2“ dazu die bestätigte Kupferklausel. Gespeicherte
-- Schnappschüsse beider Stände stammen aus den alten Schritten und gälten weiter, weil der Seed
-- gleich bleibt; sie werden verworfen und entstehen beim nächsten Laden neu aus den Schritten.
DELETE FROM demo_snapshot WHERE key IN ('k6_freigabe', 'k8_runde2');
