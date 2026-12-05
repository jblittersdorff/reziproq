import type { WorkerLevel } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// MA-01 Mein Agent (K1-f.3, Vorlage Mein-Agent)

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ');

type TaskText = { name: string; does: string };

export const myAgentMessages = defineMessages({
  de: {
    title: 'Mein Agent',
    where: 'Was Reziproq für dich erledigt, vorbereitet oder vorschlägt. Gilt nur für dich.',
    loading: 'Mein Agent wird geladen …',
    failed: 'Mein Agent konnte nicht geladen werden.',
    retry: 'Erneut versuchen',
    summaryHeading: 'Zusammengefasst von Reziproq',
    week: (done: number, prepared: number) =>
      `Diese Woche hat Reziproq ${done} ${plural(done, 'Vorgang', 'Vorgänge')} erledigt und ${prepared} ${plural(prepared, 'Entwurf', 'Entwürfe')} vorbereitet.`,
    adoption: (percent: number) =>
      `In den letzten acht Wochen hast du ${percent} % unverändert übernommen.`,
    adoptionNone: 'In den letzten acht Wochen hast du noch keinen Entwurf entschieden.',
    tasksLabel: 'Aufgaben von Reziproq',
    switchLabel: (task: string) => `Wie viel Reziproq bei „${task}“ selbst tut`,
    levels: { suggest: 'Vorschlagen', prepare: 'Vorbereiten', do: 'Erledigen' } as Record<
      WorkerLevel,
      string
    >,
    tasks: {
      inbox: { name: 'Postfach', does: 'Termine und Mails den Beziehungen zuordnen' },
      // ZQ-01 Regel 5 (K2-b.6): erinnern wirkt; als gehalten buchen kommt mit seinem Paket
      commitment_followup: {
        name: 'Zusagen nachhalten',
        does: 'Lieferanten an fällige Zusagen erinnern, als Nachricht von Reziproq',
      },
      // K3-c.4 (BE-01): zwei Tage vor der Frist, beim Lieferanten per Mail, im Haus über die Aufgabe
      contribution_followup: {
        name: 'Beiträge nachhalten',
        does: 'zwei Tage vor der Frist an offene Beiträge zum Termin erinnern',
      },
      // K3-d.3 (DK-01, E-K3-3): Bauen auf Erledigen, Teilen durch Menschen
      deck_build: {
        name: 'Deck bauen',
        does: 'nach der Frist der Beiträge das Deck zum Termin als Entwurf',
      },
      // K5-c.3 (DL-01, E-K5-15): Folgen eines geltenden Deals auf Erledigen
      deal_followup: {
        name: 'Folgen aus Deals',
        does: 'nach einem geltenden Deal je vereinbarter Bedingung eine Zusage, rücknehmbar in Erledigt',
      },
      meeting_brief: {
        name: 'Termin-Briefing',
        does: 'vor wichtigen Terminen, Vorlauf je Termintyp',
      },
      meeting_capture: {
        name: 'Ergebnisse nach dem Termin',
        does: 'Zusagen, Aufgaben und Fragen aus den Notizen',
      },
      import_assign: { name: 'Import', does: 'Spend und Lieferanten zuordnen' },
      // K2-e.2 (BZ-01): Werte aus eigener früherer Bewertung oder den anderen der Runde
      rating_prefill: {
        name: 'Bewertung vorausfüllen',
        // K2-e.4c (E-K2-26): dazu der Vorschlag einer neuen Runde, wenn genug fällig ist
        does: 'offene Bewertungen und neue Runden aus vorhandenen Daten',
      },
      // K2-f.2 (E-K2-39): Vorlage Mein-Agent
      feedback: {
        name: 'Feedback',
        does: 'Wellen vorbereiten, Rücklauf erinnern, Freitext zusammenfassen',
      },
      // K2-f.4 (E-K2-47, E-K2-50)
      invitation: {
        name: 'Einladen',
        does: 'Ansprechpartner mit erinnerten Zusagen einladen, vor dem Ablauf erinnern',
      },
      // K2-g.1b (E-K2-52)
      mandate: {
        name: 'Mandat ableiten',
        does: 'Ziel und Grenzen aus Lieferantenplan und Spielregeln',
      },
      // K2-e.4b (BZ-01, E-K2-23): Vorlage Mein-Agent
      segment_suggest: {
        name: 'Segment vorschlagen',
        does: 'vierteljährlich aus Spend und Zusagen',
      },
      early_warning: {
        name: 'Frühwarnung',
        does: 'Hinweise mit Begründung, hohe Wirkung kommt in den Fokus',
      },
      value_finder: { name: 'Wertfinder', does: 'Wertpotenziale, monatlich für Fokuslieferanten' },
      market_signals: {
        name: 'Marktsignale',
        does: 'Signale aus öffentlichen Quellen auf Beziehungen abbilden',
      },
      // K8-b.1 (WZ-01): Soll-Kosten je Teilefamilie
      should_cost: {
        name: 'Soll-Kosten rechnen',
        does: 'Soll-Kosten und Treiber je Teilefamilie, nur für euch',
      },
      // K8-a.2 (WT-01): Annahmen und Ziele jeden Morgen um 06:00
      hypothesis_check: {
        name: 'Hypothesen prüfen',
        does: 'Annahmen und Ziele jeden Morgen; anheben nur mit deiner Bestätigung',
      },
      // K5-f (AU-01, E-K5-27): Empfang und Termin bestätigen
      routine_replies: {
        name: 'Routineantworten',
        does: 'Empfangs- und Terminbestätigungen, nie mit Zusagen',
      },
      // K5-e.5 (LA-01): Aufgaben des Agenten beim Lieferanten, je Kunde nur in dessen Akte
      supplier_inbox: {
        name: 'Mails des Kunden zuordnen',
        does: 'Mails und Termine der Kunden der richtigen Akte zuordnen',
      },
      supplier_replies: {
        name: 'Antworten entwerfen',
        does: 'Antworten im Ton eurer Mails, als Entwurf in Kurz prüfen',
      },
      supplier_deals: {
        name: 'Reibung und Deals',
        does: 'Reibung bewerten und Deals vorschlagen, mit Begründung',
      },
      supplier_forms: {
        name: 'Formulare und Selbstauskünfte',
        does: 'aus euren Unterlagen vorausgefüllt, je Antwort mit Fundstelle',
      },
      supplier_negotiation: {
        name: 'Verhandeln in Anfragen',
        does: 'unverbindlich innerhalb eurer Untergrenze, höchstens 3 Runden',
      },
    } as Record<string, TaskText>,
    detail: join,
    unchanged: (unchanged: number, decided: number) => `${unchanged} von ${decided} unverändert`,
    // K2-g.4 (Vorlage Mein-Agent): Aufgabe eines späteren Kapitels, noch ohne entschiedene Entwürfe
    newIn: (chapter: number) => `neu in Kapitel ${chapter}`,
    off: 'in den KI-Einstellungen aus',
    capped: (level: string) => `höchstens ${level}, festgelegt von Admins`,
    later: (levels: string[]) =>
      `${levels.join(' und ')} ${levels.length === 1 ? 'folgt' : 'folgen'}`,
    saveFailed: 'Die Stufe konnte nicht gespeichert werden. Bitte noch einmal versuchen.',
    explain:
      'Vorschlagen: ein Hinweis mit Begründung. Vorbereiten: ein fertiger Entwurf in Kurz prüfen. Erledigen: Reziproq handelt und meldet es unter Erledigt, mit einem Klick zurückzunehmen.',
    readOnly: 'Als Leser siehst du die Stufen, änderst sie aber nicht.',
    never: {
      title: 'Nie automatisch, auf keiner Stufe',
      items: [
        'Zusagen im Namen deiner Seite',
        'Freigaben',
        'Bestätigung von Wert',
        'Privates in geteilte Bereiche',
        'Deal senden oder bestätigen',
        'Mandat ändern',
      ],
    },
    // AU-01 (K5-f.2, Vorlage Mein-Agent): Angebot verdienter Autonomie
    offer: {
      label: 'Angebot von Reziproq',
      titles: { routine_replies: 'Routineantworten selbst senden' } as Record<string, string>,
      detail: (percent: number) => `${percent} % unverändert in 8 Wochen`,
      chip: 'neu',
      pending: 'Angebot liegt vor',
    },
    // K5-e.5 (LA-01 Grundsätze): beim Lieferanten
    supplierWhere:
      'Was Reziproq für dich vorbereitet oder vorschlägt, je Kunde nur in dessen Akte.',
    supplierNever: {
      title: 'Nie automatisch, auf keiner Stufe',
      items: [
        'Zusagen im Namen eurer Seite',
        'Preise und Konditionen',
        'Freigaben',
        'Senden an den Kunden',
        'Kostenspanne teilen',
        'Untergrenze, Marge und Herleitung in die Mitte',
      ],
    },
    whoLabel: 'Wer sieht was',
    who: {
      own: 'Deine Einstellungen',
      ownDetail: 'gelten nur für dich',
      admin: 'Budget, EU-Verarbeitung, Recherche',
      adminDetail: 'legen Admins fest',
      log: 'Protokoll',
      logDetail: 'alles Erledigte nachlesen',
    },
  },
  en: {
    title: 'My agent',
    where: 'What Reziproq does, prepares or suggests for you. Applies only to you.',
    loading: 'Loading my agent …',
    failed: 'My agent could not be loaded.',
    retry: 'Try again',
    summaryHeading: 'Summarised by Reziproq',
    week: (done: number, prepared: number) =>
      `This week Reziproq completed ${done} ${plural(done, 'task', 'tasks')} and prepared ${prepared} ${plural(prepared, 'draft', 'drafts')}.`,
    adoption: (percent: number) => `In the last eight weeks you adopted ${percent} % unchanged.`,
    adoptionNone: 'You have not decided any draft in the last eight weeks.',
    tasksLabel: 'Tasks of Reziproq',
    switchLabel: (task: string) => `How much Reziproq does itself for “${task}”`,
    levels: { suggest: 'Suggest', prepare: 'Prepare', do: 'Do' } as Record<WorkerLevel, string>,
    tasks: {
      inbox: { name: 'Inbox', does: 'Assign meetings and mails to relationships' },
      commitment_followup: {
        name: 'Commitment follow-up',
        does: 'Remind suppliers of due commitments, as a message from Reziproq',
      },
      contribution_followup: {
        name: 'Contribution follow-up',
        does: 'Remind of open contributions to a meeting two days before the deadline',
      },
      deck_build: {
        name: 'Build deck',
        does: 'after the contribution deadline, the deck for the meeting as a draft',
      },
      deal_followup: {
        name: 'Deal follow-ups',
        does: 'once a deal is in force, one commitment per agreed condition, reversible in Done',
      },
      meeting_brief: {
        name: 'Meeting briefing',
        does: 'before important meetings, lead time per meeting type',
      },
      meeting_capture: {
        name: 'Meeting outcomes',
        does: 'Commitments, tasks and questions from the notes',
      },
      import_assign: { name: 'Import', does: 'Assign spend and suppliers' },
      rating_prefill: {
        name: 'Prefill ratings',
        does: 'open ratings and new rounds from existing data',
      },
      feedback: {
        name: 'Feedback',
        does: 'Prepare waves, remind about responses, summarise free text',
      },
      invitation: {
        name: 'Invite',
        does: 'Invite contacts with reminded commitments, remind before expiry',
      },
      mandate: {
        name: 'Derive mandate',
        does: 'Goals and limits from supplier plan and rules',
      },
      segment_suggest: {
        name: 'Suggest segment',
        does: 'quarterly from spend and commitments',
      },
      early_warning: {
        name: 'Early warning',
        does: 'Hints with reasons; high impact comes into focus',
      },
      value_finder: { name: 'Value finder', does: 'Value potentials, monthly for focus suppliers' },
      market_signals: {
        name: 'Market signals',
        does: 'Map signals from public sources to relationships',
      },
      should_cost: {
        name: 'Compute should cost',
        does: 'Should cost and drivers per part family, only for you',
      },
      hypothesis_check: {
        name: 'Check hypotheses',
        does: 'Assumptions and goals every morning; raising only with your confirmation',
      },
      routine_replies: {
        name: 'Routine replies',
        does: 'Receipt and meeting confirmations, never with commitments',
      },
      supplier_inbox: {
        name: 'Assign customer mail',
        does: 'Assign customers’ mail and meetings to the right file',
      },
      supplier_replies: {
        name: 'Draft replies',
        does: 'Replies in the tone of your mails, as a draft in quick review',
      },
      supplier_deals: {
        name: 'Friction and deals',
        does: 'Assess friction and suggest deals, with reasons',
      },
      supplier_forms: {
        name: 'Forms and self-assessments',
        does: 'prefilled from your documents, each answer with its source',
      },
      supplier_negotiation: {
        name: 'Negotiate in requests',
        does: 'non-binding within your floor, at most 3 rounds',
      },
    } as Record<string, TaskText>,
    detail: join,
    unchanged: (unchanged: number, decided: number) => `${unchanged} of ${decided} unchanged`,
    newIn: (chapter: number) => `new in chapter ${chapter}`,
    off: 'switched off in the AI settings',
    capped: (level: string) => `at most ${level}, set by admins`,
    later: (levels: string[]) => `${levels.join(' and ')} coming later`,
    saveFailed: 'The level could not be saved. Please try again.',
    explain:
      'Suggest: a hint with reasons. Prepare: a finished draft in quick review. Do: Reziproq acts and reports it under Done, undoable with one click.',
    readOnly: 'As a reader you see the levels but cannot change them.',
    never: {
      title: 'Never automatic, at no level',
      items: [
        'Commitments on behalf of your side',
        'Approvals',
        'Confirmation of value',
        'Private content into shared areas',
        'Sending or confirming a deal',
        'Changing a mandate',
      ],
    },
    offer: {
      label: 'Offer from Reziproq',
      titles: { routine_replies: 'Send routine replies yourself' } as Record<string, string>,
      detail: (percent: number) => `${percent} % unchanged in 8 weeks`,
      chip: 'new',
      pending: 'offer available',
    },
    supplierWhere:
      'What Reziproq prepares or suggests for you, per customer only within that file.',
    supplierNever: {
      title: 'Never automatic, at no level',
      items: [
        'Commitments on behalf of your side',
        'Prices and terms',
        'Approvals',
        'Sending to the customer',
        'Sharing a cost range',
        'Floor, margin and derivation into the shared space',
      ],
    },
    whoLabel: 'Who sees what',
    who: {
      own: 'Your settings',
      ownDetail: 'apply only to you',
      admin: 'Budget, EU processing, research',
      adminDetail: 'set by admins',
      log: 'Log',
      logDetail: 'read everything that was done',
    },
  },
});
