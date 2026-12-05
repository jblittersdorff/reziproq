import { Controller, Get, Inject, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { sql } from '@reziproq/db';
import {
  type MailChannelList,
  type MailChannelView,
  mailChannelListSchema,
  mailChannelViewSchema,
} from '@reziproq/shared';
import type { AuthContext } from '../auth/auth.guard.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Requires } from '../auth/requires.decorator.js';
import { ChannelsService } from '../channels/channels.service.js';
import type { MailCommitmentsContent } from './mail-commitments.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

/**
 * KA-01 Mail (K7-b.2, Vorlage K7-Mail): Seitenbereich im Mailprogramm. Der Aufruf geht über den
 * Kanal Mail (Prüfung und Aktion, K7-a); er liest nur, was Reziproq beim Ablegen getan hat.
 */
@Controller('kanaele/mail')
export class MailChannelController {
  constructor(@Inject(ChannelsService) private readonly channels: ChannelsService) {}

  /** Vorschau des Mailprogramms (Regie): die zuletzt abgelegten Mails, nur die eigene Seite */
  @Get()
  @Requires('organisation.sehen')
  list(@CurrentUser() auth: AuthContext): Promise<MailChannelList> {
    return this.channels.inSession(auth, async (tx) =>
      mailChannelListSchema.parse({
        mails: (
          await tx.execute<{
            id: string;
            subject: string;
            from_name: string | null;
            from_email: string;
            sent_at: Date | string;
            relationship_id: string;
            name: string;
          }>(sql`
            select m.id, m.subject,
              coalesce(m.from_name, (select c.name from supplier_contact c
                where c.relationship_id = m.relationship_id
                  and lower(c.email) = lower(m.from_email) limit 1)) as from_name,
              m.from_email, m.sent_at, m.relationship_id,
              coalesce(side.display_name, o.name) as name
            from filed_mail m
            join relationship r on r.id = m.relationship_id
            join organization o on o.id = r.supplier_org_id
            left join relationship_side side on side.relationship_id = r.id
              and side.org_id = ${auth.organization?.id ?? null}
            order by m.sent_at desc, m.id desc limit 10`)
        ).rows.map((row) => ({
          id: row.id,
          subject: row.subject,
          fromName: row.from_name ?? row.from_email,
          sentAt: new Date(row.sent_at).toISOString(),
          relationship: { id: row.relationship_id, name: row.name },
        })),
      }),
    );
  }

  @Get(':mailId')
  @Requires('organisation.sehen')
  view(
    @CurrentUser() auth: AuthContext,
    @Param('mailId', ParseUUIDPipe) mailId: string,
  ): Promise<MailChannelView> {
    return this.channels.inSession(auth, async (tx) => {
      const [mail] = (
        await tx.execute<{
          id: string;
          subject: string;
          from_name: string | null;
          from_email: string;
          sent_at: Date | string;
          relationship_id: string;
          assigned_by: 'reziproq' | 'human';
          name: string;
        }>(sql`
          select m.id, m.subject, m.from_name, m.from_email, m.sent_at, m.relationship_id,
            m.assigned_by, coalesce(side.display_name, o.name) as name
          from filed_mail m
          join relationship r on r.id = m.relationship_id
          join organization o on o.id = r.supplier_org_id
          left join relationship_side side on side.relationship_id = r.id
            and side.org_id = ${auth.organization?.id ?? null}
          where m.id = ${mailId}`)
      ).rows;
      if (!mail) throw notFound();
      await this.channels.call(tx, auth, {
        channel: 'mail',
        tool: 'mail.check_offer',
        objectType: 'filed_mail',
        objectId: mail.id,
        result: 'angezeigt',
      });
      const [draft] = (
        await tx.execute<{ id: string; content: string; status: string }>(sql`
          select id, content, status from ai_draft
          where kind = 'commitment_from_mail' and object_type = 'filed_mail' and object_id = ${mail.id}
          order by created_at desc, id desc limit 1`)
      ).rows;
      const content = draft ? (JSON.parse(draft.content) as MailCommitmentsContent) : null;
      return mailChannelViewSchema.parse({
        mail: {
          id: mail.id,
          subject: mail.subject,
          fromName: content?.sender.name ?? mail.from_name ?? mail.from_email,
          sentAt: new Date(mail.sent_at).toISOString(),
        },
        relationship: { id: mail.relationship_id, name: mail.name },
        assignedBy: mail.assigned_by,
        offer: content?.offer ?? null,
        fulfilled: content?.fulfilled ?? null,
        reply:
          draft && draft.status === 'draft' && content?.reply.text
            ? {
                draftId: draft.id,
                to: content.sender.name,
                onBase: content.offer?.status === 'abweichung',
              }
            : null,
      });
    });
  }
}
