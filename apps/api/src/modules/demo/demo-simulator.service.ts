import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { hollmannSuppliers, supplierPeople } from '@reziproq/db';
import type { Deal, DealTerm, DemoSimulatorStep } from '@reziproq/shared';
import { AccountStore } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { DealsService } from '../deals/deals.service.js';

const notFound = () => new NotFoundException({ statusCode: 404, code: 'nicht_gefunden' });

/** Drehbuch „Deal Rheintal“ (SI-01): der Vorschlag von Rheintal, wie Kim Kaiser ihn sendet */
export const dealRheintal = {
  title: 'Prognose gegen Preis',
  terms: [
    { side: 'supplier', text: 'Preis −1,5 % auf alle Teile', from: 'ab 01.04.2027' },
    { side: 'supplier', text: 'Lieferzeit 6 statt 8 Wochen', from: 'ab 01.04.2027' },
    { side: 'buyer', text: 'Prognose 12 Monate, davon 6 verbindlich', from: 'ab Januar 2027' },
  ] satisfies DealTerm[],
  reason:
    'Eure Eilabrufe kosten uns in zwölf Monaten 70 bis 100 T€. Mit einer verbindlichen Prognose planen wir Laminat und SMT-Linie 2 voraus und geben den Vorteil im Preis weiter.',
  /** Kostenspanne der Eilabrufe, die Rheintal teilt (LA-01 KN-49), in Cent */
  rangeCents: { low: 7_000_000, high: 10_000_000 },
  value: { amountCents: 6_300_000, currency: 'EUR' },
} as const;

/**
 * SI-01 KN-58 (K5-g.1, E-K5-29): der Simulator als Drehbuch-Spieler. Er handelt als Kim Kaiser mit
 * genau ihren Rechten (wie ihre Demo-Sitzung) über die echten Dienste: Vorschlag senden, Spanne
 * teilen, bestätigen. Was er sieht, sieht ihre Sitzung: `shared` und Rheintals Seite, nie
 * `buyer_private` (T5-SI1). Nur im Demo-Mandanten.
 */
@Injectable()
export class DemoSimulatorService {
  constructor(
    @Inject(AccountStore) private readonly accounts: AccountStore,
    @Inject(DealsService) private readonly deals: DealsService,
  ) {}

  /** Die Rechte einer Person des Demo-Mandanten, wie ihre Demo-Sitzung sie hätte (E-K0-05) */
  private async actAs(userId: string): Promise<AuthContext> {
    const membership = await this.accounts.membershipOf(userId);
    if (!membership || !(await this.accounts.isDemoOrganization(membership.organization.id))) {
      throw notFound();
    }
    return {
      userId,
      accessToken: '',
      orgRole: membership.orgRole,
      isControlling: membership.isControlling,
      isOperator: false,
      tokenRoles: [],
      organization: membership.organization,
      demoSession: true,
    };
  }

  private relationship(): string {
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
    if (!rheintal) throw notFound();
    return rheintal.relationshipId;
  }

  /**
   * Der nächste Zug von Kim Kaiser: ohne laufenden Deal der Vorschlag mit geteilter Spanne
   * (Schritt 2), nach der Antwort von Hollmann die Bestätigung (Schritt 5). Sonst ist sie nicht am
   * Zug; dann geschieht nichts. Zweimal hintereinander geht also nichts doppelt (T5-22).
   */
  async next(options: { onlyRespond?: boolean } = {}): Promise<DemoSimulatorStep> {
    const kim = await this.actAs(supplierPeople.kimKaiser.id);
    const relationshipId = this.relationship();
    const list = await this.deals.list(kim, relationshipId, 'supplier');
    const running = list.deals.find(
      (deal) =>
        deal.title === dealRheintal.title && !['abgelehnt', 'zurueckgezogen'].includes(deal.status),
    );
    // Im Zwei-Fenster-Modus antwortet der Simulator nur; vorschlagen löst die Regie aus (Schritt 2)
    if (!running && options.onlyRespond) return { action: null, dealId: null, status: null };
    if (!running) {
      const proposed = await this.deals.propose(
        kim,
        relationshipId,
        {
          title: dealRheintal.title,
          terms: [...dealRheintal.terms],
          reason: dealRheintal.reason,
          answerDue: null,
          value: { ...dealRheintal.value },
          authorKind: 'mensch',
        },
        'supplier',
      );
      const shared = await this.shareRange(kim, relationshipId, proposed);
      return { action: 'vorschlag', dealId: shared.id, status: shared.status };
    }
    const deal = await this.deals.get(kim, relationshipId, running.id, 'supplier');
    if (deal.next.canConfirm) {
      const confirmed = await this.deals.answer(
        kim,
        relationshipId,
        deal.id,
        {
          kind: 'bestaetigung',
          terms: [],
          reason: null,
          value: null,
          authorKind: 'mensch',
          token: deal.token,
        },
        'supplier',
      );
      return { action: 'bestaetigung', dealId: confirmed.id, status: confirmed.status };
    }
    return { action: null, dealId: deal.id, status: deal.status };
  }

  /**
   * Stand des Drehbuchs aus Kims Sicht (nur was in der Mitte steht): der laufende Deal, sein Status
   * (abgeleitet aus den Fassungen) und ob es Zusagen daraus gibt
   */
  async dealState(): Promise<{
    dealId: string | null;
    status: Deal['status'] | null;
    followups: number;
  }> {
    const kim = await this.actAs(supplierPeople.kimKaiser.id);
    const relationshipId = this.relationship();
    const list = await this.deals.list(kim, relationshipId, 'supplier');
    const running = list.deals.find(
      (deal) =>
        deal.title === dealRheintal.title && !['abgelehnt', 'zurueckgezogen'].includes(deal.status),
    );
    if (!running) return { dealId: null, status: null, followups: 0 };
    const deal = await this.deals.get(kim, relationshipId, running.id, 'supplier');
    return { dealId: deal.id, status: deal.status, followups: deal.commitments.length };
  }

  /** Spanne der Eilabrufe teilen, wenn Kim es darf und sie noch nicht geteilt ist */
  private async shareRange(kim: AuthContext, relationshipId: string, deal: Deal): Promise<Deal> {
    if (!deal.next.canShareRange || deal.costRange) return deal;
    return this.deals.shareRange(kim, relationshipId, deal.id, {
      lowCents: dealRheintal.rangeCents.low,
      highCents: dealRheintal.rangeCents.high,
      token: deal.token,
    });
  }
}
