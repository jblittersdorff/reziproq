-- K2-d.6: Über Reziproq gesendete Mails (Schreiben in der Akte, Antwort aus PO-01) stehen mit Quelle
-- sent im Verlauf der Akte, nur beim Käufer wie jede abgelegte Mail.
ALTER TABLE "filed_mail" DROP CONSTRAINT "filed_mail_source";--> statement-breakpoint
ALTER TABLE "filed_mail" ADD CONSTRAINT "filed_mail_source" CHECK ("filed_mail"."source" in ('addin', 'forward', 'sent'));