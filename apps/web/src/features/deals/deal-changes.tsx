import { type Deal, termChanges } from '@reziproq/shared';
import { Monogram } from '@/components/ui/monogram';
import { Row, RowGroup } from '@/components/ui/row-group';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];
type Side = 'buyer' | 'supplier';

/**
 * Was die Antwort des Gegenübers gegenüber der eigenen Fassung ändert (DL-01 Ablauf 5 und 6, K5-d.5,
 * Vorlage L5-Bestaetigen-Mobil): geändert („3 statt 6 Monate verbindlich“), dazu, gestrichen, sonst
 * wie der eigene Vorschlag, mit Kennzeichnung. Steht vor „Als Nächstes“, solange das Gegenüber mit
 * Bedingung angenommen oder etwas anderes vorgeschlagen hat; beide Seiten sehen es so.
 */
export function DealChanges({
  deal,
  side,
  counterpart,
  text,
}: {
  deal: Deal;
  side: Side;
  counterpart: string;
  text: Text;
}) {
  const latest = deal.offers.at(-1);
  if (
    !latest ||
    latest.side === side ||
    (latest.kind !== 'annahme_mit_bedingung' && latest.kind !== 'gegenvorschlag') ||
    (deal.status !== 'beantwortet' && deal.status !== 'vorgeschlagen')
  ) {
    return null;
  }
  const own = [...deal.offers].reverse().find((offer) => offer.side === side);
  if (!own) return null;
  const changes = termChanges(own.terms, latest.terms);
  const lead = <Monogram name={counterpart} tone="petrol" />;
  return (
    <RowGroup tone="counterpart" label={text.changes[latest.kind](counterpart)}>
      {changes.changed.map((change) => (
        <Row
          key={`changed-${change.to.text}`}
          lead={lead}
          title={
            change.binding
              ? text.changes.binding(change.binding.to, change.binding.from)
              : change.to.text
          }
          detail={change.binding ? change.to.text : text.changes.instead(change.from.text)}
          wrap
        />
      ))}
      {changes.added.map((term) => (
        <Row
          key={`added-${term.text}`}
          lead={lead}
          title={text.changes.added(term.text)}
          detail={term.from}
          wrap
        />
      ))}
      {changes.removed.map((term) => (
        <Row
          key={`removed-${term.text}`}
          lead={lead}
          title={text.changes.removed(term.text)}
          wrap
        />
      ))}
      {changes.unchanged.length > 0 && (
        <Row
          lead={lead}
          title={text.changes.unchanged}
          detail={changes.unchanged.map((term) => term.text).join(' · ')}
          wrap
        />
      )}
      <Row
        lead={<Monogram name={latest.sentByName} tone="petrol" />}
        title={text.changes.marked(
          text.author[latest.authorKind] ?? latest.authorKind,
          latest.sentByName,
          counterpart,
        )}
        wrap
      />
    </RowGroup>
  );
}
