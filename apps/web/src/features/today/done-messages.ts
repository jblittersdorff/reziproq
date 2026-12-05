import { defineMessages } from '@/lib/i18n';

// HE-01 Erledigt im Hintergrund (K1-e.3, Vorlage Erledigt)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

const tasksDe: Record<string, string> = {
  inbox: 'Postfach',
  commitment_followup: 'Zusagen nachhalten',
  contribution_followup: 'Beiträge nachhalten',
  meeting_brief: 'Termin-Briefing',
  meeting_capture: 'Ergebnisse nach dem Termin',
  deck_build: 'Deck bauen',
  deal_followup: 'Folgen aus Deals',
  import_assign: 'Import zuordnen',
  rating_prefill: 'Bewertung vorausfüllen',
  feedback: 'Feedback',
  invitation: 'Einladen',
  mandate: 'Mandat ableiten',
  segment_suggest: 'Segment vorschlagen',
  early_warning: 'Frühwarnung',
  value_finder: 'Wertfinder',
  market_signals: 'Marktsignale',
  // K8-a.2 (WT-01): Annahmen und Ziele prüfen
  hypothesis_check: 'Hypothesen prüfen',
  // K8-b.1 (WZ-01): Soll-Kosten
  should_cost: 'Soll-Kosten rechnen',
  // K5-f (AU-01): Routineantworten
  routine_replies: 'Routineantworten',
  // K5-e.5 (LA-01): Aufgaben beim Lieferanten
  supplier_inbox: 'Mails des Kunden zuordnen',
  supplier_replies: 'Antworten entwerfen',
  supplier_deals: 'Reibung und Deals',
  supplier_forms: 'Formulare und Selbstauskünfte',
  supplier_negotiation: 'Verhandeln in Anfragen',
};
const tasksEn: Record<string, string> = {
  inbox: 'Inbox',
  commitment_followup: 'Commitment follow-up',
  contribution_followup: 'Contribution follow-up',
  meeting_brief: 'Meeting briefing',
  meeting_capture: 'Meeting outcomes',
  deck_build: 'Build deck',
  deal_followup: 'Deal follow-ups',
  import_assign: 'Import assignment',
  rating_prefill: 'Prefill ratings',
  feedback: 'Feedback',
  invitation: 'Invite',
  mandate: 'Derive mandate',
  segment_suggest: 'Suggest segment',
  early_warning: 'Early warning',
  value_finder: 'Value finder',
  market_signals: 'Market signals',
  hypothesis_check: 'Check hypotheses',
  should_cost: 'Compute should cost',
  routine_replies: 'Routine replies',
  supplier_inbox: 'Assign customer mail',
  supplier_replies: 'Draft replies',
  supplier_deals: 'Friction and deals',
  supplier_forms: 'Forms and self-assessments',
  supplier_negotiation: 'Negotiate in requests',
};

export const doneMessages = defineMessages({
  de: {
    title: 'Erledigt im Hintergrund',
    back: 'Heute',
    where: (count: number) =>
      join(
        `${count} ${plural(count, 'Vorgang', 'Vorgänge')} seit gestern 18:00`,
        'alles nachlesbar, vieles mit einem Klick zurückzunehmen',
      ),
    loading: 'Erledigt wird geladen …',
    failed: 'Erledigt konnte nicht geladen werden.',
    retry: 'Erneut versuchen',
    summaryHeading: 'Zusammengefasst von Reziproq',
    summary: (count: number) =>
      count === 0
        ? 'Seit gestern 18:00 hat Reziproq nichts für dich erledigt.'
        : `${count} ${plural(count, 'Vorgang', 'Vorgänge')} erledigt, nichts davon verbindlich gegenüber Lieferanten.`,
    chips: {
      inbound_assign: (n: number) => `${n} ${plural(n, 'Termin', 'Termine')} zugeordnet`,
      mail_assign: (n: number) => `${n} ${plural(n, 'Mail', 'Mails')} zugeordnet`,
      commitment_remind: (n: number) =>
        `${n} ${plural(n, 'Erinnerung', 'Erinnerungen')} an Zusagen`,
      call_resolved: (n: number) => `${n} ${plural(n, 'Gespräch', 'Gespräche')} nicht mehr nötig`,
      commitment_kept: (n: number) => `${n} ${plural(n, 'Zusage', 'Zusagen')} erfüllt gebucht`,
      channel_release: (n: number) => `${n} ${plural(n, 'Freigabe', 'Freigaben')} über Kanäle`,
      hypothesis_check: (n: number) =>
        `${n} ${plural(n, 'Annahme', 'Annahmen')} als verletzt erkannt`,
      contribution_remind: (n: number) =>
        `${n} ${plural(n, 'Erinnerung', 'Erinnerungen')} an Beiträge`,
      deck_built: (n: number) => `${n} ${plural(n, 'Deck', 'Decks')} gebaut`,
      deal_commitments: (n: number) => `${n} ${plural(n, 'Deal', 'Deals')} in Zusagen übertragen`,
      // K5-f.3 (AU-01): Routineantworten, die Reziproq selbst gesendet hat
      routine_reply: (n: number) => `${n} ${plural(n, 'Routineantwort', 'Routineantworten')}`,
      prepared: (n: number) => `${n} ${plural(n, 'Entwurf', 'Entwürfe')} vorbereitet`,
      run: (n: number) => `${n} ${plural(n, 'Lauf', 'Läufe')}`,
      failed: (n: number) => `${n} fehlgeschlagen`,
    },
    filter: 'Aufgabe',
    all: 'Alle',
    tasks: tasksDe,
    today: 'Heute',
    yesterday: 'Gestern',
    text: {
      // K5-f.3 (AU-01, E-K5-27): mit Kennzeichnung „Von Reziproq für …“, 15 Minuten zurücknehmbar
      routine_reply: (meeting: boolean, recipient: string | null, subject: string | null) =>
        `${meeting ? 'Termin' : 'Empfang'} bestätigt an ${recipient ?? 'Lieferant'}${
          subject ? ` („${subject}“)` : ''
        }, als Nachricht von Reziproq`,
      inbound_assign: (subject: string | null, counterpart: string | null) =>
        counterpart
          ? `Termin „${subject ?? ''}“ der Beziehung ${counterpart} zugeordnet`
          : `Termin „${subject ?? ''}“ zugeordnet`,
      // K1-g.2, Vorlage Erledigt: „Mail „Kapazitätsplanung 2028“ von Tom Weber der Beziehung …“
      mail_assign: (subject: string | null, sender: string | null, counterpart: string | null) =>
        `Mail${subject ? ` „${subject}“` : ''}${sender ? ` von ${sender}` : ''}${
          counterpart ? ` der Beziehung ${counterpart}` : ''
        } zugeordnet`,
      // KA-01 (K7-d, T7-10): eigene Freigabe über einen Kanal, mit Anmeldung und Token
      channel_release: (title: string | null, channel: string) =>
        `Wirkung${title ? ` „${title}“` : ''} freigegeben, über ${channel}`,
      channels: { mail: 'Mail', kalender: 'Kalender', chat: 'Chat', sprache: 'Sprache' },
      // PO-01 Ablauf 7 (K7-b.2): mit der Mail des Lieferanten als Beleg
      commitment_kept: (title: string | null, sender: string | null) =>
        `Zusage „${title ?? ''}“ als erfüllt gebucht, Beleg: Mail${sender ? ` von ${sender}` : ''}`,
      // WT-01 Ablauf 2 (K8-a.2): Annahme verletzt, Sicherheit gesenkt, mit Beleg
      hypothesis_check: (
        code: string,
        assumption: string,
        from: string,
        to: string,
        evidence: string,
      ) =>
        from === to
          ? `${code}: Annahme ${assumption} verletzt. Beleg: ${evidence}`
          : `${code}: Annahme ${assumption} verletzt, Sicherheit ${from} → ${to}. Beleg: ${evidence}`,
      // ZQ-01 Regel 5 (K2-b.6, E-K1-5): Die Erinnerung trägt die Kennzeichnung von Reziproq
      commitment_remind: (title: string | null, recipient: string | null) =>
        `${recipient ?? 'Lieferant'} an die Zusage „${title ?? ''}“ erinnert, als Nachricht von Reziproq`,
      // BE-01 Schritt 4 (K3-c.4): beim Lieferanten als Nachricht von Reziproq, im Haus über die
      // Aufgabe (E-K3-20, E-K3-21)
      contribution_remind: (
        title: string | null,
        recipient: string | null,
        meeting: string | null,
        supplier: boolean,
      ) =>
        `${recipient ?? 'Person'} an den Beitrag „${title ?? ''}“${meeting ? ` zum ${meeting}` : ''} erinnert, ${
          supplier ? 'als Nachricht von Reziproq' : 'über die Aufgabe'
        }`,
      // DK-01 (K3-d.3): Deck nach der Frist als Entwurf, Teilen bleibt bei dir
      deck_built: (meeting: string | null, slides: number | null, gaps: number | null) =>
        `Deck zum ${meeting ?? 'Termin'} gebaut: ${slides ?? 0} ${plural(slides ?? 0, 'Folie', 'Folien')}${
          gaps ? `, ${gaps} ${plural(gaps, 'Lücke', 'Lücken')}` : ''
        }, als Entwurf`,
      // DL-01 (K5-c.3): je vereinbarter Bedingung eine Zusage, beide Seiten sehen sie
      deal_commitments: (
        title: string | null,
        count: number | null,
        initiative: { title: string; level: number } | null,
      ) =>
        `${count ?? 0} ${plural(count ?? 0, 'Zusage', 'Zusagen')} aus dem Deal „${title ?? ''}“ angelegt, für beide Seiten sichtbar${
          initiative ? `; Initiative „${initiative.title}“ auf R${initiative.level}` : ''
        }`,
      // T2-09 (K2-d.7): Der Vorschlag „Ruf … an“ ist mit dem neuen Termin erledigt
      call_resolved: (title: string | null, person: string | null, newDueOn: string | null) =>
        `Anruf bei ${person ?? 'Lieferant'} nicht mehr nötig: „${title ?? ''}“ hat einen neuen Termin${
          newDueOn ? ` (${newDueOn.slice(8, 10)}.${newDueOn.slice(5, 7)}.)` : ''
        }`,
      prepared: (what: string, open: boolean) =>
        open ? `${what} vorbereitet, wartet in Kurz prüfen` : `${what} vorbereitet`,
      run: (what: string) => `${what} ausgeführt`,
      failed: (what: string) => `${what} fehlgeschlagen`,
    },
    detail: (task: string, counterpart: string | null) => join(task, counterpart),
    undo: 'Zurücknehmen',
    view: 'Ansehen',
    why: 'Warum',
    undone: 'zurückgenommen',
    failedChip: 'fehlgeschlagen',
    blocked: {
      geaendert: 'Seitdem geändert, Rücknahme nicht möglich',
      abgelaufen: 'Älter als 30 Tage, Rücknahme nicht möglich',
      // E-K3-20: Die Erinnerung an einen Beitrag ist nach einer Stunde raus
      gesendet: 'gesendet, nicht mehr rücknehmbar',
    },
    changedBy: (name: string) => `Seitdem geändert von ${name}, Rücknahme nicht möglich`,
    undoFailed: 'Das hat nicht geklappt. Bitte noch einmal versuchen.',
    empty: 'In den letzten 30 Tagen hat Reziproq nichts für dich erledigt.',
    levelsLabel: 'So arbeitet Reziproq für dich',
    levels: {
      do: 'erledigt selbst',
      prepare: 'bereitet vor',
      suggest: 'schlägt vor',
    },
    levelChips: { do: 'Erledigen', prepare: 'Vorbereiten', suggest: 'Vorschlagen' },
    change: 'In Mein Agent ändern',
    never: {
      title: 'Nie automatisch',
      text: 'Zusagen im Namen deiner Seite, Freigaben, Bestätigung von Wert und alles, was Privates in geteilte Bereiche bringt.',
    },
  },
  en: {
    title: 'Done in the background',
    back: 'Today',
    where: (count: number) =>
      join(
        `${count} ${plural(count, 'task', 'tasks')} since 6 pm yesterday`,
        'everything traceable, much of it undoable with one click',
      ),
    loading: 'Loading done tasks …',
    failed: 'Done tasks could not be loaded.',
    retry: 'Try again',
    summaryHeading: 'Summarised by Reziproq',
    summary: (count: number) =>
      count === 0
        ? 'Reziproq has not completed anything for you since 6 pm yesterday.'
        : `${count} ${plural(count, 'task', 'tasks')} done, none of them binding towards suppliers.`,
    chips: {
      inbound_assign: (n: number) => `${n} ${plural(n, 'meeting', 'meetings')} assigned`,
      mail_assign: (n: number) => `${n} ${plural(n, 'mail', 'mails')} assigned`,
      commitment_remind: (n: number) => `${n} commitment ${plural(n, 'reminder', 'reminders')}`,
      call_resolved: (n: number) => `${n} ${plural(n, 'call', 'calls')} no longer needed`,
      commitment_kept: (n: number) =>
        `${n} ${plural(n, 'commitment', 'commitments')} booked as kept`,
      channel_release: (n: number) => `${n} ${plural(n, 'approval', 'approvals')} via channels`,
      hypothesis_check: (n: number) =>
        `${n} ${plural(n, 'assumption', 'assumptions')} found broken`,
      contribution_remind: (n: number) => `${n} contribution ${plural(n, 'reminder', 'reminders')}`,
      deck_built: (n: number) => `${n} ${plural(n, 'deck', 'decks')} built`,
      deal_commitments: (n: number) => `${n} ${plural(n, 'deal', 'deals')} turned into commitments`,
      routine_reply: (n: number) => `${n} ${plural(n, 'routine reply', 'routine replies')}`,
      prepared: (n: number) => `${n} ${plural(n, 'draft', 'drafts')} prepared`,
      run: (n: number) => `${n} ${plural(n, 'run', 'runs')}`,
      failed: (n: number) => `${n} failed`,
    },
    filter: 'Task',
    all: 'All',
    tasks: tasksEn,
    today: 'Today',
    yesterday: 'Yesterday',
    text: {
      routine_reply: (meeting: boolean, recipient: string | null, subject: string | null) =>
        `${meeting ? 'Meeting' : 'Receipt'} confirmed to ${recipient ?? 'supplier'}${
          subject ? ` (“${subject}”)` : ''
        }, as a message from Reziproq`,
      inbound_assign: (subject: string | null, counterpart: string | null) =>
        counterpart
          ? `Meeting “${subject ?? ''}” assigned to ${counterpart}`
          : `Meeting “${subject ?? ''}” assigned`,
      mail_assign: (subject: string | null, sender: string | null, counterpart: string | null) =>
        `Mail${subject ? ` “${subject}”` : ''}${sender ? ` from ${sender}` : ''} assigned${
          counterpart ? ` to ${counterpart}` : ''
        }`,
      commitment_kept: (title: string | null, sender: string | null) =>
        `Commitment “${title ?? ''}” booked as kept, evidence: mail${sender ? ` from ${sender}` : ''}`,
      hypothesis_check: (
        code: string,
        assumption: string,
        from: string,
        to: string,
        evidence: string,
      ) =>
        from === to
          ? `${code}: assumption ${assumption} broken. Evidence: ${evidence}`
          : `${code}: assumption ${assumption} broken, certainty ${from} → ${to}. Evidence: ${evidence}`,
      channel_release: (title: string | null, channel: string) =>
        `Impact${title ? ` “${title}”` : ''} approved, via ${channel}`,
      channels: { mail: 'mail', kalender: 'calendar', chat: 'chat', sprache: 'voice' },
      commitment_remind: (title: string | null, recipient: string | null) =>
        `Reminded ${recipient ?? 'the supplier'} of the commitment “${title ?? ''}”, as a message from Reziproq`,
      contribution_remind: (
        title: string | null,
        recipient: string | null,
        meeting: string | null,
        supplier: boolean,
      ) =>
        `Reminded ${recipient ?? 'person'} of the contribution “${title ?? ''}”${meeting ? ` to ${meeting}` : ''}, ${
          supplier ? 'as a message from Reziproq' : 'via the task'
        }`,
      deck_built: (meeting: string | null, slides: number | null, gaps: number | null) =>
        `Built the deck for ${meeting ?? 'the meeting'}: ${slides ?? 0} ${plural(slides ?? 0, 'slide', 'slides')}${
          gaps ? `, ${gaps} ${plural(gaps, 'gap', 'gaps')}` : ''
        }, as a draft`,
      deal_commitments: (
        title: string | null,
        count: number | null,
        initiative: { title: string; level: number } | null,
      ) =>
        `${count ?? 0} ${plural(count ?? 0, 'commitment', 'commitments')} created from the deal “${title ?? ''}”, visible to both sides${
          initiative ? `; initiative “${initiative.title}” at R${initiative.level}` : ''
        }`,
      call_resolved: (title: string | null, person: string | null, newDueOn: string | null) =>
        `Call with ${person ?? 'supplier'} no longer needed: “${title ?? ''}” has a new due date${
          newDueOn ? ` (${newDueOn.slice(8, 10)}/${newDueOn.slice(5, 7)})` : ''
        }`,
      prepared: (what: string, open: boolean) =>
        open ? `${what} prepared, waiting in quick review` : `${what} prepared`,
      run: (what: string) => `${what} completed`,
      failed: (what: string) => `${what} failed`,
    },
    detail: (task: string, counterpart: string | null) => join(task, counterpart),
    undo: 'Undo',
    view: 'View',
    why: 'Why',
    undone: 'undone',
    failedChip: 'failed',
    blocked: {
      geaendert: 'Changed since, cannot be undone',
      abgelaufen: 'Older than 30 days, cannot be undone',
      gesendet: 'sent, can no longer be undone',
    },
    changedBy: (name: string) => `Changed since by ${name}, cannot be undone`,
    undoFailed: 'That did not work. Please try again.',
    empty: 'Reziproq has not completed anything for you in the last 30 days.',
    levelsLabel: 'How Reziproq works for you',
    levels: {
      do: 'does it itself',
      prepare: 'prepares',
      suggest: 'suggests',
    },
    levelChips: { do: 'Do', prepare: 'Prepare', suggest: 'Suggest' },
    change: 'Change in My agent',
    never: {
      title: 'Never automatic',
      text: 'Commitments on behalf of your side, approvals, value confirmations and anything that brings private content into shared areas.',
    },
  },
});
