ALTER TABLE "outbox_event" DROP CONSTRAINT "outbox_event_email_payload";--> statement-breakpoint
ALTER TABLE "reminder_sent" DROP CONSTRAINT "reminder_sent_object_type";--> statement-breakpoint
ALTER TABLE "outbox_event" ADD COLUMN "send_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contribution" ADD COLUMN "requested_by" text;--> statement-breakpoint
ALTER TABLE "outbox_event" ADD CONSTRAINT "outbox_event_email_payload" CHECK ((
        ("outbox_event"."email_template" IS NULL AND "outbox_event"."email_locale" IS NULL
          AND "outbox_event"."email_recipient" IS NULL AND "outbox_event"."email_first_name" IS NULL
          AND "outbox_event"."email_title" IS NULL AND "outbox_event"."email_deadline" IS NULL
          AND "outbox_event"."email_link" IS NULL AND "outbox_event"."email_sender" IS NULL
          AND "outbox_event"."email_message" IS NULL AND "outbox_event"."email_reply_to" IS NULL)
        OR
        ("outbox_event"."email_template" IS NOT NULL
          AND "outbox_event"."email_template" IN (
            'invitation', 'reminder', 'approval', 'escalation', 'supplier_invitation', 'survey',
            'mention', 'export_ready', 'notification', 'digest', 'commitment_followup',
            'mail_reply', 'confirm_link', 'confirm_code', 'contribution_link',
            'contribution_reminder'
          )
          AND "outbox_event"."email_locale" IS NOT NULL
          AND "outbox_event"."email_locale" IN ('de', 'en')
          AND "outbox_event"."email_recipient" IS NOT NULL
          AND length(trim("outbox_event"."email_recipient")) > 0
          AND "outbox_event"."email_title" IS NOT NULL
          AND length(trim("outbox_event"."email_title")) > 0
          AND ("outbox_event"."email_reply_to" IS NULL OR "outbox_event"."email_template" = 'mail_reply')
          AND (("outbox_event"."email_template" = 'mail_reply' AND "outbox_event"."email_link" IS NULL
              AND "outbox_event"."email_message" IS NOT NULL AND "outbox_event"."email_reply_to" IS NOT NULL)
            OR ("outbox_event"."email_template" = 'confirm_code' AND "outbox_event"."email_link" IS NULL)
            OR ("outbox_event"."email_template" NOT IN ('mail_reply', 'confirm_code')
              AND "outbox_event"."email_link" IS NOT NULL
              AND "outbox_event"."email_link" LIKE '/%'
              AND "outbox_event"."email_link" NOT LIKE '//%'
              AND position('?' in "outbox_event"."email_link") = 0
              AND position('#' in "outbox_event"."email_link") = 0
              AND position(chr(92) in "outbox_event"."email_link") = 0)))
      ));--> statement-breakpoint
ALTER TABLE "reminder_sent" ADD CONSTRAINT "reminder_sent_object_type" CHECK ("reminder_sent"."object_type" in ('commitment', 'task', 'contribution'));--> statement-breakpoint

-- BE-01 Schritt 4 (K3-c.4, E-K3-20): Die Erinnerung an einen Beitrag wartet eine Stunde in der
-- Ausgangspost (send_after, Echtzeit). Die API legt Einträge dort nur an und liest nichts (0011).
-- Diese zwei Funktionen sagen ihr für einen Eintrag der eigenen Organisation, ob er noch wartet,
-- und nehmen ihn zurück, solange der E-Mail-Job ihn nicht angefasst hat. Sie laufen als
-- reziproq_jobs, der die Ausgangspost liest und ändert (0019); zurückgenommen heißt verarbeitet
-- ohne Versandprotokoll, die Mail selbst ist danach gelöscht.
CREATE FUNCTION app_ausgang_wartet(p_event uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1 FROM outbox_event o
      WHERE o.id = p_event AND o.org_id = app_current_organization_id()
        AND o.processed_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM email_log l WHERE l.outbox_event_id = o.id)
    )
  $$;--> statement-breakpoint
ALTER FUNCTION app_ausgang_wartet(uuid) OWNER TO reziproq_jobs;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_ausgang_wartet(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_ausgang_wartet(uuid) TO reziproq_app;--> statement-breakpoint

-- Nimmt den Eintrag heraus, wenn er noch wartet; sonst false (schon gesendet oder gerade beim Job)
CREATE FUNCTION app_ausgang_zuruecknehmen(p_event uuid) RETURNS boolean
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
  AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT o.id INTO v_id FROM outbox_event o
  WHERE o.id = p_event AND o.org_id = app_current_organization_id() AND o.processed_at IS NULL
  FOR UPDATE SKIP LOCKED;
  IF v_id IS NULL THEN RETURN false; END IF;
  IF EXISTS (SELECT 1 FROM email_log l WHERE l.outbox_event_id = v_id) THEN RETURN false; END IF;
  UPDATE outbox_event
  SET processed_at = app_system_now(), email_template = NULL, email_locale = NULL,
    email_recipient = NULL, email_first_name = NULL, email_title = NULL, email_deadline = NULL,
    email_link = NULL, email_sender = NULL, email_message = NULL, email_reply_to = NULL
  WHERE id = v_id;
  RETURN true;
END
$$;--> statement-breakpoint
ALTER FUNCTION app_ausgang_zuruecknehmen(uuid) OWNER TO reziproq_jobs;--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION app_ausgang_zuruecknehmen(uuid) FROM PUBLIC;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app_ausgang_zuruecknehmen(uuid) TO reziproq_app;
