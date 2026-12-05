import type { WorkerLevel } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// AU-01 (K5-f.2): Mappe „Mehr Spielraum für …?“ nach Vorlage K5-Autonomie

type TaskText = { name: string; change: string; what: string };
const levelsDe: Record<WorkerLevel, string> = {
  suggest: 'Vorschlagen',
  prepare: 'Vorbereiten',
  do: 'Erledigen',
};
const levelsEn: Record<WorkerLevel, string> = { suggest: 'Suggest', prepare: 'Prepare', do: 'Do' };
const countDe = (n: number) => (n === 0 ? 'keiner' : n === 1 ? 'einer' : String(n));
const countEn = (n: number) => (n === 0 ? 'none' : n === 1 ? 'one' : String(n));

export const autonomyMessages = defineMessages({
  de: {
    title: (task: string) => `Mehr Spielraum für ${task}?`,
    where: 'Angebot von Reziproq · beruht auf 8 Wochen, in denen du die Entwürfe geprüft hast',
    back: 'Mein Agent',
    loading: 'Das Angebot wird geladen …',
    failed: 'Das Angebot konnte nicht geladen werden.',
    notFound: 'Dieses Angebot gibt es nicht, oder es gilt für jemand anderen.',
    notFoundText: 'Ein Angebot sieht nur die Person, der es gilt. Deine stehen in Mein Agent.',
    retry: 'Erneut versuchen',
    tasks: {
      routine_replies: {
        name: 'Routineantworten',
        change: 'Routineantworten selbst senden statt nur vorbereiten',
        what: 'Empfangs- und Terminbestätigungen',
      },
    } as Record<string, TaskText>,
    eyebrow: (date: string) => `Als Nächstes · Angebot · ${date}`,
    text: (unchanged: number, decided: number, what: string) =>
      `${unchanged} von ${decided} Entwürfen hast du in 8 Wochen unverändert gesendet. Reziproq bietet an, ${what} künftig selbst zu senden.`,
    accept: 'Annehmen',
    later: 'Nicht jetzt',
    acceptFailed: 'Das Annehmen hat nicht geklappt. Bitte noch einmal versuchen.',
    capped:
      'Deine Organisation erlaubt diese Stufe gerade nicht. Admins legen die Obergrenze fest.',
    accepted: (level: string, date: string) => `Am ${date} angenommen. Es gilt „${level}“.`,
    deferred: (date: string) => `Verschoben. Frühestens am ${date} fragt Reziproq wieder.`,
    toAgent: 'Zu Mein Agent',
    summaryHeading: 'Zusammengefasst von Reziproq',
    sources: ['Annahmequote', 'Goldset'],
    statement: (percent: number, task: string) =>
      `${percent} % deiner ${task} gingen unverändert raus. Die Schwelle für das Angebot liegt bei 95 % über mindestens 40 Fälle.`,
    kinds: {
      routine_receipt: 'Empfang bestätigen',
      routine_meeting: 'Termin bestätigen',
    } as Record<string, string>,
    of: (unchanged: number, decided: number) => `${unchanged} von ${decided}`,
    levels: levelsDe,
    change: {
      label: 'Was sich ändert',
      today: (level: string) => `Heute: ${level}`,
      todayDetail: 'Reziproq entwirft, du sendest',
      after: (level: string) => `Danach: ${level}`,
      afterDetail: (organization: string) =>
        `Reziproq sendet selbst, gekennzeichnet „Von Reziproq für ${organization}“`,
      log: 'Nachlesen und zurücknehmen',
      logDetail: 'jede gesendete Antwort steht in Erledigt',
      reset: 'Ein Fehler setzt zurück',
      resetDetail: (level: string) =>
        `korrigierst oder nimmst du eine Antwort zurück, gilt wieder ${level}, und Reziproq sagt dir, warum`,
    },
    never: {
      title: 'Nie automatisch',
      text: (organization: string) =>
        `Zusagen im Namen von ${organization}, Preise, Freigaben, Mandatsänderungen und alles, was Privates in die Mitte bringt. Daran ändert kein Angebot etwas.`,
    },
    scope: {
      label: 'Wo es gilt',
      all: 'Alle Beziehungen',
      allDetail: 'Mandate, die „wie in Mein Agent“ folgen, übernehmen die Stufe',
      mandate: (supplier: string) => `Mandat ${supplier}`,
      follows: (task: string, level: string) =>
        `${task} folgen Mein Agent · dort kannst du sie auf ${level} halten`,
      capped: (task: string, level: string) => `${task} bleiben dort höchstens auf ${level}`,
    },
    origin: {
      label: 'Woher das Angebot kommt',
      quota: 'Annahmequote',
      quotaDetail: (decided: number, since: string, changed: number) =>
        `${decided} Entwürfe seit ${since}, ${countDe(changed)} geändert`,
      goldset: (task: string) => `Goldset ${task}`,
      goldsetDetail: (passed: number, total: number) =>
        `${passed} von ${total} Testfällen bestanden, Stand heute`,
      rule: 'Regel',
      ruleDetail: 'ab 40 Fällen und 95 % unverändert',
    },
    footnote:
      'Reziproq bietet höhere Stufen nur an. Einschalten tust du, und nur bis zur Obergrenze, die deine Organisation erlaubt.',
  },
  en: {
    title: (task: string) => `More leeway for ${task}?`,
    where: 'Offer from Reziproq · based on 8 weeks in which you reviewed the drafts',
    back: 'My agent',
    loading: 'Loading the offer …',
    failed: 'The offer could not be loaded.',
    notFound: 'This offer does not exist, or it is meant for someone else.',
    notFoundText: 'Only the person an offer is meant for sees it. Yours are listed in my agent.',
    retry: 'Try again',
    tasks: {
      routine_replies: {
        name: 'routine replies',
        change: 'Send routine replies yourself instead of only preparing them',
        what: 'receipt and meeting confirmations',
      },
    } as Record<string, TaskText>,
    eyebrow: (date: string) => `Next · Offer · ${date}`,
    text: (unchanged: number, decided: number, what: string) =>
      `You sent ${unchanged} of ${decided} drafts unchanged in 8 weeks. Reziproq offers to send ${what} itself from now on.`,
    accept: 'Accept',
    later: 'Not now',
    acceptFailed: 'Accepting did not work. Please try again.',
    capped: 'Your organisation does not allow this level right now. Admins set the limit.',
    accepted: (level: string, date: string) => `Accepted on ${date}. “${level}” applies.`,
    deferred: (date: string) => `Postponed. Reziproq asks again on ${date} at the earliest.`,
    toAgent: 'To my agent',
    summaryHeading: 'Summarised by Reziproq',
    sources: ['Acceptance rate', 'Gold set'],
    statement: (percent: number, task: string) =>
      `${percent} % of your ${task} went out unchanged. The threshold for the offer is 95 % over at least 40 cases.`,
    kinds: {
      routine_receipt: 'Confirm receipt',
      routine_meeting: 'Confirm meeting',
    } as Record<string, string>,
    of: (unchanged: number, decided: number) => `${unchanged} of ${decided}`,
    levels: levelsEn,
    change: {
      label: 'What changes',
      today: (level: string) => `Today: ${level}`,
      todayDetail: 'Reziproq drafts, you send',
      after: (level: string) => `Afterwards: ${level}`,
      afterDetail: (organization: string) =>
        `Reziproq sends itself, marked “From Reziproq for ${organization}”`,
      log: 'Read and undo',
      logDetail: 'every sent reply is listed under Done',
      reset: 'A mistake resets',
      resetDetail: (level: string) =>
        `if you correct or undo a reply, ${level} applies again, and Reziproq tells you why`,
    },
    never: {
      title: 'Never automatic',
      text: (organization: string) =>
        `Commitments on behalf of ${organization}, prices, approvals, mandate changes and anything that brings private content into the shared space. No offer changes that.`,
    },
    scope: {
      label: 'Where it applies',
      all: 'All relationships',
      allDetail: 'Mandates that follow “as in my agent” take on the level',
      mandate: (supplier: string) => `Mandate ${supplier}`,
      follows: (task: string, level: string) =>
        `${task} follow my agent · you can keep them at ${level} there`,
      capped: (task: string, level: string) => `${task} stay at ${level} at most there`,
    },
    origin: {
      label: 'Where the offer comes from',
      quota: 'Acceptance rate',
      quotaDetail: (decided: number, since: string, changed: number) =>
        `${decided} drafts since ${since}, ${countEn(changed)} changed`,
      goldset: (task: string) => `Gold set ${task}`,
      goldsetDetail: (passed: number, total: number) =>
        `${passed} of ${total} test cases passed, as of today`,
      rule: 'Rule',
      ruleDetail: 'from 40 cases and 95 % unchanged',
    },
    footnote:
      'Reziproq only offers higher levels. You switch them on, and only up to the limit your organisation allows.',
  },
});
