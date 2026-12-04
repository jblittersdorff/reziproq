import { displayNameOf } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Monogram } from '@/components/ui/monogram';
import { Row, RowGroup } from '@/components/ui/row-group';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { dealListQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { dealMessages } from './deal-messages';

/**
 * Deals in der Akte des Käufers (DL-01, K5-c.2): je Deal Stand und letzte Änderung, die Zeile
 * öffnet den Deal. Ohne Deals erscheint die Gruppe nicht. Die Mappe „Deal entscheiden“ mit
 * Mandat-Prüfung und Optionen kommt mit K5-d.
 */
export function DealListGroup({
  relationshipId,
  counterpart,
}: {
  relationshipId: string;
  counterpart: string;
}) {
  const text = useMessages(dealMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...dealListQueryOptions(accessToken, `/beziehungen/${relationshipId}`),
    enabled: accessToken !== '',
  });
  const deals = query.data?.deals ?? [];
  if (deals.length === 0) return null;
  const name = displayNameOf(counterpart).name;
  return (
    <RowGroup tone="shared" label={text.list.label(deals.length)}>
      {deals.map((deal) => (
        <Row
          key={deal.id}
          href={`/beziehungen/${relationshipId}/deals/${deal.id}`}
          lead={<Monogram name={name} tone="petrol" />}
          title={text.title(deal.title)}
          detail={[text.status[deal.status] ?? deal.status, dayMonth(deal.updatedAt, locale)].join(
            ' · ',
          )}
          value={
            <Badge variant={deal.status === 'gilt' ? 'success' : 'warning'}>
              {text.status[deal.status] ?? deal.status}
            </Badge>
          }
          wrap
          renderLink={routerLink}
        />
      ))}
    </RowGroup>
  );
}
