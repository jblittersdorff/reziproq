ALTER TABLE "outbox_event" DROP CONSTRAINT "outbox_event_email_payload";--> statement-breakpoint
ALTER TABLE "confirm_link" DROP CONSTRAINT "confirm_link_purpose";--> statement-breakpoint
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
            'mail_reply', 'confirm_link', 'confirm_code', 'contribution_link'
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
ALTER TABLE "confirm_link" ADD CONSTRAINT "confirm_link_purpose" CHECK ("confirm_link"."purpose" in ('commitment', 'contribution'));