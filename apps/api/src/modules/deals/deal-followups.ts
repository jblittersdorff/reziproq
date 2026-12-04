import { Inject, Injectable, Logger } from '@nestjs/common';
import { auditedChange, currentTime, sql, type TenantTransaction } from '@reziproq/db';
import type { DealOfferKind, DealTerm } from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import { workerLevelFor } from '../agents/worker-levels.js';
import { commitmentAudit } from '../audit/audited-objects.js';
import { berlinDate } from '../today/berlin.js';
import { recordDone } from '../today/erledigt.js';
import { agreedTerms, dealStatus, dueOf } from './deal-state.js';

const workerKey = 'deal_followup';

/** Wo die Folgen eines Deals entstehen: beim Käufer, für die Person, die zuletzt für ihn sandte */
export interface FollowupTarget {
  buyerOrgId: string;
  person: string;
  relationshipId: string;
  dealId: string;
}

type OfferRow = {
  side: 'buyer' | 'supplier';
  kind: DealOfferKind;
  terms: DealTerm[];
  sent_by: string;
  sent_by_name: string;
  sent_at: Date | string;
  second_required: boolean;
  second_by: string | null;
  second_at: Date | string | null;
};

const stamp = (value: Date | string) => new Date(value).toISOString();

/**
 * Folgen eines geltenden Deals (DL-01 Schritt 7, K5-c.3, E-K5-15): Die Aufgabe „Folgen aus Deals“
 * des Käufers legt je vereinbarter Bedingung eine Zusage an, auf Stufe Erledigen und rücknehmbar in
 * Erledigt. Die Zusagen gehören dem Käufer, sind geteilt und von beiden Seiten bestätigt, denn
 * bindend war schon der Deal (Token beider Seiten, T5-19). Läuft in der Sitzung der Person des
 * Käufers, die zuletzt für ihn gesendet hat; so schreibt keine Sitzung des Lieferanten beim Käufer.
 * Je Deal genau einmal, auch nach dem Zurücknehmen.
 */
@Injectable()
export class DealFollowups {
  private readonly logger = new Logger(DealFollowups.name);

  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  /** Gibt die Zahl angelegter Zusagen zurück; ein Fehler hält den Deal nicht auf */
  async run(target: FollowupTarget): Promise<number> {
    try {
      return await this.tenant.run(
        { userId: target.person, organizationId: target.buyerOrgId },
        (tx) => this.runIn(tx, target),
      );
    } catch (error) {
      this.logger.warn(
        `Folgen aus Deal ${target.dealId}: ${error instanceof Error ? error.message : 'Fehler'}`,
      );
      return 0;
    }
  }

  private async runIn(tx: TenantTransaction, target: FollowupTarget): Promise<number> {
    const person = { orgId: target.buyerOrgId, userId: target.person };
    if ((await workerLevelFor(tx, person, workerKey)) !== 'do') return 0;
    // Zwei gleichzeitige Bestätigungen legen die Folgen nur einmal an
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${`deal_followup:${target.dealId}`}, 0))`,
    );
    const [done] = (
      await tx.execute<{ id: string }>(sql`
        select id from agent_run
        where org_id = ${target.buyerOrgId} and context_type = 'deal'
          and context_id = ${target.dealId}
        limit 1`)
    ).rows;
    if (done) return 0;
    const [deal] = (
      await tx.execute<{ title: string }>(sql`
        select d.title from deal d
        join relationship r on r.id = d.relationship_id
          and r.buyer_org_id = ${target.buyerOrgId} and r.status = 'active'
        where d.id = ${target.dealId} and d.relationship_id = ${target.relationshipId}
          and d.visibility = 'shared'`)
    ).rows;
    if (!deal) return 0;
    const offers = (
      await tx.execute<OfferRow>(sql`
        select side, kind, terms, sent_by, sent_by_name, sent_at, second_required, second_by,
          second_at
        from deal_offer where deal_id = ${target.dealId} and visibility = 'shared'
        order by version`)
    ).rows;
    const status = dealStatus(
      offers.map((offer) => ({
        kind: offer.kind,
        secondPending: offer.second_required && offer.second_at === null,
      })),
    );
    const terms = agreedTerms(offers);
    const lastOf = (side: 'buyer' | 'supplier') =>
      [...offers].reverse().find((offer) => offer.side === side);
    const buyer = lastOf('buyer');
    const supplier = lastOf('supplier');
    if (status !== 'gilt' || terms.length === 0 || !buyer || !supplier) return 0;
    const today = berlinDate(currentTime());
    const actor = {
      userId: target.person,
      name: buyer.sent_by_name,
      organizationId: target.buyerOrgId,
    };
    const ids: string[] = [];
    for (const term of terms) {
      const owner =
        term.side === 'buyer'
          ? { id: buyer.sent_by, name: buyer.sent_by_name }
          : { id: null, name: supplier.sent_by_name };
      const dueOn = dueOf(term.from, today);
      const title = term.text.slice(0, 200);
      const id = await auditedChange(tx, actor, commitmentAudit, async () => {
        const [row] = (
          await tx.execute<{ id: string }>(sql`
            insert into commitment (relationship_id, owner_org_id, visibility, side, title,
              owner_user_id, owner_name, due_on, source_type, source_ref, origin, origin_user_id,
              confirm_state, buyer_confirmed_by, buyer_confirmed_at, supplier_confirmed_by,
              supplier_confirmed_at, created_by, created_by_name)
            values (${target.relationshipId}, ${target.buyerOrgId}, 'shared', ${term.side},
              ${title}, ${owner.id}, ${owner.name}, ${dueOn}::date, 'deal', ${target.dealId},
              'reziproq', ${target.person}, 'both_confirmed', ${buyer.sent_by},
              ${stamp(buyer.sent_at)}::timestamptz, ${supplier.second_by ?? supplier.sent_by},
              ${stamp(supplier.second_at ?? supplier.sent_at)}::timestamptz, ${target.person},
              ${buyer.sent_by_name})
            returning id`)
        ).rows;
        if (!row) throw new Error('Zusage nicht angelegt');
        return {
          objectId: row.id,
          relationshipId: target.relationshipId,
          action: 'created' as const,
          after: { title, owner_name: owner.name, due_on: dueOn, status: 'open' },
          result: row.id,
        };
      });
      ids.push(id);
    }
    await recordDone(tx, {
      orgId: target.buyerOrgId,
      userId: target.person,
      workerKey,
      relationshipId: target.relationshipId,
      contextType: 'deal',
      contextId: target.dealId,
      undo: {
        kind: 'deal_commitments',
        dealId: target.dealId,
        dealTitle: deal.title,
        relationshipId: target.relationshipId,
        commitmentIds: ids,
      },
    });
    return ids.length;
  }
}
