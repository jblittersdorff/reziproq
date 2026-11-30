import type { MandateTaskKey, WorkerLevel } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// MD-01 (K2-g.2, Vorlage K2-Mandat): Texte der Seite Mandat, der Zeile im Profil-Blatt und von Heute.

type Tasks = Record<MandateTaskKey, { name: string; does: (name: string) => string }>;

export const mandateMessages = defineMessages({
  de: {
    title: (name: string) => `Mandat für ${name}`,
    where: 'Ziel, Grenzen und was Reziproq in dieser Beziehung selbst tut · nur für euch',
    loading: 'Mandat wird geladen',
    failed: 'Das Mandat konnte nicht geladen werden.',
    retryFailed: 'Hat nicht geklappt. Bitte noch einmal.',
    next: {
      kicker: 'Als Nächstes · aus dem Lieferantenplan abgeleitet',
      title: 'Mandat bestätigen, dann prüft Reziproq Deals und Antworten dagegen',
      text: (plan: string, rules: string | null) =>
        `Reziproq hat Ziel und Grenzen aus dem ${plan}${rules ? ` und den ${rules}` : ''} übernommen. Erst mit deiner Bestätigung gilt das Mandat.`,
      confirm: 'Bestätigen',
      adjust: 'Anpassen',
      deriveKicker: 'Als Nächstes',
      deriveTitle: 'Mandat aus dem Lieferantenplan ableiten',
      deriveText:
        'Reziproq liest Lieferantenplan und Spielregeln und legt Ziel und Grenzen als Entwurf an. Es gilt erst mit deiner Bestätigung.',
      derive: 'Ableiten',
    },
    confirmed: 'Bestätigt: Das Mandat gilt jetzt.',
    changed: (version: number) => `Das Mandat gilt jetzt in Version ${version}.`,
    status: {
      draft: (date: string) => `Entwurf von Reziproq vom ${date}, noch nicht bestätigt`,
      confirmed: (version: number, by: string | null, date: string) =>
        `Gilt seit ${date}${by ? ` · bestätigt von ${by}` : ''} · Version ${version}`,
      required: 'Pflicht für Fokuslieferanten',
      optional: 'freiwillig',
    },
    readOnly: (lead: string | null) =>
      `Bestätigen und ändern können Admins, der SRO und der Lead der Beziehung${lead ? ` (${lead})` : ''}.`,
    empty: {
      title: 'Noch kein Mandat',
      required:
        'Für Fokuslieferanten ist ein Mandat Pflicht. Es entsteht aus einem freigegebenen Lieferantenplan.',
      optional:
        'Ein Mandat ist hier freiwillig. Es entsteht aus einem freigegebenen Lieferantenplan.',
      noPlan: 'Ohne freigegebenen Lieferantenplan gibt es nichts abzuleiten.',
    },
    limits: {
      heading: 'Ziel und Grenzen',
      never: (name: string) => `${name} sieht es nie`,
      goal: 'Ziel',
      none: 'Keine Grenzen. Reziproq prüft dann nichts gegen dieses Mandat.',
    },
    tasks: {
      heading: 'Was Reziproq hier selbst tut',
      asAgent: 'wie in Mein Agent',
      off: 'in Mein Agent aus',
      switchLabel: (task: string) => `Wie viel Reziproq bei „${task}“ selbst tut`,
      note: 'Das Mandat kann Reziproq hier nur bremsen, nie weiter lassen als Mein Agent erlaubt. Neue Zusagen eurer Seite, Preise und Unterschriften gibt immer ein Mensch.',
      pending: 'Stufen geändert · sie gelten mit der Bestätigung',
      pendingCurrent: 'Stufen geändert · sie gelten, wenn du speicherst',
      save: 'Stufen speichern',
      levels: { suggest: 'Vorschlagen', prepare: 'Vorbereiten', do: 'Erledigen' } as Record<
        WorkerLevel,
        string
      >,
      names: {
        inbox: { name: 'Postfach', does: (name: string) => `Mails ${name} zuordnen` },
        commitment_followup: {
          name: 'An Zusagen erinnern',
          does: (name: string) => `${name} an bestehende Zusagen erinnern`,
        },
        routine_replies: {
          name: 'Routineantworten',
          does: () => 'Antworten in eurem Ton entwerfen',
        },
        rating_prefill: { name: 'Bewertung vorausfüllen', does: () => 'aus Daten, mit Begründung' },
        feedback: { name: 'Feedback', does: () => 'Wellen vor QBR und JBP vorbereiten' },
        invitation: {
          name: 'Einladen',
          does: (name: string) => `Ansprechpartner von ${name} einladen`,
        },
      } as Tasks,
    },
    sources: {
      heading: 'Woher das Mandat kommt',
    },
    effects: {
      heading: 'Was ein Mandat bewirkt',
      deal: 'Liegt ein Deal außerhalb, sagt Reziproq es dir, bevor du zusagst.',
      reply:
        'Eine Antwort, die eine Grenze überschreitet, bereitet Reziproq nicht vor. In der Mappe steht dann, welche Grenze und um wie viel.',
    },
    edit: {
      heading: 'Ziel und Grenzen anpassen',
      goal: (index: number) => `Ziel ${index}`,
      text: (label: string) => `${label}: Text`,
      from: (label: string) => `${label}: von`,
      to: (label: string) => `${label}: bis`,
      max: (label: string) => `${label}: höchstens`,
      units: { percent: '%', months: 'Monate', years: 'Jahre' },
      save: 'Anpassen und bestätigen',
      cancel: 'Abbrechen',
      invalid: 'Bitte jede Zahl prüfen; bei einer Spanne ist „von“ kleiner als „bis“.',
    },
    // Profil-Blatt (Vorlage K2-Profil)
    row: {
      detail: 'Ziel, Grenzen und was Reziproq hier selbst tut',
      confirm: 'bestätigen',
      valid: 'gilt',
      missing: 'fehlt',
    },
  },
  en: {
    title: (name: string) => `Mandate for ${name}`,
    where: 'Goals, limits and what Reziproq does itself in this relationship · only for you',
    loading: 'Loading the mandate',
    failed: 'The mandate could not be loaded.',
    retryFailed: 'That did not work. Please try again.',
    next: {
      kicker: 'Next · derived from the supplier plan',
      title: 'Confirm the mandate, then Reziproq checks deals and replies against it',
      text: (plan: string, rules: string | null) =>
        `Reziproq took goals and limits from the ${plan}${rules ? ` and the ${rules}` : ''}. The mandate applies only once you confirm it.`,
      confirm: 'Confirm',
      adjust: 'Adjust',
      deriveKicker: 'Next',
      deriveTitle: 'Derive the mandate from the supplier plan',
      deriveText:
        'Reziproq reads the supplier plan and rules and creates goals and limits as a draft. It applies only once you confirm it.',
      derive: 'Derive',
    },
    confirmed: 'Confirmed: the mandate applies now.',
    changed: (version: number) => `The mandate now applies in version ${version}.`,
    status: {
      draft: (date: string) => `Draft by Reziproq from ${date}, not confirmed yet`,
      confirmed: (version: number, by: string | null, date: string) =>
        `Applies since ${date}${by ? ` · confirmed by ${by}` : ''} · version ${version}`,
      required: 'Required for focus suppliers',
      optional: 'optional',
    },
    readOnly: (lead: string | null) =>
      `Admins, the SRO and the lead of the relationship${lead ? ` (${lead})` : ''} can confirm and change it.`,
    empty: {
      title: 'No mandate yet',
      required:
        'A mandate is required for focus suppliers. It comes from an approved supplier plan.',
      optional: 'A mandate is optional here. It comes from an approved supplier plan.',
      noPlan: 'Without an approved supplier plan there is nothing to derive.',
    },
    limits: {
      heading: 'Goals and limits',
      never: (name: string) => `${name} never sees it`,
      goal: 'Goal',
      none: 'No limits. Reziproq then checks nothing against this mandate.',
    },
    tasks: {
      heading: 'What Reziproq does itself here',
      asAgent: 'as in My agent',
      off: 'off in My agent',
      switchLabel: (task: string) => `How much Reziproq does itself for “${task}”`,
      note: 'The mandate can only slow Reziproq down here, never let it go further than My agent allows. New commitments of your side, prices and signatures are always given by a person.',
      pending: 'Levels changed · they apply with the confirmation',
      pendingCurrent: 'Levels changed · they apply when you save',
      save: 'Save levels',
      levels: { suggest: 'Suggest', prepare: 'Prepare', do: 'Do' } as Record<WorkerLevel, string>,
      names: {
        inbox: { name: 'Inbox', does: (name: string) => `Assign mails of ${name}` },
        commitment_followup: {
          name: 'Commitment reminders',
          does: (name: string) => `Remind ${name} of existing commitments`,
        },
        routine_replies: { name: 'Routine replies', does: () => 'Draft replies in your tone' },
        rating_prefill: { name: 'Prefill ratings', does: () => 'from data, with reasons' },
        feedback: { name: 'Feedback', does: () => 'Prepare waves before QBR and JBP' },
        invitation: { name: 'Invite', does: (name: string) => `Invite contacts of ${name}` },
      } as Tasks,
    },
    sources: {
      heading: 'Where the mandate comes from',
    },
    effects: {
      heading: 'What a mandate does',
      deal: 'If a deal is outside, Reziproq tells you before you commit.',
      reply:
        'Reziproq does not prepare a reply that crosses a limit. The folder then states which limit and by how much.',
    },
    edit: {
      heading: 'Adjust goals and limits',
      goal: (index: number) => `Goal ${index}`,
      text: (label: string) => `${label}: text`,
      from: (label: string) => `${label}: from`,
      to: (label: string) => `${label}: to`,
      max: (label: string) => `${label}: at most`,
      units: { percent: '%', months: 'months', years: 'years' },
      save: 'Adjust and confirm',
      cancel: 'Cancel',
      invalid: 'Please check every number; for a range, “from” is lower than “to”.',
    },
    row: {
      detail: 'Goals, limits and what Reziproq does itself here',
      confirm: 'confirm',
      valid: 'applies',
      missing: 'missing',
    },
  },
});
