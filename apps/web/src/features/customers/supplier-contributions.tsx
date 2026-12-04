import { displayNameOf, type SupplierContribution } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { NextCard } from '@/components/ui/next-card';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { useCustomerWorkspace } from '@/features/customers/customer-workspace';
import { useToken } from '@/features/ratings/use-rating';
import { ApiError, sendSupplierContribution, supplierContributionsQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { supplierContributionMessages } from './supplier-contribution-messages';

type Text = (typeof supplierContributionMessages)['de'];

const isOpen = (entry: SupplierContribution) =>
  entry.status === 'angefragt' || entry.status === 'fehlt';

/**
 * Beiträge des Lieferanten im Termin (LP-01, K5-b.4, BE-01, T5-12, Vorlagen L5-Termin und
 * L5-Beitrag): Als Nächstes der erste offene Beitrag, darunter alle mit Stand; geschrieben wird im
 * Blatt über dem Termin und gesendet in die Agenda des Kunden. Den Entwurf aus eigenen Unterlagen
 * und die Hilfen (Kürzer, Auf Englisch) bringt der Agent des Lieferanten (K5-e).
 */
export function SupplierContributions({
  relationshipId,
  meetingId,
}: {
  relationshipId: string;
  meetingId: string;
}) {
  const text = useMessages(supplierContributionMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...supplierContributionsQueryOptions(accessToken, relationshipId, meetingId),
    enabled: accessToken !== '',
  });
  const [editing, setEditing] = useState<SupplierContribution | null>(null);
  const [sent, setSent] = useState(false);
  const contributions = query.data?.contributions ?? [];
  if (contributions.length === 0) return null;
  const due = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(locale, {
          weekday: 'short',
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Europe/Berlin',
        }).format(new Date(iso))
      : null;
  const next = contributions.find(isOpen);
  return (
    <div className="flex flex-col gap-4">
      {next && (
        <NextCard
          kicker={text.kicker(due(next.dueAt), next.personName)}
          title={text.title(next.title)}
          text={next.question ?? undefined}
          action={{ label: text.write, onClick: () => setEditing(next) }}
        />
      )}
      {sent && (
        <p role="status" className="px-1 text-sm">
          {text.sent}
        </p>
      )}
      <RowGroup tone="shared" label={text.label(contributions.length)}>
        {contributions.map((entry) => (
          <Row
            key={entry.id}
            title={entry.title}
            detail={text.detail(entry.agendaTitle, entry.personName, due(entry.dueAt))}
            value={
              isOpen(entry) ? (
                <Button variant="secondary" onClick={() => setEditing(entry)}>
                  {text.write}
                </Button>
              ) : (
                <Badge variant={entry.status === 'liegt_vor' ? 'success' : 'neutral'}>
                  {text.status[entry.status] ?? entry.status}
                </Badge>
              )
            }
            wrap
          />
        ))}
      </RowGroup>
      {editing && (
        <ContributionSheet
          relationshipId={relationshipId}
          meetingId={meetingId}
          contribution={editing}
          due={due(editing.dueAt)}
          text={text}
          onClose={() => setEditing(null)}
          onSent={() => {
            setEditing(null);
            setSent(true);
          }}
        />
      )}
    </div>
  );
}

/** Blatt Beitrag (Vorlage L5-Beitrag): Frage des Kunden, je Feld eine Eingabe, Senden oder Später */
function ContributionSheet({
  relationshipId,
  meetingId,
  contribution,
  due,
  text,
  onClose,
  onSent,
}: {
  relationshipId: string;
  meetingId: string;
  contribution: SupplierContribution;
  due: string | null;
  text: Text;
  onClose: () => void;
  onSent: () => void;
}) {
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const workspace = useCustomerWorkspace(relationshipId);
  const customer = workspace.data ? displayNameOf(workspace.data.name).name : '';
  const [answers, setAnswers] = useState<Record<string, string>>(contribution.answer ?? {});
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      sendSupplierContribution(accessToken, relationshipId, contribution.id, { answers }),
    onSuccess: (data) => {
      queryClient.setQueryData(
        supplierContributionsQueryOptions(accessToken, relationshipId, meetingId).queryKey,
        data,
      );
      onSent();
    },
    onError: (failure) =>
      setError(
        failure instanceof ApiError && failure.status === 409
          ? text.sheet.closed
          : text.sheet.failed,
      ),
  });
  return (
    <Sheet
      open
      onClose={onClose}
      title={contribution.title}
      subtitle={text.sheet.subtitle(contribution.agendaTitle, due)}
      closeLabel={text.sheet.close}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (Object.values(answers).every((value) => value.trim() === '')) {
            setError(text.sheet.empty);
            return;
          }
          setError(null);
          send.mutate();
        }}
      >
        {contribution.question && <p className="text-base">{contribution.question}</p>}
        {contribution.fields.map((field) => (
          <FormField
            key={field.key}
            label={field.unit ? `${field.label} (${field.unit})` : field.label}
            hint={field.hint ?? undefined}
          >
            {(props) => (
              <Input
                {...props}
                value={answers[field.key] ?? ''}
                maxLength={1000}
                onChange={(event) =>
                  setAnswers((current) => ({ ...current, [field.key]: event.target.value }))
                }
              />
            )}
          </FormField>
        ))}
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={send.isPending}>
            {text.sheet.send}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            {text.sheet.later}
          </Button>
        </div>
        <PrivateNote title={text.sheet.privateTitle} chip={text.sheet.privateChip}>
          <p>{text.sheet.privateText(customer)}</p>
        </PrivateNote>
      </form>
    </Sheet>
  );
}
