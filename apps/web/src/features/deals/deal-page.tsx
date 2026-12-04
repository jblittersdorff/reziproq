import type { Deal, DealOffer } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NativeSelect } from '@/components/ui/native-select';
import { NextCard } from '@/components/ui/next-card';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { PageHeader, useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, answerDeal, type DealBase, dealQueryOptions, secondDeal } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { DealChanges } from './deal-changes';
import { DealCostRange } from './deal-cost-range';
import { DealMandateNote } from './deal-mandate';
import { dealMessages } from './deal-messages';
import { DealOptionsNote, DealWorthNote } from './deal-options';
import { SupplierConfirmValue } from './supplier-value-note';
import { editTerms, sendTerms, TermsEditor } from './terms-editor';

type Text = (typeof dealMessages)['de'];
type Side = 'buyer' | 'supplier';

/**
 * Deal als Objekt (DL-01, K5-c.2, Vorlage K5-Deal): Kopf mit Stand, Vereinbartes oder die aktuelle
 * Fassung (beide Seiten sehen dasselbe), Als Nächstes je nach Zug, Verlauf aller Fassungen mit
 * Kennzeichnung (AU-01, T5-DL1), Zusagen aus dem Deal (K5-c.3). Beim Käufer die Mandat-Prüfung als
 * private Fläche (K5-d.1); Wert und Schätzung für das Gegenüber kommen mit K5-d.2.
 */
export function DealPage({
  side,
  relationshipId,
  dealId,
  counterpart,
  ownName,
  back,
}: {
  side: Side;
  relationshipId: string;
  dealId: string;
  /** Name der Gegenseite */
  counterpart: string;
  ownName: string;
  back: string;
}) {
  const text = useMessages(dealMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const base: DealBase =
    side === 'buyer' ? `/beziehungen/${relationshipId}` : `/kunden/${relationshipId}`;
  const query = useQuery({
    ...dealQueryOptions(accessToken, base, dealId),
    enabled: accessToken !== '',
  });
  useDocumentTitle(query.data ? text.title(query.data.title) : text.states.loading);
  if (query.isError) return <ErrorState title={text.states.failed} />;
  const deal = query.data;
  if (!deal) return <LoadingState label={text.states.loading} />;
  const nameOf = (which: Side) => (which === side ? ownName : counterpart);
  const latest = deal.offers.at(-1);
  const terms = deal.status === 'gilt' ? deal.agreed : (latest?.terms ?? []);
  const meta = [
    text.meta(counterpart, text.status[deal.status] ?? deal.status),
    deal.validFrom ? text.since(dayMonth(deal.validFrom, locale)) : null,
    deal.answerDue && deal.status !== 'gilt'
      ? text.due(dayMonth(`${deal.answerDue}T12:00:00Z`, locale))
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div className="flex flex-col gap-5.5">
      <BackLink label={counterpart} href={back} renderLink={routerLink} />
      <PageHeader
        title={text.title(deal.title)}
        purpose={meta}
        badge={
          <Badge variant={deal.status === 'gilt' ? 'success' : 'neutral'}>
            {text.status[deal.status] ?? deal.status}
          </Badge>
        }
      />
      {/* K5-d.5 (Vorlage L5-Bestaetigen-Mobil): was die Antwort gegenüber eurer Fassung ändert */}
      <DealChanges deal={deal} side={side} counterpart={counterpart} text={text} />
      {/* K5-e.3 (Vorlage L5-Bestaetigen-Mobil): beim Lieferanten die Lage zur eigenen Untergrenze */}
      {side === 'supplier' &&
        latest &&
        latest.side !== side &&
        (deal.status === 'beantwortet' || deal.status === 'vorgeschlagen') && (
          <SupplierConfirmValue
            relationshipId={relationshipId}
            terms={latest.terms}
            own={ownName}
            text={text}
          />
        )}
      <Next
        deal={deal}
        base={base}
        relationshipId={relationshipId}
        counterpart={counterpart}
        text={text}
        sides={{
          buyer: side === 'buyer' ? text.own : counterpart,
          supplier: side === 'supplier' ? text.own : counterpart,
        }}
      />
      <RowGroup
        tone="shared"
        label={deal.status === 'gilt' ? text.agreed(counterpart) : text.current(counterpart)}
      >
        {terms.map((term) => (
          <Row
            key={`${term.side}-${term.text}`}
            lead={
              <Monogram name={nameOf(term.side)} tone={term.side === side ? 'ink' : 'petrol'} />
            }
            title={term.text}
            detail={[term.side === side ? text.own : counterpart, term.from]
              .filter(Boolean)
              .join(' · ')}
            wrap
          />
        ))}
      </RowGroup>
      {/* K5-e.1: Kostenspanne des Lieferanten in der Mitte; beim Lieferanten Teilen und Zurückziehen */}
      <DealCostRange
        deal={deal}
        side={side}
        supplier={side === 'supplier' ? ownName : counterpart}
        customer={side === 'supplier' ? counterpart : ownName}
        text={text}
        locale={locale}
      />
      {/* K5-d.4: Nur für euch am geltenden Deal: Wert und Schätzung für das Gegenüber */}
      {side === 'buyer' && deal.worth && (
        <DealWorthNote worth={deal.worth} counterpart={counterpart} text={text} locale={locale} />
      )}
      {/* K5-d.1: Mandat-Prüfung der jüngsten Fassung, nur beim Käufer */}
      {side === 'buyer' && deal.mandate && (
        <DealMandateNote
          mandate={deal.mandate}
          supplier={counterpart}
          text={text}
          locale={locale}
        />
      )}
      {/* K5-d.2: Optionen mit Wert für euch und Spanne für das Gegenüber, nur beim Käufer */}
      {side === 'buyer' && deal.valuation && (
        <DealOptionsNote
          valuation={deal.valuation}
          counterpart={counterpart}
          lead={deal.mandate?.lead ?? null}
          text={text}
          locale={locale}
        />
      )}
      {deal.commitments.length > 0 && (
        <RowGroup tone="shared" label={text.commitments.label(deal.commitments.length)}>
          {deal.commitments.map((commitment) => (
            <Row
              key={commitment.id}
              lead={
                <Monogram
                  name={nameOf(commitment.side)}
                  tone={commitment.side === side ? 'ink' : 'petrol'}
                />
              }
              title={commitment.title}
              detail={[
                commitment.ownerName,
                text.commitments.due(dayMonth(`${commitment.dueOn}T12:00:00Z`, locale)),
                text.commitments.status[commitment.status] ?? commitment.status,
              ].join(' · ')}
              wrap
            />
          ))}
        </RowGroup>
      )}
      <History
        offers={deal.offers}
        side={side}
        ownName={ownName}
        counterpart={counterpart}
        text={text}
      />
      <p className="px-1 text-muted-foreground text-sm">{text.marking}</p>
      {deal.status === 'gilt' && (
        <p className="px-1 text-muted-foreground text-sm">{text.contract}</p>
      )}
    </div>
  );
}

/** Verlauf aller Fassungen, älteste zuerst, mit Kennzeichnung und zweiter Person */
function History({
  offers,
  side,
  ownName,
  counterpart,
  text,
}: {
  offers: DealOffer[];
  side: Side;
  ownName: string;
  counterpart: string;
  text: Text;
}) {
  const { locale } = useLocale();
  return (
    <RowGroup tone="shared" label={text.history}>
      {offers.map((offer) => (
        <Row
          key={offer.id}
          lead={
            <Monogram
              name={offer.side === side ? ownName : counterpart}
              tone={offer.side === side ? 'ink' : 'petrol'}
            />
          }
          title={text.kind[offer.kind] ?? offer.kind}
          detail={[
            `${offer.sentByName} · ${dayMonth(offer.sentAt, locale)}`,
            offer.reason,
            offer.secondRequired
              ? offer.secondByName && offer.secondAt
                ? text.second(offer.secondByName, dayMonth(offer.secondAt, locale))
                : text.secondWaiting
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
          value={
            <Badge variant="neutral">{text.author[offer.authorKind] ?? offer.authorKind}</Badge>
          }
          wrap
        />
      ))}
    </RowGroup>
  );
}

/** Als Nächstes: wer am Zug ist; Senden ist bindend und geht nur mit dem Token des Stands */
function Next({
  deal,
  base,
  relationshipId,
  counterpart,
  text,
  sides,
}: {
  deal: Deal;
  base: DealBase;
  relationshipId: string;
  counterpart: string;
  text: Text;
  sides: Record<Side, string>;
}) {
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);
  const onDone = (data: Deal) => {
    queryClient.setQueryData(dealQueryOptions(accessToken, base, deal.id).queryKey, data);
    void queryClient.invalidateQueries({ queryKey: ['deals', base] });
    setAnswering(false);
    setMessage(null);
  };
  const onError = (error: unknown) =>
    setMessage(
      error instanceof ApiError && error.status === 409 && outsideLead(error) !== null
        ? text.mandate.onlyLead(outsideLead(error) ?? '')
        : error instanceof ApiError && error.status === 409
          ? text.states.changed
          : error instanceof ApiError && error.status === 403
            ? text.states.denied
            : text.states.sendFailed,
    );
  const confirm = useMutation({
    mutationFn: () =>
      answerDeal(accessToken, base, deal.id, {
        kind: 'bestaetigung',
        terms: [],
        reason: null,
        value: deal.offers.at(-1)?.value ?? null,
        authorKind: 'mensch',
        token: deal.token,
      }),
    onSuccess: onDone,
    onError,
  });
  const second = useMutation({
    mutationFn: () => secondDeal(accessToken, relationshipId, deal.id, deal.token),
    onSuccess: onDone,
    onError,
  });
  const status = message && (
    <p role="status" className="px-1 text-sm">
      {message}
    </p>
  );
  if (deal.next.canSecond) {
    return (
      <>
        <NextCard
          kicker={text.next.kicker}
          title={text.next.second}
          text={text.next.secondText}
          action={{
            label: text.next.secondAction,
            onClick: () => second.mutate(),
            loading: second.isPending,
          }}
        />
        {status}
      </>
    );
  }
  if (deal.next.canConfirm && !answering && deal.next.onlyLead === null) {
    return (
      <>
        <NextCard
          kicker={text.next.kicker}
          title={text.next.confirm(counterpart)}
          text={text.next.confirmText}
          action={{
            label: text.next.confirmAction,
            onClick: () => confirm.mutate(),
            loading: confirm.isPending,
          }}
          secondary={
            <Button variant="dark" onClick={() => setAnswering(true)}>
              {text.answerForm.label}
            </Button>
          }
        />
        {status}
      </>
    );
  }
  if (deal.next.canAnswer) {
    return (
      <>
        {!answering ? (
          <NextCard
            kicker={text.next.kicker}
            title={text.next.answer(counterpart)}
            text={
              deal.next.onlyLead ? text.mandate.onlyLead(deal.next.onlyLead) : text.next.answerText
            }
            action={{ label: text.answerForm.label, onClick: () => setAnswering(true) }}
          />
        ) : (
          <AnswerForm
            deal={deal}
            base={base}
            text={text}
            sides={sides}
            onDone={onDone}
            onError={onError}
          />
        )}
        {status}
      </>
    );
  }
  if (deal.next.canWithdraw) {
    return (
      <Withdraw
        deal={deal}
        base={base}
        text={text}
        onDone={onDone}
        onError={onError}
        counterpart={counterpart}
      />
    );
  }
  return null;
}

/** Antwort mit Art, Bedingungen (bei Bedingung oder Gegenvorschlag) und Begründung */
function AnswerForm({
  deal,
  base,
  text,
  sides,
  onDone,
  onError,
}: {
  deal: Deal;
  base: DealBase;
  text: Text;
  sides: Record<Side, string>;
  onDone: (deal: Deal) => void;
  onError: (error: unknown) => void;
}) {
  const accessToken = useToken();
  const [kind, setKind] = useState<
    'annahme' | 'annahme_mit_bedingung' | 'gegenvorschlag' | 'ablehnung'
  >('annahme_mit_bedingung');
  const [terms, setTerms] = useState(() => editTerms(deal.offers.at(-1)?.terms ?? []));
  const [reason, setReason] = useState('');
  const send = useMutation({
    mutationFn: () =>
      answerDeal(accessToken, base, deal.id, {
        kind,
        terms:
          kind === 'annahme_mit_bedingung' || kind === 'gegenvorschlag' ? sendTerms(terms) : [],
        reason: reason.trim() || null,
        value: null,
        authorKind: 'mensch',
        token: deal.token,
      }),
    onSuccess: onDone,
    onError,
  });
  const withTerms = kind === 'annahme_mit_bedingung' || kind === 'gegenvorschlag';
  return (
    <form
      aria-label={text.answerForm.label}
      className="flex flex-col gap-4 rounded-lg bg-card p-5 shadow-inset-line"
      onSubmit={(event) => {
        event.preventDefault();
        send.mutate();
      }}
    >
      <FormField label={text.answerForm.kind}>
        {(field) => (
          <NativeSelect
            {...field}
            value={kind}
            onChange={(event) => setKind(event.target.value as typeof kind)}
          >
            {(['annahme_mit_bedingung', 'annahme', 'gegenvorschlag', 'ablehnung'] as const).map(
              (option) => {
                // K5-d.1 (E-K5-2): außerhalb des Mandats nimmt nur der Lead an
                const lead = option === 'annahme' ? deal.next.onlyLead : null;
                return (
                  <option key={option} value={option} disabled={lead !== null}>
                    {lead
                      ? `${text.kind[option]} · ${text.mandate.acceptOnlyLead(lead)}`
                      : text.kind[option]}
                  </option>
                );
              },
            )}
          </NativeSelect>
        )}
      </FormField>
      {withTerms && <TermsEditor terms={terms} onChange={setTerms} text={text} sides={sides} />}
      <FormField label={text.answerForm.reason}>
        {(field) => (
          <Textarea
            {...field}
            rows={2}
            value={reason}
            maxLength={2000}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
      </FormField>
      <div>
        <Button
          type="submit"
          loading={send.isPending}
          disabled={withTerms && sendTerms(terms).length === 0}
        >
          {text.answerForm.send}
        </Button>
      </div>
    </form>
  );
}

/** Wer vorgeschlagen hat, kann den offenen Deal zurückziehen */
function Withdraw({
  deal,
  base,
  text,
  counterpart,
  onDone,
  onError,
}: {
  deal: Deal;
  base: DealBase;
  text: Text;
  counterpart: string;
  onDone: (deal: Deal) => void;
  onError: (error: unknown) => void;
}) {
  const accessToken = useToken();
  const withdraw = useMutation({
    mutationFn: () =>
      answerDeal(accessToken, base, deal.id, {
        kind: 'zurueckgezogen',
        terms: [],
        reason: null,
        value: null,
        authorKind: 'mensch',
        token: deal.token,
      }),
    onSuccess: onDone,
    onError,
  });
  return (
    <div className="flex flex-wrap items-center gap-3 px-1">
      <p className="text-muted-foreground text-sm">{text.next.wait(counterpart)}</p>
      <Button variant="secondary" loading={withdraw.isPending} onClick={() => withdraw.mutate()}>
        {text.answerForm.withdraw}
      </Button>
    </div>
  );
}

/** Lead aus der Antwort 409 „ausserhalb_mandat“ (K5-d.1); sonst null */
function outsideLead(error: ApiError): string | null {
  const body = error.body as { code?: string; lead?: string | null } | null | undefined;
  return body?.code === 'ausserhalb_mandat' ? (body.lead ?? '') : null;
}
