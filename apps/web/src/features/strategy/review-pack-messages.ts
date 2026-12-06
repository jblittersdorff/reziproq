import { defineMessages } from '@/lib/i18n';

// RV-01 (K8-f): Mappe „Review <Warengruppe> <Quartal> vorbereiten“ (Vorlage K8-Review)

const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');
const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const reviewPackMessages = defineMessages({
  de: {
    loading: 'Die Vorlage wird geladen …',
    failed: 'Die Vorlage konnte nicht geladen werden.',
    back: 'Heute',
    title: (title: string) => `${title} vorbereiten`,
    where: (lead: string | null, board: string | null, reviewOn: string, draft: string) =>
      join(
        lead ? `Mappe für ${lead}` : null,
        board ? `${board} ${reviewOn}` : `Review ${reviewOn}`,
        `Vorlage von Reziproq · ${draft}`,
      ),
    nextKicker: (date: string) => `Als Nächstes · bis ${date}`,
    nextTitle: (decisions: number, notes: number) =>
      `Vorlage prüfen und ans Gremium senden: ${decisions === 0 ? 'keine Entscheidung' : `${decisions === 1 ? 'eine' : decisions} ${plural(decisions, 'Entscheidung', 'Entscheidungen')}`}, ${notes === 0 ? 'keine Kenntnisnahme' : `${notes === 1 ? 'eine' : notes} ${plural(notes, 'Kenntnisnahme', 'Kenntnisnahmen')}`}`,
    nextText:
      'Reziproq hat die Vorlage aus Strategie, Wertkonto und Zielwächtern geschrieben. Das Gremium entscheidet nur, was abweicht.',
    send: 'Prüfen und senden',
    sendFailed: 'Das Senden hat nicht geklappt. Bitte noch einmal versuchen.',
    sent: (by: string, at: string) =>
      `Gesendet von ${by} am ${at}. Im Termin hältst du die Beschlüsse fest.`,
    recorded: (by: string, at: string) => `Beschlossen, festgehalten von ${by} am ${at}.`,
    draftHeading: 'Entwurf von Reziproq',
    sources: 'Quellen',
    pipeline: 'Wert-Pipeline · EBIT',
    stages: {
      potenzial: '1 · Potenzial',
      beschlossen: '2 · Beschlossen',
      umgesetzt: '3 · Umgesetzt',
      gesichert: '4 · Gesichert',
    },
    range: (low: string, high: string) => (low === high ? `${low} T€` : `${low} bis ${high} T€`),
    decisions: (count: number) => `Zur Entscheidung · ${count}`,
    noDecisions: 'Nichts zu entscheiden: alles im Plan oder schon entschieden.',
    decisionChip: 'Entscheidung',
    optionText: (key: string, text: string) => `${key}: ${text}`,
    chosen: (key: string) => `beschlossen: ${key}`,
    notes: (count: number) => `Zur Kenntnis · ${count}`,
    noteChip: 'entschieden',
    hypotheses: (count: number) => `Hypothesen · ${count}`,
    certainty: (level: string) => `Sicherheit ${level}`,
    certainties: { hoch: 'hoch', mittel: 'mittel', niedrig: 'niedrig' },
    states: {
      im_plan: 'im Plan',
      gefaehrdet: 'gefährdet',
      bestaetigt: 'bestätigt',
      offen: 'offen',
      verworfen: 'verworfen',
    } as Record<string, string>,
    goals: (count: number) => `Ziele · ${count} · nur Abweichungen aufgeklappt`,
    othersInPlan: (count: number) =>
      `${count} ${plural(count, 'weiteres Ziel', 'weitere Ziele')} im Plan`,
    version: (version: number, changes: number) =>
      changes === 0
        ? `Version ${version} als Entwurf`
        : `Version ${version} als Entwurf · ${changes} ${plural(changes, 'Änderung', 'Änderungen')}`,
    openDraft: 'Entwurf öffnen',
    draftChip: 'Entwurf',
    recipients: 'Empfänger',
    recipientsDetail: 'Vorlage als Link in Reziproq',
    noBoard: 'Gremium aus der Freigabe',
    ruleTitle: 'Was Reziproq nicht entscheidet',
    rule: 'Regel',
    ruleText:
      'Was zur Entscheidung steht und ob die nächste Version gilt. Das beschließt das Gremium; der Lead hält es fest.',
    record: 'Beschlüsse festhalten',
    recordLabel: (title: string) => `Beschluss zu ${title}`,
    recordFailed: 'Das Festhalten hat nicht geklappt.',
  },
  en: {
    loading: 'Loading the review pack …',
    failed: 'The review pack could not be loaded.',
    back: 'Today',
    title: (title: string) => `Prepare ${title}`,
    where: (lead: string | null, board: string | null, reviewOn: string, draft: string) =>
      join(
        lead ? `Folder for ${lead}` : null,
        board ? `${board} ${reviewOn}` : `Review ${reviewOn}`,
        `Pack by Reziproq · ${draft}`,
      ),
    nextKicker: (date: string) => `Next · by ${date}`,
    nextTitle: (decisions: number, notes: number) =>
      `Review the pack and send it to the board: ${decisions} ${plural(decisions, 'decision', 'decisions')}, ${notes} ${plural(notes, 'item to note', 'items to note')}`,
    nextText:
      'Reziproq wrote the pack from strategy, value account and goal watchers. The board only decides what deviates.',
    send: 'Review and send',
    sendFailed: 'Sending did not work. Please try again.',
    sent: (by: string, at: string) =>
      `Sent by ${by} on ${at}. Record the decisions in the meeting.`,
    recorded: (by: string, at: string) => `Decided, recorded by ${by} on ${at}.`,
    draftHeading: 'Draft by Reziproq',
    sources: 'Sources',
    pipeline: 'Value pipeline · EBIT',
    stages: {
      potenzial: '1 · Potential',
      beschlossen: '2 · Decided',
      umgesetzt: '3 · Implemented',
      gesichert: '4 · Secured',
    },
    range: (low: string, high: string) => (low === high ? `€${low}k` : `€${low}k to €${high}k`),
    decisions: (count: number) => `To decide · ${count}`,
    noDecisions: 'Nothing to decide: everything on track or already decided.',
    decisionChip: 'Decision',
    optionText: (key: string, text: string) => `${key}: ${text}`,
    chosen: (key: string) => `decided: ${key}`,
    notes: (count: number) => `To note · ${count}`,
    noteChip: 'decided',
    hypotheses: (count: number) => `Hypotheses · ${count}`,
    certainty: (level: string) => `Certainty ${level}`,
    certainties: { hoch: 'high', mittel: 'medium', niedrig: 'low' },
    states: {
      im_plan: 'on track',
      gefaehrdet: 'at risk',
      bestaetigt: 'confirmed',
      offen: 'open',
      verworfen: 'discarded',
    } as Record<string, string>,
    goals: (count: number) => `Goals · ${count} · only deviations expanded`,
    othersInPlan: (count: number) => `${count} more ${plural(count, 'goal', 'goals')} on track`,
    version: (version: number, changes: number) =>
      changes === 0
        ? `Version ${version} as draft`
        : `Version ${version} as draft · ${changes} ${plural(changes, 'change', 'changes')}`,
    openDraft: 'Open draft',
    draftChip: 'Draft',
    recipients: 'Recipients',
    recipientsDetail: 'Pack as a link in Reziproq',
    noBoard: 'Board from the release',
    ruleTitle: 'What Reziproq does not decide',
    rule: 'Rule',
    ruleText:
      'What is up for decision and whether the next version applies. The board decides; the lead records it.',
    record: 'Record decisions',
    recordLabel: (title: string) => `Decision on ${title}`,
    recordFailed: 'Recording did not work.',
  },
});
