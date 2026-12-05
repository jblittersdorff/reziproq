import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  GoneException,
  HttpException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { auditedChange, currentTime, sql } from '@reziproq/db';
import {
  type ConfirmAuthentication,
  type ConfirmCodeSent,
  type ConfirmLinkView,
  type ConfirmRegistration,
  type ConfirmSession,
  type ConfirmValue,
  confirmLinkViewSchema,
  type RoadmapAnswer,
} from '@reziproq/shared';
import { ConfirmLinkStore, type LinkRow, TenantDatabase } from '../../common/database.module.js';
import { FILE_STORE, type FileStore } from '../../common/file-store.js';
import type { DocumentPageText } from '../documents/document-text.js';
import {
  readUpload,
  safeFileName,
  titleOf,
  type UploadedFile,
} from '../documents/documents.service.js';
import { EmailService } from '../email/email.service.js';
import { ValidationService } from '../impact/validation.service.js';
import { confirmLinkAudit } from '../mails/audit.js';
import { loadFolder } from '../value/value-folder.js';
import {
  authenticationOptions,
  registrationOptions,
  verifyAuthentication,
  verifyRegistration,
} from './passkeys.js';

// BL-01 (K2-d.5): Bestätigen per Link ohne Konto. Erst ein Einmalcode an die Adresse der Person,
// dann ein Passkey für genau diesen Link (E-K0-06, E-K2-14); erst mit ihm zeigt der Link seine
// Zusagen und bestätigt sie (T2-BL1). Ein weitergeleiteter Link scheitert am Code.

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });
const invalidPasskey = () =>
  new BadRequestException({ statusCode: 400, code: 'passkey_ungueltig' });
const renewLogin = () => new ConflictException({ statusCode: 409, code: 'neu_anmelden' });

/** Fehler der Funktionen app_bestaetigen_* als Antwort der API */
const databaseErrors: Record<string, () => HttpException> = {
  confirm_not_found: notFound,
  confirm_used: () => new ConflictException({ statusCode: 409, code: 'bereits_bestaetigt' }),
  confirm_expired: () => new GoneException({ statusCode: 410, code: 'abgelaufen' }),
  confirm_passkey_exists: () =>
    new ConflictException({ statusCode: 409, code: 'passkey_vorhanden' }),
  confirm_code_wait: () => new HttpException({ statusCode: 429, code: 'code_warten' }, 429),
  confirm_challenge: renewLogin,
  confirm_no_passkey: () => new ConflictException({ statusCode: 409, code: 'kein_passkey' }),
  // Bewusst 409 statt 401: Die Seite hat kein Konto, das sich neu anmelden könnte
  confirm_session: () => new ConflictException({ statusCode: 409, code: 'sitzung_abgelaufen' }),
  confirm_result_invalid: () => new BadRequestException({ statusCode: 400, code: 'ungueltig' }),
};

/** Antwort beim Prüfen des Codes */
const codeErrors = {
  wrong: () => new UnprocessableEntityException({ statusCode: 422, code: 'code_falsch' }),
  expired: () => new UnprocessableEntityException({ statusCode: 422, code: 'code_abgelaufen' }),
  locked: () => new HttpException({ statusCode: 429, code: 'code_gesperrt' }, 429),
} as const;

const tokenPattern = /^[A-Za-z0-9_-]{43}$/;
/** Hash von Token und Code; die Regie stellt damit in der Demo ein neues Token aus (E-K2-18) */
export const hashLinkSecret = (value: string) => createHash('sha256').update(value).digest('hex');
const hash = hashLinkSecret;
const systemUser = 'system:bestaetigen';

/** k•••@rheintal.example: die Person sieht, wohin der Code geht, ein Fremder nicht die Adresse */
export function emailHint(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  return `${local.slice(0, 1)}•••@${domain}`;
}

async function translated<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    const message =
      (error as { cause?: { message?: string } }).cause?.message ??
      (error as { message?: string }).message ??
      '';
    const known = Object.entries(databaseErrors).find(([code]) => message.includes(code));
    if (known) throw known[1]();
    throw error;
  }
}

/** Eine Datei zu einer Anfrage, gelesen und bereit für app_beitrag_senden */
interface LinkFile {
  contributionId: string;
  documentId: string;
  title: string;
  fileName: string;
  kind: 'pdf' | 'pptx';
  mime: string;
  size: number;
  fileKey: string;
  fileHash: string;
  pages: number;
  status: 'ready' | 'unreadable';
  pageTexts: DocumentPageText[];
  bytes: Buffer;
}

@Injectable()
export class ConfirmLinksService {
  constructor(
    @Inject(ConfirmLinkStore) private readonly store: ConfirmLinkStore,
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(EmailService) private readonly email: EmailService,
    @Inject(FILE_STORE) private readonly files: FileStore,
    @Inject(ValidationService) private readonly validations: ValidationService,
  ) {}

  private async row(token: string, session?: string | null): Promise<LinkRow> {
    if (!tokenPattern.test(token)) throw notFound();
    const row = await this.store.read(hash(token), session ? hash(session) : null);
    if (!row) throw notFound();
    return row;
  }

  private open(row: LinkRow) {
    if (row.status === 'used') throw databaseErrors.confirm_used?.();
    if (row.status === 'expired') throw databaseErrors.confirm_expired?.();
  }

  private present(row: LinkRow): ConfirmLinkView {
    return confirmLinkViewSchema.parse({
      status: row.status,
      stage: row.stage,
      name: row.name,
      emailHint: emailHint(row.email),
      buyer: row.buyer,
      supplier: row.supplier,
      sender: row.sender,
      mailSentAt: row.mail_sent_at ? new Date(row.mail_sent_at).toISOString() : null,
      expiresAt: new Date(row.expires_at).toISOString(),
      usedAt: row.used_at ? new Date(row.used_at).toISOString() : null,
      result: row.result,
      commitments: row.commitments
        ? row.commitments.map((entry) => ({
            id: entry.id,
            title: entry.title,
            side: entry.side,
            ownerName: entry.ownerName,
            dueOn: entry.dueOn,
            confirmed: entry.confirmState === 'both_confirmed',
          }))
        : null,
      purpose: row.purpose,
      contributions: row.contributions,
      meetingTitle: row.meeting_title ?? null,
      meetingStartsAt: row.meeting_starts_at ? new Date(row.meeting_starts_at).toISOString() : null,
    });
  }

  /**
   * BE-01 (K3-c.3, T3-05): „Beitrag senden“. Nur mit der Sitzung aus dem Passkey, nur für die
   * Anfragen dieses Links und bis zur Frist; danach zeigt der Link „gesendet“ mit Datum.
   */
  async sendContribution(
    token: string,
    session: string | null,
    answers: Record<string, Record<string, string>>,
    attached: { contributionId: string; file: UploadedFile }[] = [],
  ): Promise<ConfirmLinkView> {
    if (!tokenPattern.test(token)) throw notFound();
    if (!session) throw databaseErrors.confirm_session?.() ?? notFound();
    // K3-d.2: Dateien erst lesen, dann ablegen; die Datenbank legt sie mit dem Senden an. Scheitert
    // das Senden, verschwinden die Dateien wieder aus der Ablage.
    const files: LinkFile[] = [];
    if (attached.length > 0) {
      const link = await this.row(token, session);
      this.open(link);
      if (link.stage !== 'ready') throw databaseErrors.confirm_session?.() ?? notFound();
      const seen = new Set<string>();
      for (const { contributionId, file } of attached) {
        if (seen.has(contributionId)) throw databaseErrors.confirm_result_invalid?.();
        seen.add(contributionId);
        const parsed = await readUpload(file);
        const documentId = randomUUID();
        const fileName = safeFileName(file.originalname);
        files.push({
          contributionId,
          documentId,
          title: titleOf(fileName, parsed),
          fileName,
          kind: parsed.kind,
          mime:
            parsed.kind === 'pdf'
              ? 'application/pdf'
              : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          size: file.buffer.length,
          fileKey: `${link.org_id}/unterlagen/${documentId}`,
          fileHash: createHash('sha256').update(file.buffer).digest('hex'),
          pages: parsed.pages.length,
          status: parsed.pages.some((page) => page.text.trim() !== '' || page.title)
            ? 'ready'
            : 'unreadable',
          pageTexts: parsed.pages,
          bytes: file.buffer,
        });
      }
      for (const file of files) await this.files.put(file.fileKey, file.bytes);
    }
    try {
      const done = await translated(() =>
        this.store.sendContribution(
          hash(token),
          hash(session),
          answers,
          files.map(({ bytes: _bytes, ...file }) => file),
        ),
      );
      if (!done) throw notFound();
    } catch (error) {
      for (const file of files) await this.files.remove(file.fileKey);
      throw error;
    }
    return this.view(token, null);
  }

  async view(token: string, session: string | null): Promise<ConfirmLinkView> {
    const row = await this.row(token, session);
    const view = this.present(row);
    const validationId = row.objects?.[0];
    // WZ-01 (K8-b.3): Roadmap-Anfrage im Mandanten der Käuferseite, nur der freigegebene Text
    if (row.purpose === 'roadmap' && validationId) {
      const roadmap = await this.tenant.run(
        { userId: systemUser, organizationId: row.org_id },
        async (tx) =>
          (
            await tx.execute<{
              title: string;
              question: string;
              fields: unknown;
              due_on: string;
              status: string;
              answer: unknown;
            }>(sql`
              select title, question, fields, due_on::text as due_on, status, answer
              from roadmap_request
              where id = ${validationId} and relationship_id = ${row.relationship_id}
                and visibility = 'shared'`)
          ).rows[0] ?? null,
      );
      return confirmLinkViewSchema.parse({
        ...view,
        roadmap: roadmap
          ? {
              title: roadmap.title,
              buyer: row.buyer,
              question: roadmap.question,
              fields: roadmap.fields,
              dueOn: roadmap.due_on,
              status: roadmap.status,
              answer: roadmap.answer ?? null,
            }
          : null,
      });
    }
    if (row.purpose !== 'value_confirmation' || !validationId) return view;
    // WK-01 (K4-c.4): die Mappe „Wirkung freigeben“ im Mandanten der Käuferseite, nur mit Sitzung
    const value = await this.tenant.run(
      { userId: systemUser, organizationId: row.org_id },
      async (tx) => {
        const [first] = (
          await tx.execute<{ id: string; requested: boolean }>(sql`select b.id,
              v.status = 'requested' as requested
            from value_booking b
            join initiative_validation v on v.initiative_id = b.initiative_id
            where v.id = ${validationId} and b.month between v.period_from and v.period_to
            order by b.month limit 1`)
        ).rows;
        if (!first) return null;
        // Bestätigen nur, solange genau diese Anfrage offen ist; entschied jemand in der App oder
        // wurde neu freigegeben, zeigt der Link nur noch den Stand
        return loadFolder(tx, row.org_id, first.id, (state) => ({
          release: false,
          defer: false,
          confirm: state === 'freigegeben' && first.requested && row.status === 'open',
        }));
      },
    );
    return confirmLinkViewSchema.parse({ ...view, value });
  }

  /**
   * WK-01 (K4-c.4, E-K4-1, E-K4-14): das Controlling bestätigt per Link, R5 nur auf Angabe, oder
   * „Etwas stimmt nicht“ mit Grund. Erst die Entscheidung, dann ist der Link genutzt.
   */
  async confirmValue(
    token: string,
    session: string | null,
    input: ConfirmValue,
  ): Promise<ConfirmLinkView> {
    if (!tokenPattern.test(token)) throw notFound();
    if (!session) throw databaseErrors.confirm_session?.() ?? notFound();
    const row = await this.row(token, session);
    this.open(row);
    if (row.purpose !== 'value_confirmation') {
      throw databaseErrors.confirm_result_invalid?.() ?? notFound();
    }
    // Ohne gültige Sitzung nennt der Link keine Anfrage; die Seite meldet sich dann neu an
    const validationId = row.objects?.[0];
    if (row.stage !== 'ready' || !validationId) {
      throw databaseErrors.confirm_session?.() ?? notFound();
    }
    await this.validations.decideByLink(
      row.org_id,
      { userId: `link:${row.link_id}`, name: row.name },
      validationId,
      input.result === 'confirmed'
        ? { decision: 'approved', comment: null, realized: input.realized }
        : { decision: 'rejected', comment: input.reason },
    );
    await translated(() =>
      this.store.finishValue(
        hash(token),
        hash(session),
        input.result,
        input.result === 'declined' ? input.reason : null,
      ),
    );
    return this.view(token, null);
  }

  /**
   * WZ-01 (K8-b.3, T8-16): Antwort auf die Roadmap-Anfrage per Link, nur mit Sitzung, einmal. Die
   * Antwort steht danach als Quelle in Teil 2 der Strategie und als Beleg der Annahmen.
   */
  async answerRoadmap(
    token: string,
    session: string | null,
    input: RoadmapAnswer,
  ): Promise<ConfirmLinkView> {
    if (!tokenPattern.test(token)) throw notFound();
    if (!session) throw databaseErrors.confirm_session?.() ?? notFound();
    const row = await this.row(token, session);
    this.open(row);
    const requestId = row.objects?.[0];
    if (row.purpose !== 'roadmap') throw databaseErrors.confirm_result_invalid?.() ?? notFound();
    if (row.stage !== 'ready' || !requestId) throw databaseErrors.confirm_session?.() ?? notFound();
    const answered = await this.tenant.run(
      { userId: systemUser, organizationId: row.org_id },
      async (tx) => {
        const [request] = (
          await tx.execute<{ fields: unknown }>(sql`
            select fields from roadmap_request
            where id = ${requestId} and relationship_id = ${row.relationship_id}
              and status = 'angefragt' and visibility = 'shared'`)
        ).rows;
        if (!request) return false;
        // Nur Felder der Anfrage, leere weglassen
        const keys = new Set(
          (Array.isArray(request.fields) ? request.fields : []).flatMap((field) =>
            typeof field === 'object' && field && 'key' in field ? [String(field.key)] : [],
          ),
        );
        const answer = Object.fromEntries(
          Object.entries(input.answer).filter(([key, value]) => keys.has(key) && value !== ''),
        );
        if (Object.keys(answer).length === 0) return false;
        await tx.execute(sql`
          update roadmap_request set status = 'beantwortet', answer = ${JSON.stringify(answer)}::jsonb,
            answered_at = ${currentTime()}, answered_by = ${row.name}
          where id = ${requestId}`);
        return true;
      },
    );
    if (!answered) throw databaseErrors.confirm_result_invalid?.() ?? notFound();
    await translated(() => this.store.finishValue(hash(token), hash(session), 'confirmed', null));
    return this.view(token, null);
  }

  /**
   * E-K0-06: Einmalcode an die Adresse der Person, über die Ausgangspost des Käufers. Gespeichert
   * ist nur sein Hash; der Code steht nur in der Mail.
   */
  async requestCode(token: string): Promise<ConfirmCodeSent> {
    if (!tokenPattern.test(token)) throw notFound();
    const code = randomInt(0, 1_000_000).toString().padStart(6, '0');
    const target = await translated(() => this.store.setCode(hash(token), hash(code)));
    if (!target) throw notFound();
    await this.tenant.run({ userId: systemUser, organizationId: target.org_id }, (tx) =>
      auditedChange(
        tx,
        { userId: systemUser, name: 'Reziproq', organizationId: target.org_id },
        confirmLinkAudit,
        async () => ({
          objectId: target.link_id,
          relationshipId: target.relationship_id,
          action: 'updated' as const,
          email: this.email.prepare({
            template: 'confirm_code',
            locale: 'de',
            recipient: target.email,
            firstName: target.name.slice(0, 80),
            title: code,
            sender: target.buyer.slice(0, 120),
          }),
          result: undefined,
        }),
      ),
    );
    return { emailHint: emailHint(target.email) };
  }

  /** Code prüfen; stimmt er, kommen die Optionen für den Passkey (5 Minuten) */
  async checkCode(token: string, code: string): Promise<ConfirmRegistration> {
    const row = await this.row(token);
    this.open(row);
    const options = await registrationOptions({
      id: row.link_id,
      name: row.name,
      email: row.email,
    });
    const result = await translated(() =>
      this.store.checkCode(hash(token), hash(code), options.challenge),
    );
    if (result !== 'ok') throw codeErrors[result]();
    return { registration: options as unknown as Record<string, unknown> };
  }

  /** Den Passkey anlegen: nur mit der Challenge aus dem richtigen Code; danach eine Sitzung */
  async registerPasskey(token: string, response: Record<string, unknown>): Promise<ConfirmSession> {
    const row = await this.row(token);
    this.open(row);
    if (row.stage !== 'passkey' || !row.challenge) throw renewLogin();
    const credential = await verifyRegistration(response, row.challenge);
    if (!credential) throw invalidPasskey();
    const session = randomBytes(32).toString('base64url');
    await translated(() =>
      this.store.createPasskey({
        tokenHash: hash(token),
        challenge: row.challenge ?? '',
        credentialId: credential.id,
        publicKey: credential.publicKey,
        counter: credential.counter,
        transports: credential.transports,
        sessionHash: hash(session),
      }),
    );
    return { session };
  }

  /** Mit dem Passkey des Links anmelden: erst die Optionen, dann die Antwort des Geräts */
  async loginOptions(token: string): Promise<ConfirmAuthentication> {
    const row = await this.row(token);
    this.open(row);
    if (row.credentials.length === 0) throw databaseErrors.confirm_no_passkey?.() ?? notFound();
    const options = await authenticationOptions(row.credentials);
    await translated(() => this.store.prepareLogin(hash(token), options.challenge));
    return { authentication: options as unknown as Record<string, unknown> };
  }

  async login(token: string, response: Record<string, unknown>): Promise<ConfirmSession> {
    const row = await this.row(token);
    this.open(row);
    if (!row.challenge) throw renewLogin();
    const credential = row.credentials.find((entry) => entry.id === response.id);
    if (!credential) throw invalidPasskey();
    const counter = await verifyAuthentication(response, row.challenge, credential);
    if (counter === null) throw invalidPasskey();
    const session = randomBytes(32).toString('base64url');
    await translated(() =>
      this.store.login({
        tokenHash: hash(token),
        challenge: row.challenge ?? '',
        credentialId: credential.id,
        counter,
        sessionHash: hash(session),
      }),
    );
    return { session };
  }

  /**
   * BL-01 Regeln 3 und 6: alle Zusagen des Links bestätigen oder „Etwas stimmt nicht“ mit Grund.
   * Nur mit der Sitzung aus dem Passkey; danach zeigt der Link „bereits bestätigt“ mit Datum.
   */
  async finish(
    token: string,
    session: string | null,
    result: 'confirmed' | 'declined',
    reason: string | null,
  ): Promise<ConfirmLinkView> {
    if (!tokenPattern.test(token)) throw notFound();
    if (!session) throw databaseErrors.confirm_session?.() ?? notFound();
    // BE-01: Ein Link für Beiträge bestätigt nichts; er sendet nur den Beitrag
    if ((await this.row(token)).purpose !== 'commitment') {
      throw databaseErrors.confirm_result_invalid?.() ?? notFound();
    }
    const done = await translated(() =>
      this.store.finish(hash(token), hash(session), result, reason),
    );
    if (!done) throw notFound();
    return this.view(token, null);
  }
}
