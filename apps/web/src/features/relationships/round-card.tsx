import type { SegmentRound, SegmentRoundSupplier } from '@reziproq/shared';
import { displayNameOf } from '@reziproq/shared';
import { Badge } from '@/components/ui/badge';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { routerLink } from '@/features/shell/navigation';
import { shortDate } from '@/features/start/next-action';
import { useLocale, useMessages } from '@/lib/i18n';
import { roundCardMessages } from './round-card-messages';
import { roundRows } from './segments-view';

// BZ-01 (K2-e.4, Vorlagen K2-Segmente und Lieferanten, T2-I15, T2-I16): Karte der laufenden
// Bewertungsrunde, „Wie die Runde entstand“ und Als Nächstes der Linse Segmente. Die Zahlen kommen
// aus GET /api/beziehungen/segmente/runde; Status steht immer als Text im Chip.

type Text = (typeof roundCardMessages)['de'];
type Round = NonNullable<SegmentRound['round']>;

const tones: Record<SegmentRoundSupplier['state'], 'success' | 'warning' | 'neutral' | 'shared'> = {
  decided: 'success',
  decide: 'warning',
  agreed: 'neutral',
  draft: 'shared',
  open: 'neutral',
};

const nameOf = (name: string) => displayNameOf(name).name;

/** Ziel je Stand: Akte, Segment-Mappe (nur wer festlegen darf) oder der eigene Entwurf */
function hrefOf(supplier: SegmentRoundSupplier): string | undefined {
  switch (supplier.state) {
    case 'decided':
    case 'agreed':
      return `/beziehungen/${supplier.relationshipId}`;
    case 'decide':
      return supplier.canDecide ? `/mappe/segment/${supplier.relationshipId}` : undefined;
    case 'draft':
      return supplier.draftId ? `/kurz-pruefen?entwurf=${supplier.draftId}` : undefined;
    default:
      return undefined;
  }
}

function detailOf(text: Text, supplier: SegmentRoundSupplier, due: string) {
  const counts = text.counts(supplier.submitted, supplier.total);
  switch (supplier.state) {
    case 'decided':
      return text.detail.decided(counts, supplier.segment);
    case 'decide':
      return text.detail.decide(counts);
    case 'agreed':
      return text.detail.agreed(counts);
    case 'draft':
      return text.detail.draft(counts);
    default:
      return text.detail.open(counts, supplier.mine === 'open', due);
  }
}

/**
 * Bewertungsrunde in der Linse Segmente (Anker `#runde`): Stand über alle Aufträge mit Bewertenden,
 * Frist und Anteil, darunter je Stand der größte Lieferant und „N weitere“. Ohne laufende Runde
 * entfällt die Karte; die bisherigen Seiten der Runden stehen unter „Portfolio im Detail“.
 */
export function RoundCard({ data, canManage }: { data: SegmentRound; canManage: boolean }) {
  const text = useMessages(roundCardMessages);
  const { locale } = useLocale();
  if (!data.round) return null;
  return (
    <div id="runde" className="scroll-mt-6">
      <RoundRows
        round={data.round}
        suppliers={data.suppliers}
        text={text}
        locale={locale}
        canManage={canManage}
      />
    </div>
  );
}

function RoundRows({
  round,
  suppliers,
  text,
  locale,
  canManage,
}: {
  round: Round;
  suppliers: SegmentRoundSupplier[];
  text: Text;
  locale: string;
  canManage: boolean;
}) {
  const due = shortDate(locale, round.dueDate);
  const { shown, rest } = roundRows(suppliers);
  const percent = round.total > 0 ? Math.round((round.submitted / round.total) * 100) : 0;
  return (
    <RowGroup label={round.name}>
      <Row
        title={text.progress(round.submitted, round.total)}
        detail={text.progressDetail(round.raters, due)}
        value={<Badge variant="shared">{text.percent(percent)}</Badge>}
        wrap
      />
      {shown.map((supplier) => {
        const href = hrefOf(supplier);
        return (
          <Row
            key={supplier.relationshipId}
            {...(href ? { href } : {})}
            title={nameOf(supplier.name)}
            detail={detailOf(text, supplier, due)}
            value={<Badge variant={tones[supplier.state]}>{text.chips[supplier.state]}</Badge>}
            wrap
            renderLink={routerLink}
          />
        );
      })}
      {rest.count > 0 && (
        <Row title={text.rest(rest.count)} detail={text.restDetail(rest.complete)} wrap />
      )}
      {/* E-K2-34 (K2-e.5c): Frist, Schließen und Nachnominieren auf der Seite der Runde */}
      {canManage && (
        <Row
          href={`/portfolio/runden/${round.id}`}
          title={text.change}
          detail={text.changeDetail}
          wrap
          renderLink={routerLink}
        />
      )}
    </RowGroup>
  );
}

/** „Wie die Runde entstand“ (T2-I15): Herkunft, Gründe der Auswahl und wer bestätigt hat */
export function RoundOrigin({
  round,
  criteria,
}: {
  round: Round;
  /** Zeile „Kriterien und Gewicht“ zum Segmentmodell, wenn die Person es sehen darf */
  criteria?: React.ReactNode;
}) {
  const text = useMessages(roundCardMessages);
  const { origin } = round;
  const reasons = origin.reasons.map((entry) => text.origin.reasons[entry.key](entry.count));
  const by = origin.by
    ? origin.kind === 'reziproq'
      ? text.origin.confirmed(origin.by)
      : text.origin.created(origin.by)
    : null;
  return (
    <RowGroup label={text.origin.heading}>
      <Row
        title={origin.kind === 'reziproq' ? text.origin.reziproq : text.origin.human}
        detail={[reasons.join(', '), by].filter(Boolean).join(' · ') || undefined}
        wrap
      />
      {criteria}
    </RowGroup>
  );
}

/**
 * Als Nächstes der Linse Segmente (Vorlage K2-Segmente): eine offene Segment-Mappe, die die Person
 * festlegen darf, sonst die eigene vorausgefüllte Bewertung. Ohne beides gilt das Thema der Liste.
 */
export function RoundNextCard({ data }: { data: SegmentRound }) {
  const text = useMessages(roundCardMessages);
  const { locale } = useLocale();
  const next = data.next;
  const round = data.round;
  if (!next || !round) return null;
  const kicker = text.next.kicker(round.name, shortDate(locale, round.dueDate));
  const name = nameOf(next.name);
  if (next.kind === 'decide') {
    return (
      <NextCard
        kicker={kicker}
        title={text.next.decideTitle(name, next.criterion)}
        text={text.next.decideText(next.values.length, next.values.map(String), name, next.options)}
        action={{ label: text.next.decideAction, href: `/mappe/segment/${next.relationshipId}` }}
        renderLink={routerLink}
      />
    );
  }
  return (
    <NextCard
      kicker={kicker}
      title={text.next.draftTitle(name)}
      text={text.next.draftText}
      action={{ label: text.next.draftAction, href: `/kurz-pruefen?entwurf=${next.draftId}` }}
      renderLink={routerLink}
    />
  );
}

/**
 * Rechte Spalte der Liste (Vorlage Lieferanten): Stand der Runde mit offenen Entscheidungen und die
 * eigene vorausgefüllte Bewertung.
 */
export function RoundAside({ data }: { data: SegmentRound }) {
  const text = useMessages(roundCardMessages);
  const { locale } = useLocale();
  const round = data.round;
  if (!round) return null;
  const open = data.suppliers.filter((entry) => entry.state === 'decide' && entry.canDecide);
  const mine = data.suppliers.find((entry) => entry.draftId);
  return (
    <RowGroup label={text.list.heading(round.name)}>
      <Row
        href="/beziehungen?linse=segmente#runde"
        title={text.list.progress(round.submitted, round.total)}
        detail={text.list.progressDetail(shortDate(locale, round.dueDate), open.length)}
        wrap
        renderLink={routerLink}
      />
      {mine?.draftId && (
        <Row
          href={`/kurz-pruefen?entwurf=${mine.draftId}`}
          title={text.list.mine(nameOf(mine.name))}
          detail={text.list.mineDetail}
          value={<Badge variant="shared">{text.chips.draft}</Badge>}
          wrap
          renderLink={routerLink}
        />
      )}
    </RowGroup>
  );
}
