import { type Deal, type DealOption, displayNameOf } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { SearchXIcon } from 'lucide-react';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing, type StepState } from '@/components/ui/step-ring';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, akteHeadQueryOptions, answerDeal, dealFolderQueryOptions } from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { DealMandateNote } from './deal-mandate';
import { dealMessages } from './deal-messages';
import { DealOptionsNote } from './deal-options';
import { dealVariantsMessages } from './deal-variants-messages';
import { DealVariantsSheet } from './deal-variants-sheet';

type Text = (typeof dealMessages)['de'];

/** Betrag in T€ ohne Vorzeichen bei Plus: „63 T€“, „−8 T€“ */
const kilo = (cents: number, locale: Locale) => {
  const value = Math.round(cents / 100_000);
  const text = `${new Intl.NumberFormat(localeTags[locale]).format(Math.abs(value))} T€`;
  return value < 0 ? `−${text}` : text;
};

const timeOf = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));

/** Name der Option wie in den Optionen, z. B. „Annehmen mit Bedingung“ */
function optionName(option: DealOption, text: Text) {
  if (option.kind === 'annahme_mit_bedingung') return text.options.acceptCondition;
  if (option.kind === 'annahme') {
    return option.code === 'B' ? text.options.acceptAsProposed : text.options.accept;
  }
  if (option.kind === 'ablehnung') return text.options.decline;
  return text.options.counter(String(option.discountPercent ?? ''));
}

/** Was die empfohlene Option ändert, z. B. „3 statt 6 Monate verbindlich, dazu …“ */
function optionDetail(option: DealOption, text: Text) {
  if (option.preview && option.binding.proposed !== null && option.binding.option !== null) {
    return text.options.lessBinding(option.binding.proposed, option.binding.option, option.preview);
  }
  return text.options.asProposed;
}

/**
 * Fokus-Mappe „<Lieferant> Deal entscheiden“ (DL-01 Ablauf 4, K5-d.3, Vorlage K5-Deal-Mappe): Als
 * Nächstes mit der Empfehlung von Reziproq und dem bindenden Schritt (Token, T5-19), zusammengefasst
 * mit Wert für euch und Spanne für das Gegenüber (nur mit Beleg, T5-DL2), der Vorschlag des
 * Gegenübers mit Kennzeichnung, Mandat und Optionen als private Flächen; rechts So geht es weiter,
 * Was das Gegenüber sieht, Nie und Nur für dich. Nur beim Käufer.
 */
export function DealFolderPage({ dealId }: { dealId: string }) {
  const text = useMessages(dealMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const folder = useQuery({
    ...dealFolderQueryOptions(accessToken, dealId),
    enabled: accessToken !== '',
  });
  const relationshipId = folder.data?.relationshipId ?? '';
  const head = useQuery({
    ...akteHeadQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '' && relationshipId !== '',
  });
  const supplier = displayNameOf(head.data?.name ?? '').name;
  useDocumentTitle(supplier ? text.folder.title(supplier) : text.states.loading);

  if (folder.error instanceof ApiError && folder.error.status === 404) {
    return (
      <EmptyState
        size="lg"
        icon={<SearchXIcon aria-hidden />}
        title={text.folder.notFound}
        description={text.folder.notFoundText}
        action={routerLink({
          href: '/heute',
          className: buttonVariants({ variant: 'secondary' }),
          children: text.folder.back,
        })}
      />
    );
  }
  if (folder.isError) return <ErrorState title={text.states.failed} />;
  if (!folder.data || !head.data) return <LoadingState label={text.states.loading} />;
  return <Folder deal={folder.data} supplier={supplier} text={text} locale={locale} />;
}

function Folder({
  deal,
  supplier,
  text,
  locale,
}: {
  deal: Deal;
  supplier: string;
  text: Text;
  locale: Locale;
}) {
  const accessToken = useToken();
  const client = useQueryClient();
  const navigate = useNavigate();
  const me = useMe();
  const variantsText = useMessages(dealVariantsMessages);
  const [variantsOpen, setVariantsOpen] = useState(false);
  const proposal =
    [...deal.offers].reverse().find((offer) => offer.side === 'supplier') ?? deal.offers[0];
  const recommended = deal.valuation?.options.find((option) => option.recommended) ?? null;
  const dealHref = `/beziehungen/${deal.relationshipId}/deals/${deal.id}`;
  const send = useMutation({
    mutationFn: (option: DealOption) =>
      answerDeal(accessToken, `/beziehungen/${deal.relationshipId}`, deal.id, {
        kind: option.kind,
        terms: option.kind === 'ablehnung' ? [] : option.terms,
        reason: null,
        value: null,
        authorKind: 'mit_reziproq',
        token: deal.token,
      }),
    onSuccess: (next) => {
      client.setQueryData(['deals', 'mappe', deal.id], next);
      void client.invalidateQueries({ queryKey: ['deals'] });
      void navigate({
        to: '/beziehungen/$id/deals/$dealId',
        params: { id: deal.relationshipId, dealId: deal.id },
      });
    },
  });
  const failure =
    send.error instanceof ApiError && send.error.status === 409
      ? text.states.changed
      : send.isError
        ? text.states.sendFailed
        : null;

  const outside = deal.mandate?.checks.filter((check) => check.status === 'outside') ?? [];
  const firstOutside = outside[0];
  const inside = recommended ? !recommended.outside : true;
  const reason = [
    firstOutside?.limit ? text.folder.reasonOutside(firstOutside.quote, firstOutside.limit) : null,
    recommended?.preview ? text.folder.reasonPreview(recommended.preview, supplier) : null,
  ]
    .filter(Boolean)
    .join(' ');
  // T5-DL2: Der Satz steht nur mit Beleg im Rechenweg der empfohlenen Option
  const summary =
    recommended &&
    recommended.calc.length > 0 &&
    recommended.ownCentsPerYear !== null &&
    recommended.counterpart
      ? text.folder.summary(
          kilo(recommended.ownCentsPerYear, locale),
          supplier,
          kilo(recommended.counterpart.lowCents, locale).replace(' T€', ''),
          kilo(recommended.counterpart.highCents, locale),
          deal.valuation?.basis === 'spanne'
            ? text.folder.basisText.spanne(supplier)
            : text.folder.basisText.branchenwerte,
        )
      : null;
  const theirTurn = deal.valuation === null;
  const proposer = proposal?.sentByName ?? supplier;
  const steps: { key: string; title: string; detail: string | null; state: StepState }[] = [
    {
      key: 'proposed',
      title: text.folder.stepProposed(supplier),
      detail: proposal ? `${timeOf(proposal.sentAt, locale)} · ${proposer}` : null,
      state: 'done',
    },
    {
      key: 'checked',
      title: text.folder.stepChecked,
      detail: deal.mandate
        ? outside.length > 0
          ? text.folder.stepOutside(outside.length)
          : text.folder.stepInside
        : null,
      state: deal.mandate ? 'done' : 'open',
    },
    {
      key: 'decide',
      title: text.folder.stepDecide,
      detail: deal.answerDue
        ? text.folder.due(dayMonth(`${deal.answerDue}T12:00:00Z`, locale))
        : null,
      state: theirTurn ? 'done' : 'current',
    },
    {
      key: 'confirm',
      title: text.folder.stepConfirm(proposer),
      detail: text.folder.stepConfirmWhere,
      state: deal.status === 'gilt' ? 'done' : theirTurn ? 'current' : 'open',
    },
    {
      key: 'valid',
      title: text.folder.stepValid,
      detail: text.folder.stepValidWhere,
      state: deal.status === 'gilt' ? 'done' : 'open',
    },
  ];
  // Eigene Organisation für die Kreise, die Person für die Kennzeichnung der Antwort
  const ownOrg = displayNameOf(me.data?.organization?.name ?? '').name;
  const ownName = me.data?.name ?? '';

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.folder.title(supplier)}
        where={[
          text.folder.where(
            supplier,
            deal.title,
            proposer,
            proposal ? dayMonth(proposal.sentAt, locale) : '',
          ),
          deal.answerDue && deal.status !== 'gilt'
            ? text.folder.due(dayMonth(`${deal.answerDue}T12:00:00Z`, locale))
            : null,
        ]
          .filter(Boolean)
          .join(' · ')}
        back={<BackLink label={text.folder.back} href="/heute" renderLink={routerLink} />}
      />
      {failure && <StatusLine tone="warning" message={failure} />}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {recommended ? (
            <NextStep
              eyebrow={text.folder.eyebrow(inside)}
              title={text.folder.recommendation(
                optionName(recommended, text),
                optionDetail(recommended, text),
              )}
              text={reason || undefined}
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={send.isPending}
                  disabled={recommended.outside && deal.next.onlyLead !== null}
                  onClick={() => send.mutate(recommended)}
                >
                  {text.folder.send[recommended.kind] ?? text.answerForm.send}
                </Button>
              }
              secondary={
                // K5-d.4 (Vorlage K5-Szenarien): Varianten rechnen als Blatt über der Mappe
                deal.valuation && deal.valuation.variants.length > 0 ? (
                  <Button variant="dark" size="lg" onClick={() => setVariantsOpen(true)}>
                    {variantsText.open}
                  </Button>
                ) : (
                  routerLink({
                    href: dealHref,
                    className: buttonVariants({ variant: 'dark', size: 'lg' }),
                    children: text.folder.openDeal,
                  })
                )
              }
            />
          ) : (
            <NextStep
              eyebrow={text.next.kicker}
              title={text.folder.notYours(supplier)}
              action={routerLink({
                href: dealHref,
                className: buttonVariants({ variant: 'mint', size: 'hero' }),
                children: text.folder.openDeal,
              })}
            />
          )}
          {summary && (
            <SoWhat
              heading={text.folder.summaryHeading}
              sources={text.folder.sources(supplier)}
              statement={summary}
            />
          )}
          {proposal && (
            <RowGroup
              tone="counterpart"
              label={text.folder.proposal(supplier, timeOf(proposal.sentAt, locale))}
            >
              {proposal.terms.map((term) => (
                <Row
                  key={`${term.side}-${term.text}`}
                  lead={
                    <Monogram
                      name={term.side === 'supplier' ? supplier : ownOrg}
                      tone={term.side === 'supplier' ? 'petrol' : 'ink'}
                    />
                  }
                  title={term.text}
                  detail={[term.from, term.side === 'supplier' ? supplier : null]
                    .filter(Boolean)
                    .join(' · ')}
                  wrap
                />
              ))}
              {proposal.reason && (
                <Row
                  lead={<Monogram name={proposer} tone="petrol" />}
                  title={text.folder.reasonOf(supplier)}
                  detail={`„${proposal.reason}“`}
                  wrap
                />
              )}
              <Row
                lead={<Monogram name={proposer} tone="petrol" />}
                title={text.folder.marked(proposer, text.author[proposal.authorKind] ?? '')}
                wrap
              />
            </RowGroup>
          )}
          {deal.mandate && (
            <DealMandateNote
              mandate={deal.mandate}
              supplier={supplier}
              text={text}
              locale={locale}
            />
          )}
          {deal.valuation && (
            <DealVariantsSheet
              open={variantsOpen}
              onClose={() => setVariantsOpen(false)}
              valuation={deal.valuation}
              supplier={supplier}
              person={
                deal.offers.find((offer) => offer.side === 'supplier')?.sentByName ?? supplier
              }
              lead={deal.mandate?.lead ?? null}
              locale={locale}
            />
          )}
          {deal.valuation && (
            <DealOptionsNote
              valuation={deal.valuation}
              counterpart={supplier}
              lead={deal.mandate?.lead ?? null}
              text={text}
              locale={locale}
            />
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.folder.steps}>
            {steps.map((step, index) => (
              <Row
                key={step.key}
                lead={
                  <StepRing
                    state={step.state}
                    number={index + 1}
                    doneLabel={text.folder.stepDone}
                    size="sm"
                  />
                }
                title={step.title}
                {...(step.detail ? { detail: step.detail } : {})}
                wrap
              />
            ))}
          </RowGroup>
          <section
            aria-label={text.folder.seesHeading(supplier)}
            className="rounded-lg bg-card p-5 shadow-inset-line"
          >
            <h2 className="mb-2 font-semibold text-base">{text.folder.seesHeading(supplier)}</h2>
            <p>{text.folder.sees}</p>
            <p className="text-muted-foreground text-sm">{text.folder.seesMarked(ownName)}</p>
            <h2 className="mt-4 mb-2 font-semibold text-base">{text.folder.neverHeading}</h2>
            <p className="text-muted-foreground text-sm">{text.folder.never(supplier)}</p>
          </section>
          <PrivateNote
            title={text.folder.privateHeading}
            chip={text.worth.chip}
            label={text.folder.privateHeading}
          >
            {text.folder.privateText(supplier)}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}
