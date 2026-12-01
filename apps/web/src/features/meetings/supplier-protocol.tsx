import type { ProtocolItemView } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from 'react-oidc-context';
import { Row, RowGroup } from '@/components/ui/row-group';
import { useCustomerWorkspace } from '@/features/customers/customer-workspace';
import { supplierProtocolQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { afterMessages } from './after-messages';

// PR-01 (K3-e.4b, T3-12): das geteilte Protokoll auf der heutigen Terminseite des Lieferanten, nur
// lesen, wie das Deck (E-K3-25). Je Punkt Art, Text, Seite, Personen, Frist und Agendapunkt; ohne
// Zitate, Uhrzeiten aus dem Transkript, interne Punkte und Notizen (das liefert die API schon so).
// Bestätigt wird über den Link aus der Mail (BL-01). Die neue Lieferantenseite kommt mit K5.

const zone = 'Europe/Berlin';

export function SupplierProtocol({
  relationshipId,
  meetingId,
}: {
  relationshipId: string;
  meetingId: string;
}) {
  const text = useMessages(afterMessages);
  const format = useFormat();
  const { locale } = useLocale();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const workspace = useCustomerWorkspace(relationshipId);
  const query = useQuery({
    ...supplierProtocolQueryOptions(accessToken, relationshipId, meetingId),
    enabled: accessToken !== '',
  });
  const protocol = query.data?.protocol;
  if (!protocol) return null;
  const tag = locale === 'de' ? 'de-DE' : 'en-GB';
  const when = new Intl.DateTimeFormat(tag, {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: zone,
  }).format(new Date(protocol.sharedAt));
  const month = (iso: string) =>
    new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${iso}T00:00:00Z`),
    );
  const sides = text.supplierSides(workspace.data?.name ?? '');
  const title = (item: ProtocolItemView) =>
    item.kind === 'aenderung' && item.change
      ? 'dueOn' in item.change
        ? text.changeDue(item.change.title, format.date(item.change.dueOn))
        : text.changeKept(item.change.title)
      : item.text;
  const detail = (item: ProtocolItemView) =>
    [
      text.kinds[item.kind],
      item.side ? sides[item.side] : null,
      item.people.map((person) => person.name).join(', ') || null,
      item.dueOn
        ? item.dueFrom
          ? text.dueFrom(month(item.dueOn))
          : text.due(format.date(item.dueOn))
        : null,
      item.agendaPosition ? text.point(item.agendaPosition) : null,
    ]
      .filter(Boolean)
      .join(' · ');
  return (
    <div className="flex flex-col gap-2">
      <RowGroup tone="shared" label={text.supplierLabel(when)}>
        {protocol.items.map((item) => (
          <Row
            // Punkte eines Protokolls sind fest; Art, Punkt und Text machen sie eindeutig
            key={`${item.kind}:${item.agendaPosition ?? '-'}:${item.text}`}
            title={title(item)}
            detail={detail(item)}
            wrap
          />
        ))}
      </RowGroup>
      <p className="px-1 text-detail text-muted-foreground">{text.supplierHint}</p>
    </div>
  );
}
