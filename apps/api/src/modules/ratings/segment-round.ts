import { ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import {
  type RoundSupplierState,
  roundSelectionReasons,
  type SegmentRound,
  segmentRoundSchema,
} from '@reziproq/shared';
import { TenantDatabase } from '../../common/database.module.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { berlinDate } from '../today/berlin.js';
import { SegmentMappeService } from './segment-mappe.js';

// BZ-01 (K2-e.4, Vorlagen K2-Segmente und Lieferanten, T2-I15, T2-I16): Karte der laufenden
// Bewertungsrunde. Der Stand („12 von 18 Bewertungen · 6 Bewertende“) zählt alle Aufträge der Runde,
// ohne Namen oder Werte. Die Zeilen je Lieferant folgen den Rechten der Runde (SEG-03): Admin alle,
// SRO die eigenen Lieferanten, sonst die mit eigener Einladung. Ob ein Lieferant strittig oder
// entschieden ist, rechnet dieselbe Logik wie die Segment-Mappe.

const forbidden = () => new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });

interface AssignmentRow {
  id: string;
  relationship_id: string;
  rater_user_id: string | null;
  status: string;
  name: string;
  amount: string | null;
  currency: string | null;
}

@Injectable()
export class SegmentRoundService {
  constructor(
    @Inject(TenantDatabase) private readonly tenant: TenantDatabase,
    @Inject(SegmentMappeService) private readonly mappe: SegmentMappeService,
  ) {}

  view(auth: AuthContext): Promise<SegmentRound> {
    const organization = auth.organization;
    if (!organization?.buyer) throw forbidden();
    return this.tenant.run(
      { userId: auth.userId, organizationId: organization.id },
      (tx) => this.read(tx, organization.id, auth),
      { readOnly: true },
    );
  }

  private async read(tx: TenantTransaction, orgId: string, auth: AuthContext) {
    const [round] = (
      await tx.execute<{
        id: string;
        name: string;
        due_date: string;
        origin: 'human' | 'reziproq';
        selection: { relationshipId: string; reason: string }[] | null;
        by: string | null;
      }>(sql`
        select r.id, r.name, r.due_date::text as due_date, r.origin, r.selection, u.name as by
        from segmentation_round r left join app_user u on u.id = r.created_by
        where r.org_id = ${orgId} and r.status = 'open' and r.scope = 'portfolio'
        order by r.created_at desc limit 1`)
    ).rows;
    // K2-e.5c (E-K2-34): Admins setzen angelegte Runden im bisherigen Ablauf fort
    const roundDrafts =
      auth.orgRole === 'admin'
        ? (
            await tx.execute<{ id: string; name: string; due_date: string }>(sql`
              select id, name, due_date::text as due_date from segmentation_round
              where org_id = ${orgId} and status = 'draft' and scope = 'portfolio'
              order by created_at desc`)
          ).rows.map((row) => ({ id: row.id, name: row.name, dueDate: row.due_date }))
        : [];
    if (!round) {
      return segmentRoundSchema.parse({
        round: null,
        suppliers: [],
        next: null,
        drafts: roundDrafts,
      });
    }
    const year = Number(berlinDate(currentTime()).slice(0, 4));
    const assignments = (
      await tx.execute<AssignmentRow & Record<string, unknown>>(sql`
        select a.id, a.relationship_id, a.rater_user_id, a.status,
          coalesce(rs.display_name, o.name) as name,
          (select sum(s.amount_cents)::text from relationship_spend s
            where s.relationship_id = a.relationship_id and s.kind = 'actual' and s.year = ${year})
            as amount,
          (select min(s.currency) from relationship_spend s
            where s.relationship_id = a.relationship_id and s.kind = 'actual' and s.year = ${year})
            as currency
        from rating_assignment a
        join relationship r on r.id = a.relationship_id
        join organization o on o.id = r.supplier_org_id
        left join relationship_side rs on rs.relationship_id = r.id and rs.org_id = ${orgId}
        where a.round_id = ${round.id}
        order by a.created_at, a.id`)
    ).rows;
    const sro = new Set(
      (
        await tx.execute<{ relationship_id: string }>(sql`
          select relationship_id from relationship_member
          where org_id = ${orgId} and user_id = ${auth.userId} and team_role = 'sro'`)
      ).rows.map((row) => row.relationship_id),
    );
    // Eigene offene Entwürfe „Bewertung vorausfüllen“ (K2-e.1) je Auftrag
    const drafts = new Map(
      (
        await tx.execute<{ id: string; object_id: string }>(sql`
          select id, object_id from ai_draft
          where org_id = ${orgId} and kind = 'rating_prefill' and status = 'draft'
            and created_by = ${auth.userId} and object_id is not null`)
      ).rows.map((row) => [row.object_id, row.id]),
    );
    const admin = auth.orgRole === 'admin';
    const byRelationship = new Map<string, AssignmentRow[]>();
    for (const row of assignments) {
      byRelationship.set(row.relationship_id, [
        ...(byRelationship.get(row.relationship_id) ?? []),
        row,
      ]);
    }
    const suppliers: SegmentRound['suppliers'] = [];
    const disputed = new Map<string, Awaited<ReturnType<SegmentMappeService['read']>>['view']>();
    for (const [relationshipId, rows] of byRelationship) {
      const own = rows.find((row) => row.rater_user_id === auth.userId);
      if (!admin && !sro.has(relationshipId) && !own) continue;
      const first = rows[0] as AssignmentRow;
      const submitted = rows.filter((row) => row.status === 'submitted').length;
      const draftId = own && own.status !== 'submitted' ? (drafts.get(own.id) ?? null) : null;
      let state: RoundSupplierState = draftId ? 'draft' : 'open';
      let segment: string | null = null;
      if (submitted === rows.length) {
        const { view } = await this.mappe.read(tx, orgId, relationshipId);
        state = view.state === 'decided' ? 'decided' : view.state === 'open' ? 'decide' : 'agreed';
        segment = view.state === 'decided' ? (view.decision?.segment ?? null) : null;
        if (view.state === 'open') disputed.set(relationshipId, view);
      }
      suppliers.push({
        relationshipId,
        name: first.name,
        spend:
          first.amount && first.currency
            ? { amountCents: Number(first.amount), currency: first.currency }
            : null,
        state,
        submitted,
        total: rows.length,
        segment,
        mine: own ? (own.status === 'submitted' ? 'submitted' : 'open') : null,
        draftId,
        canDecide: admin || sro.has(relationshipId),
      });
    }
    const spendOf = (entry: SegmentRound['suppliers'][number]) => entry.spend?.amountCents ?? 0;
    suppliers.sort((a, b) => spendOf(b) - spendOf(a) || a.name.localeCompare(b.name, 'de'));
    const reasons = roundSelectionReasons.flatMap((key) => {
      const count = (round.selection ?? []).filter((entry) => entry.reason === key).length;
      return count > 0 ? [{ key, count }] : [];
    });
    return segmentRoundSchema.parse({
      round: {
        id: round.id,
        name: round.name,
        dueDate: round.due_date,
        submitted: assignments.filter((row) => row.status === 'submitted').length,
        total: assignments.length,
        raters: new Set(assignments.map((row) => row.rater_user_id).filter(Boolean)).size,
        origin: { kind: round.origin, by: round.by, reasons },
      },
      suppliers,
      next: this.next(suppliers, disputed),
      drafts: roundDrafts,
    });
  }

  /** Als Nächstes der Linse: zuerst festlegen, was die Person darf, dann die eigene Bewertung */
  private next(
    suppliers: SegmentRound['suppliers'],
    disputed: Map<string, Awaited<ReturnType<SegmentMappeService['read']>>['view']>,
  ): SegmentRound['next'] {
    const decide = suppliers.find((entry) => entry.state === 'decide' && entry.canDecide);
    const view = decide ? disputed.get(decide.relationshipId) : undefined;
    if (decide && view?.disputed) {
      return {
        kind: 'decide',
        relationshipId: decide.relationshipId,
        name: decide.name,
        criterion: view.disputed.label,
        values: view.disputed.ratings.map((rating) => rating.value).sort((a, b) => a - b),
        options: view.options.map((option) => ({
          value: option.value,
          segment: option.segment,
          stays: !option.changesSegment,
        })),
      };
    }
    const draft = suppliers.find((entry) => entry.draftId);
    return draft?.draftId
      ? {
          kind: 'draft',
          relationshipId: draft.relationshipId,
          name: draft.name,
          draftId: draft.draftId,
        }
      : null;
  }
}
