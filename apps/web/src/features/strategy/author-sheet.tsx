import type { StrategyReadiness, StrategyView } from '@reziproq/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { LoadingState } from '@/components/ui/loading-state';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { StatusLine } from '@/components/ui/status-line';
import { useToken } from '@/features/ratings/use-rating';
import { draftStrategy, strategyReadinessQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { strategyMessages } from './strategy-messages';

// ST-01 (K6-b.2, E-K6-10, T6-22), nach Vorlage K6-Autor: Blatt „Strategie entwerfen lassen“. Vor
// dem Start steht, welche Daten bereitliegen oder fehlen; was fehlt, fragt Reziproq beim Team an.
//
// Bewusste Abweichung: Der Entwurf entsteht aus euren Daten in wenigen Sekunden (nicht in etwa 20
// Minuten mit Nachricht in Heute); Texte des Modells für Markt, Stärken, Schwächen und Hebel kommen
// mit den Marktsignalen (K6-e).

type Text = (typeof strategyMessages)['de']['author'];

function detailOf(
  item: StrategyReadiness['items'][number],
  readiness: StrategyReadiness,
  text: Text,
  locale: Locale,
) {
  const lead = readiness.lead?.name ?? text.someone;
  switch (item.key) {
    case 'spend':
      return item.present
        ? text.details.spend(
            formatMoney({ amountCents: item.spendCents ?? 0, currency: 'EUR' }, locale, {
              compact: true,
            }),
            item.suppliers ?? 0,
          )
        : text.details.spendMissing;
    case 'rating':
      return item.present ? text.details.rating : text.details.ratingMissing;
    case 'parent':
      return text.details.parentMissing(lead);
    case 'costs':
      return text.details.costsMissing;
    default:
      return text.details.roadmapMissing(lead);
  }
}

function labelOf(item: StrategyReadiness['items'][number], year: number, text: Text) {
  if (item.key === 'spend') return text.items.spend(year - 1);
  if (item.key === 'parent') return text.items.parent(year);
  return text.items[item.key];
}

export function AuthorSheet({
  groupId,
  open,
  onClose,
  onCreated,
}: {
  groupId: string;
  open: boolean;
  onClose: () => void;
  onCreated: (view: StrategyView) => void;
}) {
  const all = useMessages(strategyMessages);
  const text = all.author;
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...strategyReadinessQueryOptions(accessToken, groupId),
    enabled: open && accessToken !== '',
  });
  const start = useMutation({
    mutationFn: () => draftStrategy(accessToken, groupId),
    onSuccess: (view) => onCreated(view),
  });
  const readiness = query.data;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={readiness ? text.title(readiness.group.name) : text.open}
      subtitle={text.subtitle}
      closeLabel={text.close}
    >
      {!readiness ? (
        <LoadingState label={text.open} />
      ) : (
        <div className="flex flex-col gap-5.5">
          <RowGroup label={text.data} level={3}>
            {readiness.items.map((item) => (
              <Row
                key={item.key}
                title={labelOf(item, readiness.year, text)}
                detail={detailOf(item, readiness, text, locale)}
                value={
                  <Badge variant={item.present ? 'success' : 'warning'}>
                    {item.present ? text.present : text.missing}
                  </Badge>
                }
                wrap
              />
            ))}
          </RowGroup>
          <RowGroup label={text.perPart} level={3}>
            {text.parts.map((part, index) => (
              <Row
                key={part}
                title={all.partHeading(index + 1, all.parts[index] ?? '')}
                detail={part}
                wrap
              />
            ))}
          </RowGroup>
          <RowGroup label={all.rule} level={3}>
            <Row title={text.rule} wrap />
          </RowGroup>
          <RowGroup label={text.duration} level={3}>
            <Row title={text.durationText} wrap />
          </RowGroup>
          <RowGroup label={text.team} level={3}>
            <Row
              title={text.teamText(readiness.lead?.name ?? null, Math.max(0, readiness.team - 1))}
              wrap
            />
          </RowGroup>
          {readiness.blocked && (
            <StatusLine message={text.blocked[readiness.blocked]} tone="warning" />
          )}
          {start.isError && <StatusLine message={text.blocked.keine_berechtigung} tone="warning" />}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!readiness.canStart}
              loading={start.isPending}
              onClick={() => start.mutate()}
            >
              {text.start}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {text.later}
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
