import { Global, Inject, Injectable, Module, type OnApplicationShutdown } from '@nestjs/common';
import {
  apiDatabaseUrl,
  createDatabase,
  type Database,
  sql,
  type TenantSession,
  type TenantTransaction,
  withTenant,
} from '@reziproq/db';
import type { OrgRole, UserLocale } from '@reziproq/shared';

// Die API verbindet sich als reziproq_api: nicht Eigentümer der Tabellen, ohne Sonderrechte
// (PLT-02). Die Verbindung selbst verlässt dieses Modul nicht. Module kommen an Daten nur über
// TenantDatabase (Mandanten-Session) oder über die eng gefassten Funktionen in AccountStore.
// Dass kein Modul die Verbindung direkt nutzt, prüft common/database.module.test.ts.

export const DATABASE = Symbol('DATABASE');

@Injectable()
class DatabaseConnection implements OnApplicationShutdown {
  readonly connection = createDatabase(apiDatabaseUrl());

  async onApplicationShutdown() {
    await this.connection.pool.end();
  }
}

/** Mandanten-Session: Jede Abfrage auf Fachdaten läuft mit gesetztem app.user_id und app.org_id. */
@Injectable()
export class TenantDatabase {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  run<T>(
    session: TenantSession,
    work: (tx: TenantTransaction) => Promise<T>,
    options?: { readOnly?: boolean },
  ): Promise<T> {
    return withTenant(this.db, session, work, options);
  }
}

/** Organisation einer Person, wie sie vor der Mandanten-Session feststeht. */
export type AccountOrganization = {
  id: string;
  name: string;
  country: string | null;
  /** Feature buyer: darf Käuferfunktionen nutzen (PLT-02). */
  buyer: boolean;
};

export interface AccountSync {
  userId: string;
  name: string;
  givenName: string | null;
  email: string;
  zitadelOrgId: string | null;
  login: boolean;
  /** Rollen aus dem Token; nur für die einmalige Übernahme beim Login (PLT-05). */
  tokenRoles: readonly string[];
  /** Browsersprache beim Login; gilt nur, solange keine Sprache gespeichert ist (PLT-09). */
  browserLocale: UserLocale | null;
  /** IN-02: Anmeldung über die Firmen-Domain; nur beim Anlegen einer neuen Person wirksam */
  sso?:
    | {
        defaultRole: OrgRole;
        pending: boolean;
        identity: { provider: 'entra' | 'google'; subject: string };
      }
    | null
    | undefined;
}

/** Organisation einer Person mit ihrer Rolle darin (PLT-05). */
export interface AccountMembership {
  organization: AccountOrganization;
  orgRole: OrgRole;
  isControlling: boolean;
  /** IN-02: über die Firmen-Domain angelegt und noch nicht von einem Admin freigegeben */
  approvalPending: boolean;
}

/** IN-02: Anmeldung über Microsoft oder Google einer Organisation */
export interface OrganizationSso {
  provider: 'entra' | 'google';
  tenantId: string | null;
  hostedDomain: string | null;
  domains: string[];
  defaultRole: OrgRole;
  passwordLoginAllowed: boolean;
}

/**
 * Was vor der Mandanten-Session passieren muss: Login, eigene Organisation, Betreiber-Zugang.
 * Läuft über Datenbankfunktionen mit genau diesen Rechten (drizzle/0007_organisationen.sql).
 */
@Injectable()
export class AccountStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async syncUser(user: AccountSync): Promise<void> {
    await this.db.execute(sql`select app_nutzer_synchronisieren(
      ${user.userId}, ${user.name}, ${user.givenName}, ${user.email}, ${user.zitadelOrgId},
      ${user.login}, ${`{${user.tokenRoles.join(',')}}`}::text[], ${user.browserLocale},
      ${user.sso?.defaultRole ?? null}, ${user.sso?.pending ?? null},
      ${user.sso?.identity.provider ?? null}, ${user.sso?.identity.subject ?? null}
    )`);
  }

  /** IN-02: aktive Anmeldung über Microsoft oder Google zur Zitadel-Organisation der Person */
  async ssoOfOrganization(zitadelOrgId: string): Promise<OrganizationSso[]> {
    const result = await this.db.execute<{
      provider: 'entra' | 'google';
      tenant_id: string | null;
      hosted_domain: string | null;
      domains: string[];
      default_role: OrgRole;
      password_login_allowed: boolean;
    }>(sql`select * from app_sso_der_organisation(${zitadelOrgId})`);
    return result.rows.map((row) => ({
      provider: row.provider,
      tenantId: row.tenant_id,
      hostedDomain: row.hosted_domain,
      domains: row.domains,
      defaultRole: row.default_role,
      passwordLoginAllowed: row.password_login_allowed,
    }));
  }

  /** IN-02: Anmeldung über Microsoft oder Google für eine bestätigte Domain (Anmeldeseite, Sperre) */
  async ssoOfDomain(
    domain: string,
  ): Promise<
    { provider: 'entra' | 'google'; passwordLoginAllowed: boolean; idpRef: string | null }[]
  > {
    const result = await this.db.execute<{
      provider: 'entra' | 'google';
      password_login_allowed: boolean;
      idp_ref: string | null;
    }>(sql`select * from app_sso_der_domain(${domain})`);
    return result.rows.map((row) => ({
      provider: row.provider,
      passwordLoginAllowed: row.password_login_allowed,
      idpRef: row.idp_ref,
    }));
  }

  /** IN-02: Person zu einer externen Identität (Anbieter + Subject) */
  async identityOwner(provider: string, subject: string): Promise<string | null> {
    const result = await this.db.execute<{ owner: string | null }>(
      sql`select app_identitaet(${provider}, ${subject}) as owner`,
    );
    return result.rows[0]?.owner ?? null;
  }

  /** Gespeicherte Sprache (PLT-09); ohne gespeicherte Sprache Deutsch. */
  async localeOf(userId: string): Promise<UserLocale> {
    const result = await this.db.execute<{ locale: UserLocale }>(
      sql`select app_sprache_des_nutzers(${userId}) as locale`,
    );
    return result.rows[0]?.locale ?? 'de';
  }

  /** Nur die eigene Sprache: userId kommt aus dem geprüften Token. */
  async setLocale(userId: string, locale: UserLocale): Promise<void> {
    await this.db.execute(sql`select app_sprache_setzen(${userId}, ${locale})`);
  }

  /** DM-01: Demo-Uhr einer Organisation; null, wenn sie kein Demo-Mandant ist oder keine Uhr hat. */
  async demoNowOf(orgId: string): Promise<Date | null> {
    const result = await this.db.execute<{ demo_now: string | Date | null }>(
      sql`select app_org_demo_now(${orgId}::uuid) as demo_now`,
    );
    const value = result.rows[0]?.demo_now ?? null;
    return value === null ? null : new Date(value);
  }

  async membershipOf(userId: string): Promise<AccountMembership | null> {
    const result = await this.db.execute<
      AccountOrganization & {
        org_role: OrgRole;
        is_controlling: boolean;
        approval_pending: boolean;
      }
    >(
      sql`select id, name, country, buyer, org_role, is_controlling, approval_pending from app_organisation_des_nutzers(${userId})`,
    );
    const row = result.rows[0];
    if (!row) return null;
    const { org_role, is_controlling, approval_pending, ...organization } = row;
    return {
      organization,
      orgRole: org_role,
      isControlling: is_controlling,
      approvalPending: approval_pending,
    };
  }

  /** DM-01 (K1-b.2): Ist die Organisation ein Demo-Mandant? */
  async isDemoOrganization(orgId: string): Promise<boolean> {
    const result = await this.db.execute<{ yes: boolean }>(
      sql`select app_org_is_demo(${orgId}::uuid) as yes`,
    );
    return result.rows[0]?.yes === true;
  }

  /** DM-01, E-K0-05 (K1-b.2): Personen der Demo-Mandanten, nie andere */
  async demoPersons(): Promise<
    { id: string; name: string; orgId: string; orgName: string; orgRole: OrgRole; buyer: boolean }[]
  > {
    const result = await this.db.execute<{
      id: string;
      name: string;
      org_id: string;
      org_name: string;
      org_role: OrgRole;
      buyer: boolean;
    }>(sql`select id, name, org_id, org_name, org_role, buyer from app_demo_personen()`);
    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      orgId: row.org_id,
      orgName: row.org_name,
      orgRole: row.org_role,
      buyer: row.buyer,
    }));
  }

  /** Betreiber-Team von Reziproq (UMB-01): nur das Flag in der Datenbank zählt. */
  async isOperator(userId: string): Promise<boolean> {
    const result = await this.db.execute<{ yes: boolean }>(
      sql`select app_ist_betreiber(${userId}) as yes`,
    );
    return result.rows[0]?.yes === true;
  }

  /** Organisationen mit Käuferfunktionen: die Kunden, in die ein Betreiber wechseln kann. */
  async customers(): Promise<{ id: string; name: string; country: string | null }[]> {
    const result = await this.db.execute<{ id: string; name: string; country: string | null }>(
      sql`select id, name, country from app_betreiber_kunden()`,
    );
    return result.rows;
  }

  async recordSupportAccess(userId: string, organizationId: string | null, action: string) {
    await this.db.execute(
      sql`select app_betreiber_protokoll(${userId}, ${organizationId}::uuid, ${action})`,
    );
  }
}

/**
 * Zeile aus app_einladung_lesen (LIF-01a): status open, expired, used oder revoked. Erster Link oder
 * Link der Erinnerung (K2-f.4).
 */
export interface InvitationLookup {
  status: 'open' | 'expired' | 'used' | 'revoked';
  customer: string;
  sro: string | null;
  supplier: string;
  supplier_org_id: string;
  zitadel_org_id: string | null;
  email: string;
  expires_at: Date | string;
  kam_taken: boolean;
  /** K2-f.4 (E-K2-49): wer einlädt und die vorgeschlagene Rolle */
  inviter: string | null;
  team_role_suggested: 'sro' | 'sponsor' | 'member' | null;
}

/**
 * Einladung ohne Login lesen und annehmen (LIF-01a), nur über app_einladung_lesen und
 * app_einladung_annehmen. Beide bekommen den SHA-256 des Tokens, nie den Token.
 */
@Injectable()
export class InvitationStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async lookup(tokenHash: string): Promise<InvitationLookup | null> {
    const result = await this.db.execute<InvitationLookup & Record<string, unknown>>(
      sql`select * from app_einladung_lesen(${tokenHash})`,
    );
    return result.rows[0] ?? null;
  }

  async accept(input: {
    tokenHash: string;
    userId: string;
    name: string;
    givenName: string;
    email: string;
    zitadelOrgId: string;
    teamRole: string;
    locale: UserLocale;
  }): Promise<void> {
    await this.db.execute(sql`
      select * from app_einladung_annehmen(
        ${input.tokenHash}, ${input.userId}, ${input.name}, ${input.givenName}, ${input.email},
        ${input.zitadelOrgId}, ${input.teamRole}, ${input.locale}
      )
    `);
  }
}

/** PUL-02b: Zeile aus app_umfrage_lesen. */
export interface SurveyLinkRow {
  status: 'open' | 'used' | 'expired';
  kind: 'pulse' | 'annual';
  due_date: string;
  side: 'buyer' | 'supplier';
  buyer: string;
  supplier: string;
  questions: unknown;
}

/**
 * Beantworten ohne Anmeldung (PUL-02b): genau zwei Funktionen als reziproq_umfrage. Sie kennen nur
 * den Hash des Tokens und schreiben einen Antwortbogen ohne Bezug zur Person.
 */
@Injectable()
export class SurveyLinkStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async read(tokenHash: string): Promise<SurveyLinkRow | null> {
    const result = await this.db.execute<SurveyLinkRow & Record<string, unknown>>(
      sql`select status, kind, due_date::text as due_date, side, buyer, supplier, questions
          from app_umfrage_lesen(${tokenHash})`,
    );
    return result.rows[0] ?? null;
  }

  async submit(tokenHash: string, answers: unknown, comment: string | null): Promise<void> {
    await this.db.execute(
      sql`select app_umfrage_absenden(${tokenHash}, ${JSON.stringify(answers)}::jsonb, ${comment})`,
    );
  }
}

/**
 * QBR-04, ZQ-01: Für welche Organisationen der tägliche Erinnerungs-Job eine Mandanten-Session
 * öffnet: fällige Zusagen und Aufgaben. app_zusagen_due_orgs liefert nur IDs (Lieferant mit Kunde),
 * keine Inhalte.
 */
@Injectable()
export class ActionDueStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async organizations(
    from: string,
    to: string,
  ): Promise<{ orgId: string; customerOrgId: string | null }[]> {
    const result = await this.db.execute<{ org_id: string; customer_org_id: string | null }>(
      sql`select org_id::text, customer_org_id::text from app_zusagen_due_orgs(${from}::date, ${to}::date)`,
    );
    return result.rows.map((row) => ({ orgId: row.org_id, customerOrgId: row.customer_org_id }));
  }

  /** FS-01: Käufer mit aktiven Beziehungen, für den täglichen Hinweis-Job; nur IDs. */
  async hintOrganizations(): Promise<string[]> {
    const result = await this.db.execute<{ org_id: string }>(
      sql`select org_id::text from app_hint_orgs()`,
    );
    return result.rows.map((row) => row.org_id);
  }
}

/**
 * IN-01: Was die Integrationsschicht vor der Mandanten-Session braucht: zu einem Webhook-Pfad
 * Organisation und Verbindung, für den Job „Erneuern“ die Organisationen mit aktiven Verbindungen.
 * Nur IDs, über Datenbankfunktionen mit genau diesen Rechten (drizzle/0111, 0112).
 */
@Injectable()
export class IntegrationStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async hook(token: string): Promise<{ orgId: string; connectionId: string } | null> {
    const result = await this.db.execute<{ org_id: string; connection_id: string }>(
      sql`select org_id::text, connection_id::text from app_inbound_hook(${token})`,
    );
    const row = result.rows[0];
    return row ? { orgId: row.org_id, connectionId: row.connection_id } : null;
  }

  /** IN-07: Schlüssel der Import-API zum Hash; nur IDs, Objektarten und Widerruf (drizzle/0113) */
  async apiKey(hash: string): Promise<{
    id: string;
    orgId: string;
    scopes: string[];
    createdBy: string;
    revoked: boolean;
  } | null> {
    const result = await this.db.execute<{
      id: string;
      org_id: string;
      scopes: string[];
      created_by: string;
      revoked_at: string | null;
    }>(
      sql`select id::text, org_id::text, scopes, created_by, revoked_at from app_api_key(${hash})`,
    );
    const row = result.rows[0];
    return row
      ? {
          id: row.id,
          orgId: row.org_id,
          scopes: row.scopes,
          createdBy: row.created_by,
          revoked: row.revoked_at !== null,
        }
      : null;
  }

  async organizations(): Promise<string[]> {
    const result = await this.db.execute<{ org_id: string }>(
      sql`select org_id::text from app_connection_orgs()`,
    );
    return result.rows.map((row) => row.org_id);
  }
}

// BL-01 (K2-d.5): Zugriff ohne Login nur über die Funktionen app_bestaetigen_* (Migration 0152) als
// reziproq_bestaetigen. Sie kennen nur die SHA-256 von Token, Code und Sitzung.

export interface StoredCredential {
  id: string;
  publicKey: string;
  counter: number;
  transports: string[];
}

export interface StoredCommitment {
  id: string;
  title: string;
  side: 'buyer' | 'supplier';
  ownerName: string;
  dueOn: string;
  status: string;
  confirmState: string;
}

export interface LinkRow {
  link_id: string;
  org_id: string;
  relationship_id: string;
  status: 'open' | 'used' | 'expired';
  stage: 'code' | 'passkey' | 'login' | 'ready';
  name: string;
  email: string;
  buyer: string;
  supplier: string;
  sender: string | null;
  mail_sent_at: Date | null;
  expires_at: Date;
  used_at: Date | null;
  result: 'confirmed' | 'declined' | null;
  /** Nur für die Prüfung auf dem Server, nie für die Seite */
  challenge: string | null;
  credentials: StoredCredential[];
  commitments: StoredCommitment[] | null;
  /** BE-01 (K3-c.3): Zweck des Links und bei Beiträgen die Anfragen der Person */
  purpose: 'commitment' | 'contribution' | 'value_confirmation' | 'roadmap';
  contributions: Record<string, unknown>[] | null;
  /** WK-01 (K4-c.4): beim Wert die Anfrage (initiative_validation), nur mit Sitzung */
  objects: string[] | null;
  /** PR-01 (K3-e.4): Termin, aus dessen Protokoll die Zusagen stammen */
  meeting_title: string | null;
  meeting_starts_at: Date | null;
}

export interface CodeTarget {
  link_id: string;
  org_id: string;
  relationship_id: string;
  name: string;
  email: string;
  buyer: string;
}

export interface FinishedLink {
  link_id: string;
  org_id: string;
  relationship_id: string;
  created_by: string;
  name: string;
  result: 'confirmed' | 'declined';
  confirmed: number;
}

@Injectable()
export class ConfirmLinkStore {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async read(tokenHash: string, sessionHash: string | null): Promise<LinkRow | null> {
    const result = await this.db.execute<LinkRow & Record<string, unknown>>(
      sql`select * from app_bestaetigen_lesen(${tokenHash}, ${sessionHash})`,
    );
    return result.rows[0] ?? null;
  }

  async setCode(tokenHash: string, codeHash: string): Promise<CodeTarget | null> {
    const result = await this.db.execute<CodeTarget & Record<string, unknown>>(
      sql`select * from app_bestaetigen_code_setzen(${tokenHash}, ${codeHash})`,
    );
    return result.rows[0] ?? null;
  }

  async checkCode(
    tokenHash: string,
    codeHash: string,
    challenge: string,
  ): Promise<'ok' | 'wrong' | 'expired' | 'locked'> {
    const result = await this.db.execute<{ result: 'ok' | 'wrong' | 'expired' | 'locked' }>(
      sql`select app_bestaetigen_code_pruefen(${tokenHash}, ${codeHash}, ${challenge}) as result`,
    );
    return result.rows[0]?.result ?? 'expired';
  }

  async createPasskey(input: {
    tokenHash: string;
    challenge: string;
    credentialId: string;
    publicKey: string;
    counter: number;
    transports: string[];
    sessionHash: string;
  }): Promise<void> {
    await this.db.execute(sql`
      select app_bestaetigen_passkey_anlegen(${input.tokenHash}, ${input.challenge},
        ${input.credentialId}, ${input.publicKey}, ${input.counter},
        ${JSON.stringify(input.transports)}::jsonb, ${input.sessionHash})`);
  }

  async prepareLogin(tokenHash: string, challenge: string): Promise<void> {
    await this.db.execute(sql`select app_bestaetigen_anmeldung(${tokenHash}, ${challenge})`);
  }

  async login(input: {
    tokenHash: string;
    challenge: string;
    credentialId: string;
    counter: number;
    sessionHash: string;
  }): Promise<void> {
    await this.db.execute(sql`
      select app_bestaetigen_anmelden(${input.tokenHash}, ${input.challenge}, ${input.credentialId},
        ${input.counter}, ${input.sessionHash})`);
  }

  /** BE-01 (K3-c.3): „Beitrag senden“ mit den Werten je Anfrage */
  async sendContribution(
    tokenHash: string,
    sessionHash: string,
    answers: Record<string, Record<string, string>>,
    files: {
      contributionId: string;
      documentId: string;
      title: string;
      fileName: string;
      kind: string;
      mime: string;
      size: number;
      fileKey: string;
      fileHash: string;
      pages: number;
      status: string;
      pageTexts: {
        page: number;
        title: string | null;
        text: string;
        hidden: boolean;
        fontsReplaced: string[];
      }[];
    }[] = [],
  ): Promise<{ link_id: string; answered: number } | null> {
    // K3-d.2: Dateien mit ihren Seiten; die Funktion prüft Anfrage und Schlüssel der Ablage
    const payload = files.map(({ pageTexts, ...file }) => ({ ...file, pageList: pageTexts }));
    const rows = await this.db.execute<{ link_id: string; answered: number }>(sql`
      select link_id, answered from app_beitrag_senden(${tokenHash}, ${sessionHash},
        ${JSON.stringify(answers)}::jsonb, ${JSON.stringify(payload)}::jsonb)`);
    return rows.rows[0] ?? null;
  }

  async finish(
    tokenHash: string,
    sessionHash: string,
    result: 'confirmed' | 'declined',
    reason: string | null,
  ): Promise<FinishedLink | null> {
    const rows = await this.db.execute<FinishedLink & Record<string, unknown>>(sql`
      select * from app_bestaetigen_abschliessen(${tokenHash}, ${sessionHash}, ${result}, ${reason})`);
    return rows.rows[0] ?? null;
  }

  /** WK-01 (K4-c.4): Link des Controllings abschließen; die Entscheidung trifft danach die API */
  async finishValue(
    tokenHash: string,
    sessionHash: string,
    result: 'confirmed' | 'declined',
    reason: string | null,
  ): Promise<FinishedValueLink | null> {
    const rows = await this.db.execute<FinishedValueLink & Record<string, unknown>>(sql`
      select * from app_wert_link_abschliessen(${tokenHash}, ${sessionHash}, ${result}, ${reason})`);
    return rows.rows[0] ?? null;
  }
}

export interface FinishedValueLink {
  link_id: string;
  org_id: string;
  relationship_id: string;
  name: string;
  email: string;
  object_ids: string[];
}

@Global()
@Module({
  providers: [
    DatabaseConnection,
    {
      provide: DATABASE,
      useFactory: (conn: DatabaseConnection): Database => conn.connection.db,
      inject: [DatabaseConnection],
    },
    TenantDatabase,
    AccountStore,
    InvitationStore,
    SurveyLinkStore,
    ConfirmLinkStore,
    ActionDueStore,
    IntegrationStore,
  ],
  exports: [
    TenantDatabase,
    AccountStore,
    InvitationStore,
    SurveyLinkStore,
    ConfirmLinkStore,
    ActionDueStore,
    IntegrationStore,
  ],
})
export class DatabaseModule {}
