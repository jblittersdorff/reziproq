import type { MarketEffect } from '@reziproq/shared';
import { defineMessages } from '@/lib/i18n';

// MS-01 (K6-e.2, Vorlage K6-Signal): Texte des Blatts „Marktsignal“ und der Signal-Listen

type Status = MarketEffect['status'];

export const marketSignalMessages = defineMessages({
  de: {
    loading: 'Marktsignal wird geladen',
    failed: 'Das Marktsignal ließ sich nicht laden.',
    close: 'Marktsignal schließen',
    subtitle: (source: string | null, when: string, group: string) =>
      [source, `erkannt ${when}`, `Warengruppe ${group}`].filter(Boolean).join(' · '),
    computed: 'Gerechnet von Reziproq',
    perRelationship: 'Was es je Beziehung bedeutet',
    statuses: {
      klausel: 'Klausel',
      risiko: 'Risiko',
      geschuetzt: 'geschützt',
      beobachten: 'beobachten',
    } satisfies Record<Status, string>,
    clause: (
      note: string | null,
      base: string,
      threshold: string,
      starts: string | null,
      percent: string,
      amount: string,
    ) =>
      `${note ? `${note}, ` : ''}Basis ${base}, Schwelle ${threshold} %: greift${starts ? ` ab ${starts}` : ''} mit ≈ +${percent} % · ≈ ${amount} im Jahr`,
    clauseBelow: (base: string, threshold: string) =>
      `Klausel mit Basis ${base}, Schwelle ${threshold} %: greift noch nicht`,
    risk: (quarter: number | null, span: string) =>
      `keine Klausel · Nachforderung${quarter ? ` im Q${quarter}` : ''} möglich, ≈ ${span}`,
    riskOpen: 'keine Klausel · Nachforderung möglich',
    fixed: (until: string) => `Festpreis bis ${until}`,
    watch: (note: string | null, material: string) =>
      note ? `${note}: ${material} erhöht den Druck` : `${material}: beobachten`,
    calc: 'Rechenweg',
    calcClause: (volume: string, share: string, change: string, threshold: string) =>
      `${volume} × ${share} % × (${change} − ${threshold}) %`,
    calcRisk: (volume: string, share: string, change: string) =>
      `${volume} × ${share} % × ${change} %, Spanne für Verhandlung`,
    span: (low: string, high: string) => `${low} bis ${high}`,
    about: (amount: string) => `≈ ${amount}`,
    proposals: (count: number) => `Was Reziproq vorschlägt · ${count}`,
    proposalTitle: {
      hinweis: (supplier: string, base: string) => `${supplier}: an Basis ${base} festhalten`,
      teil4: (supplier: string, award: string | null) =>
        award
          ? `${supplier}: Klausel in die Ausschreibung ${award}`
          : `${supplier}: Klausel in die nächste Ausschreibung`,
      teil3: (code: string | null, material: string, rising: boolean) =>
        `Strategie: Risiko${code ? ` ${code}` : ''} „${material} ${rising ? 'steigt' : 'fällt'}“`,
    },
    proposalDetail: {
      hinweis: (label: string | null) => `${label ?? 'Vertrag'} · Hinweis in der Akte`,
      teil4: 'Strategie, Teil 4 · Entwurf',
      teil3: (version: number | null) =>
        version ? `Teil 3 · Entwurf für Version ${version}` : 'Teil 3 · für den nächsten Entwurf',
    },
    chips: { hinweis: 'Hinweis', teil4: 'Entwurf', teil3: 'Entwurf' },
    accept: 'Vorschläge übernehmen',
    decline: 'Verwerfen',
    reason: 'Warum verwerfen?',
    declineConfirm: 'Verwerfen mit Grund',
    onlyTeam: 'Vorschläge übernimmt oder verwirft das Team der Warengruppe.',
    noVersion:
      'Keine Version im Entwurf: Reziproq nimmt die Entwürfe in den nächsten Entwurf mit, eine neue Version entsteht nicht.',
    accepted: (who: string | null, when: string, version: number | null) =>
      `Übernommen${who ? ` von ${who}` : ''} am ${when}${version ? ` · steht in Version ${version}` : ' · kommt in den nächsten Entwurf'}`,
    declined: (who: string | null, when: string) =>
      `Verworfen${who ? ` von ${who}` : ''} am ${when}`,
    done: {
      uebernehmen: 'Übernommen. Die Entwürfe stehen in der Strategie, der Hinweis in der Akte.',
      verwerfen: 'Verworfen.',
    },
    rule: 'Woher Marktsignale kommen',
    ruleChip: 'Regel',
    ruleText:
      'Aus öffentlichen Quellen und euren eigenen Verträgen. Reziproq teilt sie nie mit Lieferanten und nutzt keine Daten anderer Kunden.',
    sourceLine: (name: string, license: string, schedule: string, owner: string | null) =>
      [name, license, schedule, owner ? `zuständig ${owner}` : null].filter(Boolean).join(' · '),
    licenses: { frei: 'frei nutzbar', eigene: 'eigene Daten', lizenzpflichtig: 'mit Lizenz' },
    list: (count: number) => `Marktsignale · ${count}`,
    affected: (names: string[]) => `trifft ${names.join(' und ')}`,
    isNew: 'neu',
    none: 'Keine neuen Marktsignale.',
  },
  en: {
    loading: 'Loading market signal',
    failed: 'The market signal could not be loaded.',
    close: 'Close market signal',
    subtitle: (source: string | null, when: string, group: string) =>
      [source, `detected ${when}`, `category ${group}`].filter(Boolean).join(' · '),
    computed: 'Calculated by Reziproq',
    perRelationship: 'What it means for each relationship',
    statuses: {
      klausel: 'Clause',
      risiko: 'Risk',
      geschuetzt: 'protected',
      beobachten: 'watch',
    } satisfies Record<Status, string>,
    clause: (
      note: string | null,
      base: string,
      threshold: string,
      starts: string | null,
      percent: string,
      amount: string,
    ) =>
      `${note ? `${note}, ` : ''}base ${base}, threshold ${threshold}%: applies${starts ? ` from ${starts}` : ''} with ≈ +${percent}% · ≈ ${amount} a year`,
    clauseBelow: (base: string, threshold: string) =>
      `Clause with base ${base}, threshold ${threshold}%: does not apply yet`,
    risk: (quarter: number | null, span: string) =>
      `no clause · claim possible${quarter ? ` in Q${quarter}` : ''}, ≈ ${span}`,
    riskOpen: 'no clause · claim possible',
    fixed: (until: string) => `Fixed price until ${until}`,
    watch: (note: string | null, material: string) =>
      note ? `${note}: ${material} adds pressure` : `${material}: watch`,
    calc: 'Calculation',
    calcClause: (volume: string, share: string, change: string, threshold: string) =>
      `${volume} × ${share}% × (${change} − ${threshold})%`,
    calcRisk: (volume: string, share: string, change: string) =>
      `${volume} × ${share}% × ${change}%, range for negotiation`,
    span: (low: string, high: string) => `${low} to ${high}`,
    about: (amount: string) => `≈ ${amount}`,
    proposals: (count: number) => `What Reziproq suggests · ${count}`,
    proposalTitle: {
      hinweis: (supplier: string, base: string) => `${supplier}: hold on to base ${base}`,
      teil4: (supplier: string, award: string | null) =>
        award
          ? `${supplier}: clause in the ${award} tender`
          : `${supplier}: clause in the next tender`,
      teil3: (code: string | null, material: string, rising: boolean) =>
        `Strategy: risk${code ? ` ${code}` : ''} “${material} ${rising ? 'rises' : 'falls'}”`,
    },
    proposalDetail: {
      hinweis: (label: string | null) => `${label ?? 'Contract'} · note in the file`,
      teil4: 'Strategy, part 4 · draft',
      teil3: (version: number | null) =>
        version ? `Part 3 · draft for version ${version}` : 'Part 3 · for the next draft',
    },
    chips: { hinweis: 'Note', teil4: 'Draft', teil3: 'Draft' },
    accept: 'Adopt suggestions',
    decline: 'Discard',
    reason: 'Why discard?',
    declineConfirm: 'Discard with reason',
    onlyTeam: 'The category team adopts or discards suggestions.',
    noVersion:
      'No version in draft: Reziproq takes the drafts into the next draft; no new version is created.',
    accepted: (who: string | null, when: string, version: number | null) =>
      `Adopted${who ? ` by ${who}` : ''} on ${when}${version ? ` · in version ${version}` : ' · goes into the next draft'}`,
    declined: (who: string | null, when: string) =>
      `Discarded${who ? ` by ${who}` : ''} on ${when}`,
    done: {
      uebernehmen: 'Adopted. The drafts are in the strategy, the note is in the file.',
      verwerfen: 'Discarded.',
    },
    rule: 'Where market signals come from',
    ruleChip: 'Rule',
    ruleText:
      'From public sources and your own contracts. Reziproq never shares them with suppliers and uses no data of other customers.',
    sourceLine: (name: string, license: string, schedule: string, owner: string | null) =>
      [name, license, schedule, owner ? `owner ${owner}` : null].filter(Boolean).join(' · '),
    licenses: { frei: 'free to use', eigene: 'own data', lizenzpflichtig: 'licensed' },
    list: (count: number) => `Market signals · ${count}`,
    affected: (names: string[]) => `affects ${names.join(' and ')}`,
    isNew: 'new',
    none: 'No new market signals.',
  },
});
