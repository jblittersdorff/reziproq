import type { SegmentMappe } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { SoWhat } from '@/components/ui/so-what';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import {
  ApiError,
  decideSegment,
  decideSegmentProposal,
  segmentMappeQueryOptions,
  settleSegment,
} from '@/lib/api';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { formatMoney } from '@/lib/money';
import { segmentMappeMessages } from './segment-mappe-messages';

const letters = ['A', 'B', 'C', 'D', 'E'];

/**
 * BZ-01 (K2-e.3b), nach Vorlage K2-Segment-Mappe: Liegen die Bewertungen eines Kriteriums 2 Stufen
 * oder mehr auseinander (E-K2-22), legt die verantwortliche Person den Wert fest. Als Nächstes die
 * Empfehlung von Reziproq (abgerundeter Mittelwert, E-K2-20), darunter Zusammengefasst, Mittel je
 * Kriterium, Optionen mit der vom Code gerechneten Folge, das Festlegen mit Begründung (Token im
 * Hintergrund, T2-11) und die Begründungen der Bewertenden; rechts „So geht es weiter“ und privat.
 *
 * Bewusste Abweichungen von der Vorlage: Die Mittel stehen als Zahl in der Zeile, ohne gestrichelte
 * Spanne als Grafik. Formate wie JBP und QBR je Segment kennt das Datenmodell nicht; die Folge nennt
 * Segment und Beschreibung aus dem Segmentmodell. Option C (Termin mit den Bewertenden) entfällt.
 */
export function SegmentMappePage({ relationshipId }: { relationshipId: string }) {
  const text = useMessages(segmentMappeMessages);
  useDocumentTitle(text.documentTitle);
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const query = useQuery({
    ...segmentMappeQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const back = (
    <BackLink label={text.back} href="/beziehungen?linse=segmente" renderLink={routerLink} />
  );
  if (query.isError) {
    const denied = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.documentTitle} back={back} />
        <ErrorState
          title={denied ? text.forbidden : text.failed}
          {...(denied
            ? {}
            : {
                action: (
                  <Button variant="secondary" onClick={() => query.refetch()}>
                    {text.retry}
                  </Button>
                ),
              })}
        />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.documentTitle} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  // K2-e.4b (E-K2-24): Ein Vorschlag „Segment vorschlagen“ wird hier festgelegt oder verworfen
  if (query.data.state === 'proposal' && query.data.proposal) {
    return (
      <ProposalMappe
        data={query.data}
        proposal={query.data.proposal}
        relationshipId={relationshipId}
        back={back}
      />
    );
  }
  return <Mappe data={query.data} relationshipId={relationshipId} back={back} />;
}

function Mappe({
  data,
  relationshipId,
  back,
}: {
  data: SegmentMappe;
  relationshipId: string;
  back: React.ReactNode;
}) {
  const text = useMessages(segmentMappeMessages);
  const t = useT();
  const { locale } = useLocale();
  const client = useQueryClient();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const fieldId = useId();
  const recommended = data.recommendation?.value ?? null;
  const [value, setValue] = useState<number>(recommended ?? 3);
  const [reason, setReason] = useState('');
  const settle = data.settle;
  const decide = useMutation({
    // K2-e.5b (E-K2-32): ohne Streit legt „festlegen“ das Segment aus den Mitteln fest
    mutationFn: () =>
      settle
        ? settleSegment(accessToken, relationshipId, { reason: reason.trim() })
        : decideSegment(accessToken, relationshipId, { value, reason: reason.trim() }),
    onSuccess: (next) => {
      client.setQueryData(segmentMappeQueryOptions(accessToken, relationshipId).queryKey, next);
      // Linse, Heute und Akte rechnen den Streit neu
      void client.invalidateQueries();
    },
  });
  const disputed = data.disputed;
  const name = data.relationship.name;
  const functionName = (fn: string) => (t.roles.functions as Record<string, string>)[fn] ?? fn;
  const number = (value: number) =>
    new Intl.NumberFormat(locale === 'de' ? 'de-DE' : 'en-GB', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(value);
  const where = text.where(
    data.round?.name,
    data.relationship.groups[0],
    data.relationship.spend
      ? formatMoney(data.relationship.spend, locale, { compact: true })
      : null,
    data.round ? text.due(shortDate(locale, data.round.dueDate)) : null,
  );
  const current = data.current?.segment ?? null;
  const outcome = data.outcomes.find((entry) => entry.value === value);
  const reasonValid = reason.trim().length >= 3;
  const open = data.state === 'open' && disputed !== null;

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={disputed ? text.title(name, disputed.label) : text.titlePlain(name)}
        where={where}
        back={back}
      />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {open && data.recommendation && disputed ? (
            <NextCard
              kicker={text.kicker}
              title={text.recommendTitle(disputed.label, data.recommendation.value)}
              text={data.recommendation.sentence}
              action={{
                label: text.decideRecommended(data.recommendation.value),
                href: '#festlegen',
              }}
              secondary={
                <Button
                  variant="dark"
                  size="lg"
                  className="w-full shell:w-auto"
                  onClick={() => {
                    document.getElementById(`${fieldId}-wert`)?.scrollIntoView({ block: 'center' });
                  }}
                >
                  {text.decideOther}
                </Button>
              }
              renderLink={routerLink}
            />
          ) : settle ? (
            <NextCard
              kicker={text.settle.kicker}
              title={text.settle.title(settle.segment)}
              text={text.settle.text(settle.segment, !settle.changesSegment, settle.rulesKept)}
              action={{ label: text.settle.submit(settle.segment), href: '#festlegen' }}
              renderLink={routerLink}
            />
          ) : (
            <RowGroup>
              {data.state === 'decided' && data.decision ? (
                <Row
                  title={text.decided(
                    disputed?.label ?? '',
                    data.decision.value,
                    data.decision.segment,
                  )}
                  detail={text.decidedDetail(
                    data.decision.by,
                    shortDate(locale, data.decision.at.slice(0, 10)),
                    data.decision.reason,
                  )}
                  wrap
                />
              ) : (
                <Row
                  title={
                    data.state === 'waiting'
                      ? text.waiting(data.submitted, data.total)
                      : data.state === 'agreed'
                        ? text.agreed
                        : text.none
                  }
                  wrap
                />
              )}
            </RowGroup>
          )}

          {disputed && (
            <section aria-label={text.aboutHeading}>
              <SoWhat
                heading={text.aboutHeading}
                statement={text.aboutStatement(
                  disputed.label,
                  disputed.ratings.map((entry) => String(entry.value)),
                )}
                sources={[text.sources.ratings, text.sources.model]}
                points={[
                  {
                    key: 'strittig',
                    status: text.chips.disputed,
                    tone: 'warning',
                    text: text.disputedText(
                      disputed.label,
                      disputed.ratings.map((entry) => `${entry.rater} ${entry.value}`),
                    ),
                  },
                  ...(data.options.length > 0
                    ? [
                        {
                          key: 'folge',
                          status: text.chips.consequence,
                          tone: 'neutral' as const,
                          text: data.options
                            .map((option) => text.consequence(option.value, option.segment))
                            .join(' · '),
                        },
                        {
                          key: 'spielregeln',
                          status: text.chips.rules,
                          tone: 'neutral' as const,
                          text: data.options.every((option) => option.rulesKept)
                            ? text.rulesKept
                            : text.rulesChange,
                        },
                      ]
                    : []),
                ]}
              />
            </section>
          )}

          {data.criteria.length > 0 && (
            <RowGroup label={text.meansLabel}>
              {data.criteria.map((entry) => (
                <Row
                  key={entry.key}
                  title={entry.label}
                  value={text.mean(number(entry.mean), entry.span, entry.span >= data.threshold)}
                  valueTone={entry.span >= data.threshold ? 'accent' : 'muted'}
                />
              ))}
            </RowGroup>
          )}

          {open && data.options.length > 0 && disputed && (
            <RowGroup label={text.optionsLabel}>
              {data.options.map((option, index) => (
                <Row
                  key={option.value}
                  title={text.option(
                    letters[index] ?? String(index + 1),
                    disputed.label,
                    option.value,
                    option.segment,
                    option.segment === current,
                  )}
                  detail={text.optionDetail(option.description, option.rulesKept)}
                  value={
                    option.recommended ? (
                      <Badge variant="success">{text.recommended}</Badge>
                    ) : undefined
                  }
                  wrap
                />
              ))}
            </RowGroup>
          )}

          {open && disputed && (
            <section
              id="festlegen"
              aria-labelledby={`${fieldId}-titel`}
              className="flex scroll-mt-6 flex-col gap-4 rounded-lg bg-card p-5"
            >
              <h2
                id={`${fieldId}-titel`}
                className="font-display font-semibold text-section tracking-section"
              >
                {text.decideLabel}
              </h2>
              <div id={`${fieldId}-wert`} className="flex flex-col gap-2">
                <span aria-hidden className="font-semibold text-sm">
                  {text.valueLabel(disputed.label)}
                </span>
                <SegmentedControl
                  label={text.valueLabel(disputed.label)}
                  value={String(value)}
                  onChange={(next) => setValue(Number(next))}
                  options={['1', '2', '3', '4', '5'].map((entry) => ({
                    value: entry,
                    label: entry,
                  }))}
                />
                {outcome && (
                  <p className="text-muted-foreground text-sm">
                    {text.outcome(
                      value,
                      name,
                      outcome.segment,
                      outcome.segment === current,
                      outcome.rulesKept,
                    )}
                  </p>
                )}
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${fieldId}-grund`} className="font-semibold text-sm">
                  {text.reasonLabel}
                </label>
                <Textarea
                  id={`${fieldId}-grund`}
                  value={reason}
                  rows={3}
                  onChange={(event) => setReason(event.target.value)}
                  aria-describedby={`${fieldId}-hinweis`}
                />
                <p id={`${fieldId}-hinweis`} className="text-muted-foreground text-sm">
                  {reasonValid ? text.reasonHint : text.reasonMissing}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div>
                  <Button
                    disabled={!reasonValid}
                    loading={decide.isPending}
                    onClick={() => decide.mutate()}
                  >
                    {text.submit(disputed.label, value)}
                  </Button>
                </div>
                <p className="text-muted-foreground text-sm">{text.bindingHint}</p>
                {decide.isError && (
                  <p role="alert" className="text-destructive text-sm">
                    {text.decideFailed}
                  </p>
                )}
              </div>
            </section>
          )}

          {settle && (
            <section
              id="festlegen"
              aria-labelledby={`${fieldId}-festlegen`}
              className="flex scroll-mt-6 flex-col gap-4 rounded-lg bg-card p-5"
            >
              <h2
                id={`${fieldId}-festlegen`}
                className="font-display font-semibold text-section tracking-section"
              >
                {text.decideLabel}
              </h2>
              <div className="flex flex-col gap-2">
                <label htmlFor={`${fieldId}-grund-festlegen`} className="font-semibold text-sm">
                  {text.reasonLabel}
                </label>
                <Textarea
                  id={`${fieldId}-grund-festlegen`}
                  value={reason}
                  rows={3}
                  onChange={(event) => setReason(event.target.value)}
                />
                <p className="text-muted-foreground text-sm">
                  {reasonValid ? text.reasonHint : text.reasonMissing}
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div>
                  <Button
                    disabled={!reasonValid}
                    loading={decide.isPending}
                    onClick={() => decide.mutate()}
                  >
                    {text.settle.submit(settle.segment)}
                  </Button>
                </div>
                <p className="text-muted-foreground text-sm">{text.bindingHint}</p>
                {decide.isError && (
                  <p role="alert" className="text-destructive text-sm">
                    {text.decideFailed}
                  </p>
                )}
              </div>
            </section>
          )}

          {disputed && (
            <RowGroup label={text.evidenceLabel(disputed.ratings.length + 1)}>
              <Row
                title={text.reasonsLabel(disputed.label)}
                detail={text.reasonsDetail(disputed.ratings.length)}
                wrap
              />
              {disputed.ratings.map((entry) => (
                <Row
                  key={entry.rater}
                  lead={<Monogram name={entry.rater} tone="petrol" />}
                  title={text.rater(entry.rater, functionName(entry.function), entry.value)}
                  detail={entry.rationale ?? text.noReason}
                  wrap
                />
              ))}
            </RowGroup>
          )}

          {/* K2-e.5b (E-K2-32): alle Bewertungen je Kriterium; das strittige steht oben mit Begründung */}
          {data.criteriaRatings.some((entry) => entry.key !== disputed?.key) && (
            <RowGroup label={text.ratingsLabel}>
              {data.criteriaRatings
                .filter((entry) => entry.key !== disputed?.key)
                .map((entry) => {
                  const mean = data.criteria.find((criterion) => criterion.key === entry.key);
                  const reasons = entry.ratings.filter((rating) => rating.rationale);
                  return (
                    <Row
                      key={entry.key}
                      title={entry.label}
                      detail={[
                        text.ratingsDetail(
                          entry.ratings.map((rating) =>
                            text.ratingEntry(rating.rater, rating.value),
                          ),
                        ),
                        ...reasons.map((rating) => `${rating.rater}: ${rating.rationale}`),
                      ].join(' · ')}
                      {...(mean ? { value: number(mean.mean), valueTone: 'muted' as const } : {})}
                      wrap
                    />
                  );
                })}
            </RowGroup>
          )}

          {data.history.length > 0 && (
            <RowGroup label={text.historyLabel}>
              {data.history.map((entry) => (
                <Row
                  key={entry.version}
                  title={text.historyTitle(entry.version, entry.segment)}
                  detail={text.historyDetail(
                    entry.by,
                    shortDate(locale, entry.decidedAt.slice(0, 10)),
                    entry.reason,
                  )}
                  value={<Badge variant="neutral">{text.origins[entry.origin]}</Badge>}
                  wrap
                />
              ))}
            </RowGroup>
          )}
        </div>

        <aside className="flex min-w-0 flex-col gap-5.5">
          {data.round && disputed && (
            <RowGroup label={text.nextLabel}>
              <Row
                lead={
                  <StepRing
                    state="done"
                    number={1}
                    doneLabel={text.stepRatings(data.submitted)}
                    size="sm"
                  />
                }
                title={text.stepRatings(data.submitted)}
                detail={text.stepRatingsDetail(
                  data.lastSubmittedOn ? shortDate(locale, data.lastSubmittedOn) : '–',
                  data.round.name,
                )}
              />
              <Row
                lead={
                  <StepRing
                    state={data.state === 'decided' ? 'done' : 'current'}
                    number={2}
                    doneLabel={text.stepDecide(disputed.label)}
                    size="sm"
                  />
                }
                title={text.stepDecide(disputed.label)}
                detail={text.stepDecideDetail(shortDate(locale, data.round.dueDate))}
              />
              <Row
                lead={
                  <StepRing
                    state={data.state === 'decided' ? 'done' : 'open'}
                    number={3}
                    doneLabel={text.stepSegment}
                    size="sm"
                  />
                }
                title={text.stepSegment}
              />
              <Row
                lead={<StepRing state="open" number={4} doneLabel={text.stepRules} size="sm" />}
                title={text.stepRules}
                detail={text.stepRulesDetail}
                wrap
              />
            </RowGroup>
          )}
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.privateText(name)}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}

type Proposal = NonNullable<SegmentMappe['proposal']>;

/**
 * Vorschlag „Segment vorschlagen“ (K2-e.4b, E-K2-23, E-K2-24) im Aufbau der Vorlage
 * K2-Segment-Mappe: Als Nächstes der Vorschlag mit seinem Grund in Zahlen, Zusammengefasst, Werte je
 * Kriterium, Festlegen oder Verwerfen mit Begründung (Token im Hintergrund), Herleitung; rechts
 * „So geht es weiter“ und privat. Eine eigene Vorlage für den Vorschlag gibt es nicht (nach Regeln).
 */
function ProposalMappe({
  data,
  proposal,
  relationshipId,
  back,
}: {
  data: SegmentMappe;
  proposal: Proposal;
  relationshipId: string;
  back: React.ReactNode;
}) {
  const text = useMessages(segmentMappeMessages);
  const words = text.proposal;
  const { locale } = useLocale();
  const client = useQueryClient();
  const auth = useAuth();
  const accessToken = auth.user?.access_token ?? '';
  const fieldId = useId();
  const [choice, setChoice] = useState<'accept' | 'keep'>('accept');
  const [reason, setReason] = useState('');
  const decide = useMutation({
    mutationFn: () =>
      decideSegmentProposal(accessToken, relationshipId, {
        decision: choice === 'accept' ? 'uebernehmen' : 'verwerfen',
        reason: reason.trim(),
      }),
    onSuccess: (next) => {
      client.setQueryData(segmentMappeQueryOptions(accessToken, relationshipId).queryKey, next);
      // Linse, Liste und Akte zeigen das neue Segment
      void client.invalidateQueries();
    },
  });
  const name = data.relationship.name;
  const changes = proposal.criteria.filter((entry) => entry.basis !== 'decision');
  const why = changes.map((entry) =>
    [
      words.change(entry.label, entry.from, entry.to),
      entry.basis === 'commitments' && proposal.commitments
        ? words.commitments(proposal.commitments.kept, proposal.commitments.due)
        : entry.basis === 'spend' && proposal.spendChange !== null
          ? words.spend(proposal.spendChange)
          : null,
    ]
      .filter(Boolean)
      .join(': '),
  );
  const sentence = [
    ...why.map((line) => `${line}.`),
    words.outcome(name, proposal.to, proposal.rulesKept),
  ].join(' ');
  const where = text.where(
    data.relationship.groups[0],
    data.relationship.spend
      ? formatMoney(data.relationship.spend, locale, { compact: true })
      : null,
  );
  const reasonValid = reason.trim().length >= 3;
  const sources = [
    changes.some((entry) => entry.basis === 'commitments') ? words.sources.commitments : null,
    changes.some((entry) => entry.basis === 'spend') ? words.sources.spend : null,
    words.sources.model,
  ].filter((entry): entry is string => entry !== null);

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={words.title(name, proposal.to)} where={where} back={back} />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <NextCard
            kicker={words.kicker}
            title={words.nextTitle(proposal.to)}
            text={sentence}
            action={{ label: words.accept(proposal.to), href: '#festlegen' }}
            secondary={
              <Button
                variant="dark"
                size="lg"
                className="w-full shell:w-auto"
                onClick={() => {
                  setChoice('keep');
                  document.getElementById(`${fieldId}-wahl`)?.scrollIntoView({ block: 'center' });
                }}
              >
                {words.keep(proposal.from)}
              </Button>
            }
            renderLink={routerLink}
          />

          <section aria-label={text.aboutHeading}>
            <SoWhat
              heading={text.aboutHeading}
              statement={words.statement(name, proposal.from, proposal.to)}
              sources={sources}
              points={[
                {
                  key: 'vorschlag',
                  status: words.chips.proposal,
                  tone: 'shared',
                  text: why.join(' · '),
                },
                {
                  key: 'folge',
                  status: words.chips.consequence,
                  tone: 'neutral',
                  text: words.consequence(proposal.from, proposal.to, proposal.toDescription),
                },
                {
                  key: 'spielregeln',
                  status: words.chips.rules,
                  tone: 'neutral',
                  text: proposal.rulesKept ? words.rulesKept : text.rulesChange,
                },
              ]}
            />
          </section>

          <RowGroup label={words.valuesLabel}>
            {proposal.criteria.map((entry) => (
              <Row
                key={entry.key}
                title={entry.label}
                value={
                  entry.basis === 'decision'
                    ? words.valueKept(entry.from)
                    : words.valueChanged(entry.from, entry.to, entry.basis)
                }
                valueTone={entry.basis === 'decision' ? 'muted' : 'accent'}
              />
            ))}
          </RowGroup>

          <section
            id="festlegen"
            aria-labelledby={`${fieldId}-titel`}
            className="flex scroll-mt-6 flex-col gap-4 rounded-lg bg-card p-5"
          >
            <h2
              id={`${fieldId}-titel`}
              className="font-display font-semibold text-section tracking-section"
            >
              {text.decideLabel}
            </h2>
            <div id={`${fieldId}-wahl`} className="flex flex-col gap-2">
              <span aria-hidden className="font-semibold text-sm">
                {words.choiceLabel}
              </span>
              <SegmentedControl
                label={words.choiceLabel}
                value={choice}
                onChange={(next) => setChoice(next === 'keep' ? 'keep' : 'accept')}
                options={[
                  { value: 'accept', label: words.choiceProposed(proposal.to) },
                  { value: 'keep', label: words.choiceKeep(proposal.from) },
                ]}
              />
              <p className="text-muted-foreground text-sm">
                {choice === 'accept'
                  ? words.outcome(name, proposal.to, proposal.rulesKept)
                  : words.keepOutcome(name, proposal.from)}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor={`${fieldId}-grund`} className="font-semibold text-sm">
                {text.reasonLabel}
              </label>
              <Textarea
                id={`${fieldId}-grund`}
                value={reason}
                rows={3}
                onChange={(event) => setReason(event.target.value)}
                aria-describedby={`${fieldId}-hinweis`}
              />
              <p id={`${fieldId}-hinweis`} className="text-muted-foreground text-sm">
                {reasonValid ? text.reasonHint : text.reasonMissing}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <div>
                <Button
                  variant={choice === 'accept' ? 'default' : 'secondary'}
                  disabled={!reasonValid}
                  loading={decide.isPending}
                  onClick={() => decide.mutate()}
                >
                  {choice === 'accept' ? words.submitAccept(proposal.to) : words.submitKeep}
                </Button>
              </div>
              <p className="text-muted-foreground text-sm">
                {choice === 'accept' ? text.bindingHint : words.keepHint}
              </p>
              {decide.isError && (
                <p role="alert" className="text-destructive text-sm">
                  {text.decideFailed}
                </p>
              )}
            </div>
          </section>

          <RowGroup label={words.evidenceLabel}>
            {proposal.commitments && (
              <Row
                title={words.evidenceCommitments}
                detail={words.evidenceCommitmentsDetail(
                  proposal.commitments.kept,
                  proposal.commitments.due,
                )}
                wrap
              />
            )}
            {proposal.spendChange !== null && (
              <Row title={words.evidenceSpend} detail={words.spend(proposal.spendChange)} wrap />
            )}
            <Row title={words.evidenceRule} detail={words.evidenceRuleDetail} wrap />
          </RowGroup>
        </div>

        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.nextLabel}>
            <Row
              lead={<StepRing state="done" number={1} doneLabel={words.stepSuggested} size="sm" />}
              title={words.stepSuggested}
              detail={words.stepSuggestedDetail(shortDate(locale, proposal.createdOn))}
            />
            <Row
              lead={<StepRing state="current" number={2} doneLabel={words.stepDecide} size="sm" />}
              title={words.stepDecide}
              detail={words.stepDecideDetail}
              wrap
            />
            <Row
              lead={<StepRing state="open" number={3} doneLabel={text.stepSegment} size="sm" />}
              title={text.stepSegment}
            />
            <Row
              lead={
                <StepRing
                  state="open"
                  number={4}
                  doneLabel={proposal.rulesKept ? words.stepRulesKept : text.stepRules}
                  size="sm"
                />
              }
              title={proposal.rulesKept ? words.stepRulesKept : text.stepRules}
              detail={proposal.rulesKept ? words.stepRulesKeptDetail : text.stepRulesDetail}
              wrap
            />
          </RowGroup>
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            {text.privateText(name)}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}
