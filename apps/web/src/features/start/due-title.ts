import type { DueItem } from '@reziproq/shared';
import type { useT } from '@/lib/i18n';

/** Titel einer fälligen Aufgabe je Art (NAV-05, NAV-10); Grundlage für Mein Tag, Aufgaben und Übersicht */
export function dueTitle(t: ReturnType<typeof useT>, item: DueItem) {
  if (item.kind === 'ai_budget') return t.start.kind.ai_budget;
  if (item.kind === 'agent_approval') return t.start.kind.agent_approval;
  if (item.kind === 'category_review') return t.start.dueCategoryReview(item.supplier);
  if (item.kind === 'category_approval') return t.start.dueCategoryApproval(item.supplier);
  if (item.kind === 'category_conflict') return t.start.dueCategoryConflict(item.supplier);
  if (item.kind === 'overall_segment_check') return t.start.dueOverallSegment(item.supplier);
  if (item.kind === 'view_assignment') {
    const views = t.analysis.views as Record<string, string>;
    return t.start.dueViewAssignment((item.detail && views[item.detail]) ?? item.detail ?? '');
  }
  if (item.kind === 'member_review') return `${t.start.kind.member_review}: ${item.detail ?? ''}`;
  if (item.kind === 'connection_renew') {
    const names = t.integrations.names;
    return `${t.start.kind.connection_renew}: ${(item.detail && names[item.detail]) ?? item.detail ?? ''}`;
  }
  if (item.kind === 'hint_rule_review' || item.kind === 'hint') {
    const rules = t.hints.rules;
    const rule =
      item.detail && Object.hasOwn(rules, item.detail)
        ? rules[item.detail as keyof typeof rules]
        : (item.detail ?? '');
    return `${t.start.kind[item.kind]}: ${rule}`;
  }
  if (item.kind === 'cycle') {
    const steps = t.workspace.cycle.steps;
    const step =
      item.detail && Object.hasOwn(steps, item.detail)
        ? steps[item.detail as keyof typeof steps]
        : (item.detail ?? '');
    return t.start.dueCycle(step);
  }
  if (item.kind === 'contribution') return t.start.dueContribution(item.detail);
  if (item.kind === 'action') return t.start.dueAction(item.detail);
  if (item.kind === 'approval') return t.start.dueApproval(item.supplier);
  if (item.kind === 'commitment') return t.start.dueCommitment(item.detail);
  if (item.kind === 'milestone') return t.start.dueMilestone(item.detail);
  if (item.kind === 'review') return t.start.dueReview(item.supplier);
  if (item.kind === 'signature') return t.start.dueSignature(item.supplier);
  if (item.kind === 'validation') return t.start.dueValidation(item.detail);
  // DL-01 (K5-d.3)
  if (item.kind === 'deal_decide') return t.start.dueDealDecide(item.supplier);
  // MV-01 (K6-d.2)
  if (item.kind === 'mandate_proposal') return t.start.dueMandateProposal(item.supplier);
  // K8-a.2 (WT-01): Hypothese gefährdet
  if (item.kind === 'hypothesis_risk') {
    // SZ-01 (K8-c.2): beim Lead führt das Thema in die Mappe „Anteile <Warengruppe> <Jahr> anpassen“
    const folder = item.hypothesis?.folder;
    return folder && item.hypothesis
      ? t.start.dueSharesAdjust(item.hypothesis.group, folder.year)
      : t.start.dueHypothesisRisk(item.detail);
  }
  // RV-01 (K8-f): Review-Vorlage prüfen und senden
  if (item.kind === 'review_pack') return t.start.dueReviewPack(item.detail);
  // VG-01 (K8-d): Anfragen senden, vergeben, Zuschläge und Absagen senden
  if (item.kind === 'sourcing') {
    const step = item.sourcing?.step;
    if (step === 'vergeben') return t.start.dueSourcingAward(item.sourcing?.family ?? '');
    if (step === 'mitteilen') return t.start.dueSourcingNotices(item.detail);
    return t.start.dueSourcingInvites(item.detail);
  }
  // SZ-01 (K8-c.3): Entwurf der Weitergabe liegt (Erinnerung, beim Lead der Hinweis)
  if (item.kind === 'cascade_open') return t.start.dueCascadeOpen(item.detail, item.holder ?? null);
  if (item.kind === 'autonomy_reset') {
    const key = item.detail ?? '';
    return t.start.dueAutonomyReset(t.start.autonomyTasks[key] ?? key);
  }
  if (item.kind === 'autonomy_offer') {
    const key = item.detail ?? '';
    return t.start.dueAutonomy(t.start.autonomyTasks[key] ?? key);
  }
  // WK-01 (K4-c.5)
  if (item.kind === 'value_release') return t.start.dueValueRelease(item.detail);
  if (item.kind === 'value_deferred') return t.start.dueValueDeferred(item.detail);
  if (item.kind === 'value_rejected') return t.start.dueValueRejected(item.detail);
  // WK-01 (K4-d.4)
  if (item.kind === 'value_potential') return t.start.dueValuePotential(item.detail);
  // GP-01 (K4-e.2a)
  if (item.kind === 'plan_release') return t.start.duePlanRelease(item.detail);
  // WB-01 (K4-f.2)
  if (item.kind === 'value_report') {
    return t.start.dueValueReport(item.detail, item.person ?? null);
  }
  if (item.kind === 'mention') return t.start.dueMention(item.detail);
  if (item.kind === 'feedback') return t.start.dueFeedback(item.supplier);
  if (item.kind === 'confirm_declined') return t.start.dueConfirmDeclined(item.detail ?? '');
  if (item.kind === 'call') return t.start.dueCall(item.person ?? item.supplier, item.detail ?? '');
  if (item.kind === 'strategy') {
    const step = Number(item.detail);
    return t.start.dueStrategy(t.strategy.stepName(step));
  }
  return t.start.dueRating(item.detail);
}

export function formatDate(locale: string, date: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
    new Date(`${date}T00:00:00`),
  );
}
