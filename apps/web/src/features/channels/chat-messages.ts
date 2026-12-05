import { defineMessages } from '@/lib/i18n';

// KA-01 Chat (K7-d, Vorlage K7-Teams): Tageslage und Freigabe-Karte im Chatprogramm (Vorschau)

export const chatMessages = defineMessages({
  de: {
    brand: 'Reziproq',
    loading: 'Reziproq lädt',
    failed: 'Reziproq ist hier gerade nicht erreichbar.',
    off: 'Der Kanal Chat ist für dich oder deine Organisation aus. Hier kommt nichts an.',
    preview: (now: string) => `Vorschau · Chatprogramm stark vereinfacht · ${now}`,
    chat: 'Chat',
    chats: 'Chats',
    from: (time: string) => `Reziproq · Heute, ${time}`,
    release: 'Reziproq · Freigabe',
    greeting: 'Guten Morgen.',
    openToday: 'Heute öffnen',
    cardTitle: (title: string, period: string, amount: string, type: string) =>
      `Wirkung „${title}“ ${period} freigeben: ${amount} ${type}`,
    months: (from: string, to: string) => (from === to ? from : `${from} bis ${to}`),
    belowPlan: 'unter Plan',
    total: 'Zusammen',
    baseline: (price: string | null, frozen: string | null) =>
      [price ? `Baseline ${price} je Stück` : null, frozen ? `eingefroren ${frozen}` : null]
        .filter(Boolean)
        .join(', '),
    evidence: (text: string | null) =>
      `${text ? `Nachweis: ${text}. ` : ''}Danach bestätigt das Controlling; erst dann zählt der Wert als gesichert.`,
    approve: 'Freigeben',
    openFolder: 'Mappe öffnen',
    later: 'Morgen',
    approved: (name: string, time: string) =>
      `Freigegeben von ${name} um ${time}. Nachweis ist beim Controlling.`,
    laterDone: 'Die Karte kommt morgen wieder.',
    noCards: 'Keine Freigabe wartet auf dich.',
    releaseOff: 'Freigaben im Chat sind für eure Organisation aus; sie gehen in der Mappe.',
    failedRelease: 'Die Freigabe ist nicht durchgegangen. Bitte in der Mappe noch einmal.',
    types: { ebit: 'EBIT', cash: 'Cash', cost_avoidance: 'Kostenvermeidung' } as Record<
      string,
      string
    >,
    back: 'Demo-Regie',
  },
  en: {
    brand: 'Reziproq',
    loading: 'Reziproq is loading',
    failed: 'Reziproq cannot be reached here right now.',
    off: 'The chat channel is off for you or your organisation. Nothing arrives here.',
    preview: (now: string) => `Preview · chat program greatly simplified · ${now}`,
    chat: 'Chat',
    chats: 'Chats',
    from: (time: string) => `Reziproq · today, ${time}`,
    release: 'Reziproq · approval',
    greeting: 'Good morning.',
    openToday: 'Open Today',
    cardTitle: (title: string, period: string, amount: string, type: string) =>
      `Approve impact “${title}” ${period}: ${amount} ${type}`,
    months: (from: string, to: string) => (from === to ? from : `${from} to ${to}`),
    belowPlan: 'below plan',
    total: 'Total',
    baseline: (price: string | null, frozen: string | null) =>
      [price ? `baseline ${price} per unit` : null, frozen ? `frozen ${frozen}` : null]
        .filter(Boolean)
        .join(', '),
    evidence: (text: string | null) =>
      `${text ? `Evidence: ${text}. ` : ''}Controlling confirms next; only then the value counts as secured.`,
    approve: 'Approve',
    openFolder: 'Open folder',
    later: 'Tomorrow',
    approved: (name: string, time: string) =>
      `Approved by ${name} at ${time}. The evidence is with controlling.`,
    laterDone: 'The card comes back tomorrow.',
    noCards: 'No approval is waiting for you.',
    releaseOff: 'Approvals in chat are off for your organisation; they happen in the folder.',
    failedRelease: 'The approval did not go through. Please try again in the folder.',
    types: { ebit: 'EBIT', cash: 'cash', cost_avoidance: 'cost avoidance' } as Record<
      string,
      string
    >,
    back: 'Demo director',
  },
});
