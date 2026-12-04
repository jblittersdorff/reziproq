import { displayNameOf } from '@reziproq/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { PageHeader, useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, proposeDeal } from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { dealMessages } from './deal-messages';
import { hasPlaceholders, SaveTemplate, UseTemplate } from './deal-templates';
import { SupplierProposalValue } from './supplier-value-note';
import { editTerms, sendTerms, TermsEditor } from './terms-editor';

/**
 * Deal vorschlagen beim Lieferanten (DL-01, K5-c.2, nach Vorlage L5-Deal-Mappe): Bedingungen beider
 * Seiten, Grund, Frist und optional der Wert für die eigene Freigaberegel. Senden ist bindend und
 * geht nur durch einen Menschen. Die Empfehlung von Reziproq mit Optionen, Reibung und Kostenspanne
 * aus der Vorlage kommt mit K5-d und K5-e.
 */
export function ProposeDealPage({
  relationshipId,
  customer,
}: {
  relationshipId: string;
  customer: string;
}) {
  const text = useMessages(dealMessages);
  const propose = text.propose;
  const me = useMe();
  const ownName = displayNameOf(me.data?.organization?.name ?? '').name;
  useDocumentTitle(propose.title(customer));
  const accessToken = useToken();
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [terms, setTerms] = useState(() => editTerms([{ side: 'supplier', text: '', from: null }]));
  const [reason, setReason] = useState('');
  const [due, setDue] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () =>
      proposeDeal(accessToken, `/kunden/${relationshipId}`, {
        title: title.trim(),
        terms: sendTerms(terms),
        reason: reason.trim() || null,
        answerDue: due || null,
        value: /^\d+$/.test(value.trim())
          ? { amountCents: Number(value.trim()) * 100, currency: 'EUR' }
          : null,
        authorKind: 'mensch',
      }),
    onSuccess: (deal) =>
      void navigate({
        to: '/kunden/$id/deals/$dealId',
        params: { id: relationshipId, dealId: deal.id },
      }),
    onError: (failure) =>
      setError(
        failure instanceof ApiError && failure.status === 403
          ? text.states.denied
          : text.states.sendFailed,
      ),
  });
  // K5-e.4: Aus einer Vorlage stehen Werte als [Wert] da; gesendet wird erst, wenn sie ausgefüllt sind
  const placeholders = hasPlaceholders([title, reason, ...terms.map((term) => term.text)]);
  const ready = title.trim() !== '' && sendTerms(terms).length > 0 && !placeholders;
  return (
    <div className="flex flex-col gap-5.5">
      <BackLink label={customer} href={`/kunden/${relationshipId}`} renderLink={routerLink} />
      <PageHeader title={propose.title(customer)} purpose={propose.purpose} />
      <form
        className="flex max-w-3xl flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready) send.mutate();
        }}
      >
        <UseTemplate
          customer={customer}
          text={text}
          onApply={(draft) => {
            setTitle(draft.title);
            setTerms(editTerms(draft.terms));
            setReason(draft.reason ?? '');
          }}
        />
        <FormField label={propose.dealTitle} hint={propose.dealTitleHint}>
          {(field) => (
            <Input
              {...field}
              value={title}
              maxLength={120}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </FormField>
        <TermsEditor
          terms={terms}
          onChange={setTerms}
          text={text}
          sides={{ supplier: text.own, buyer: customer }}
        />
        <FormField label={propose.reason}>
          {(field) => (
            <Textarea
              {...field}
              rows={3}
              value={reason}
              maxLength={2000}
              onChange={(event) => setReason(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={propose.due}>
          {(field) => (
            <Input
              {...field}
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={propose.value}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={value}
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </FormField>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        {placeholders && (
          <p role="status" className="text-sm">
            {text.templates.placeholders}
          </p>
        )}
        {/* K5-e.3 (Vorlage L5-Deal-Mappe): eure Rechnung live zu den Bedingungen, nur für euch */}
        <SupplierProposalValue
          relationshipId={relationshipId}
          terms={sendTerms(terms)}
          own={ownName}
          customer={customer}
          text={text}
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={send.isPending} disabled={!ready}>
            {propose.send(customer)}
          </Button>
          {routerLink({
            href: `/kunden/${relationshipId}`,
            className:
              'inline-flex min-h-11 items-center rounded-md bg-control px-5 font-semibold text-ink no-underline',
            children: propose.cancel,
          })}
        </div>
      </form>
      <SaveTemplate
        proposal={{ title: title.trim(), terms: sendTerms(terms), reason: reason.trim() || null }}
        text={text}
      />
      <p className="max-w-3xl text-muted-foreground text-sm">{text.templates.perAkte}</p>
    </div>
  );
}
