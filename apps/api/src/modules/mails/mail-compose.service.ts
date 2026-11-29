import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { auditedChange, currentTime, eq, schema, sql, type TenantTransaction } from '@reziproq/db';
import {
  type ComposeDraft,
  type ComposeDraftRequest,
  type ComposeOptions,
  type ComposeSend,
  type ComposeSent,
  type ComposeToken,
  composeOptionsSchema,
} from '@reziproq/shared';
import { type AccountOrganization, TenantDatabase } from '../../common/database.module.js';
import { consumeConfirmToken } from '../agents/binding-guard.js';
import { actorOf } from '../audit/actor.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { EmailService } from '../email/email.service.js';
import { issueConfirmToken } from '../spaces/share-guard.js';
import { ownRelationship } from '../suppliers/team.service.js';
import { berlinDate } from '../today/berlin.js';
import { sentMailAudit } from './audit.js';
import { shortDate } from './mail-commitments.js';
import { canActForSide, fileSentMail } from './mail-sent.js';

// K2-d.6 (AK-01, KN-41): „Schreiben“ in der Akte. Reziproq entwirft eine Mail an eine Person des
// Lieferanten (KI-03, mit den Zusagen als Quelle), ein Mensch passt an und gibt frei. Gesendet wird
// wie die Antwort in PO-01: mit Token (mail.send), im Namen der Person, Antworten an ihre Adresse
// (E-K2-15); die Mail steht danach im Verlauf der Akte.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
const tokenMissing = () => new ForbiddenException({ statusCode: 403, code: 'token_fehlt' });
const unknownRecipient = () =>
  new BadRequestException({ statusCode: 400, code: 'empfaenger_unbekannt' });

const sendTool = 'mail.send';

@Injectable()
export class MailComposeService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(EmailService) private readonly email: EmailService,
  ) {}

  private session(auth: AuthContext) {
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    return { userId: auth.userId, organizationId: organization.id, organization };
  }

  private async context(
    tx: TenantTransaction,
    organization: AccountOrganization,
    relationshipId: string,
  ) {
    await ownRelationship(tx, organization, relationshipId);
    const [named] = (
      await tx.execute<{ name: string }>(sql`
        select coalesce(rs.display_name, o.name) as name
        from relationship r
        join organization o on o.id = r.supplier_org_id
        left join relationship_side rs
          on rs.relationship_id = r.id and rs.org_id = ${organization.id}
        where r.id = ${relationshipId}`)
    ).rows;
    if (!named) throw notFound();
    const recipients = (
      await tx.execute<{ name: string; email: string }>(sql`
        select name, email from supplier_contact
        where relationship_id = ${relationshipId} and email is not null
        order by name, email`)
    ).rows;
    return { name: named.name, recipients };
  }

  /** Offene Zusagen des Lieferanten in der Mitte, früheste Frist zuerst */
  private openCommitments(tx: TenantTransaction, relationshipId: string) {
    return tx
      .select({
        id: schema.commitment.id,
        title: schema.commitment.title,
        ownerName: schema.commitment.ownerName,
        dueOn: schema.commitment.dueOn,
      })
      .from(schema.commitment)
      .where(
        sql`${schema.commitment.relationshipId} = ${relationshipId}
          and ${schema.commitment.side} = 'supplier' and ${schema.commitment.status} = 'open'
          and ${schema.commitment.visibility} = 'shared'`,
      )
      .orderBy(schema.commitment.dueOn, schema.commitment.title);
  }

  options(auth: AuthContext, relationshipId: string): Promise<ComposeOptions> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run(
      { userId, organizationId },
      async (tx) => {
        const { name, recipients } = await this.context(tx, organization, relationshipId);
        return composeOptionsSchema.parse({
          relationship: { id: relationshipId, name },
          ownOrganization: organization.name,
          recipients,
          openCommitments: (await this.openCommitments(tx, relationshipId)).length,
          canSend: await canActForSide(tx, auth, relationshipId),
        });
      },
      { readOnly: true },
    );
  }

  /**
   * Entwurf (KI-03): „Zusagen nachhalten“ nennt die offenen Zusagen des Lieferanten mit Frist und
   * Person, überfällige zuerst; „Eigene Nachricht“ nur Anrede und Gruß. Die Anrede nennt den ganzen
   * Namen (wie die Antwort in PO-01).
   */
  draft(
    auth: AuthContext,
    relationshipId: string,
    input: ComposeDraftRequest,
  ): Promise<ComposeDraft> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run(
      { userId, organizationId },
      async (tx) => {
        const { name, recipients } = await this.context(tx, organization, relationshipId);
        const recipient = recipients.find(
          (entry) => entry.email.toLowerCase() === input.to.toLowerCase(),
        );
        if (!recipient) throw unknownRecipient();
        const [me] = await tx
          .select({ name: schema.appUser.name })
          .from(schema.appUser)
          .where(eq(schema.appUser.id, userId));
        const signer = me?.name ?? userId;
        const greeting = `Guten Tag ${recipient.name},`;
        const closing = ['Viele Grüße', signer];
        if (input.purpose === 'frei') {
          return {
            to: recipient.email,
            toName: recipient.name,
            subject: '',
            text: [greeting, '', '', '', ...closing].join('\n'),
            sources: [],
          };
        }
        const today = berlinDate(currentTime());
        const open = await this.openCommitments(tx, relationshipId);
        const line = (entry: (typeof open)[number]) =>
          `- ${entry.title} bis ${shortDate(entry.dueOn)} (${entry.ownerName})${
            entry.dueOn < today ? ', überfällig' : ''
          }`;
        return {
          to: recipient.email,
          toName: recipient.name,
          subject: `Offene Zusagen ${name} und ${organization.name}`.slice(0, 140),
          text: [
            greeting,
            '',
            open.length > 0
              ? `kurz zum Stand der offenen Zusagen von ${name}:`
              : `zu unseren Zusagen ist gerade nichts offen. Ich melde mich trotzdem kurz:`,
            ...open.map(line),
            '',
            'Wie ist der Stand? Eine kurze Rückmeldung genügt.',
            '',
            ...closing,
          ].join('\n'),
          sources: open.map((entry) => ({ key: entry.id, label: entry.title })),
        };
      },
      { readOnly: true },
    );
  }

  /** T2-07 wie bei der Antwort: ein Token der Person für mail.send an dieser Beziehung */
  token(auth: AuthContext, relationshipId: string): Promise<ComposeToken> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      await ownRelationship(tx, organization, relationshipId);
      if (!(await canActForSide(tx, auth, relationshipId))) throw forbidden();
      return {
        send: await issueConfirmToken(tx, {
          orgId: organizationId,
          userId,
          purpose: sendTool,
          objectType: 'relationship',
          objectId: relationshipId,
        }),
      };
    });
  }

  /**
   * Senden: nur an einen Ansprechpartner der Beziehung, nur mit Token; im Namen der Person über die
   * Ausgangspost, Antworten an ihre Adresse. Die Mail steht danach im Verlauf der Akte.
   */
  send(auth: AuthContext, relationshipId: string, input: ComposeSend): Promise<ComposeSent> {
    const { userId, organizationId, organization } = this.session(auth);
    return this.tenant.run({ userId, organizationId }, async (tx) => {
      const { recipients } = await this.context(tx, organization, relationshipId);
      if (!(await canActForSide(tx, auth, relationshipId))) throw forbidden();
      const recipient = recipients.find(
        (entry) => entry.email.toLowerCase() === input.to.toLowerCase(),
      );
      if (!recipient) throw unknownRecipient();
      if (!(await consumeConfirmToken(tx, input.token, sendTool, 'relationship', relationshipId))) {
        throw tokenMissing();
      }
      const actor = await actorOf(tx, auth, organizationId);
      const [me] = await tx
        .select({ name: schema.appUser.name, email: schema.appUser.email })
        .from(schema.appUser)
        .where(eq(schema.appUser.id, userId));
      const signer = `${me?.name ?? actor.name} (${organization.name})`.slice(0, 120);
      const mailId = await auditedChange(tx, actor, sentMailAudit, async () => {
        const id = await fileSentMail(tx, {
          orgId: organizationId,
          relationshipId,
          userId,
          fromName: me?.name ?? actor.name,
          fromEmail: me?.email ?? '',
          to: recipient.email,
          subject: input.subject,
          text: input.text,
          sentAt: currentTime(),
        });
        return {
          objectId: id,
          relationshipId,
          action: 'created' as const,
          after: { subject: input.subject },
          email: this.email.prepare({
            template: 'mail_reply',
            locale: /^(hello|dear|hi)\b/i.test(input.text.trim()) ? 'en' : 'de',
            recipient: recipient.email,
            title: input.subject,
            message: input.text,
            sender: signer,
            replyTo: me?.email ?? '',
          }),
          result: id,
        };
      });
      return {
        mailId,
        to: recipient.email,
        href: `/beziehungen/${relationshipId}?sicht=privat#mail-${mailId}`,
      };
    });
  }
}
