import {
  checkSentence,
  type MailCommitment,
  type MailCommitmentsView,
  type MailReplyVariant,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { StepRing } from '@/components/ui/step-ring';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import {
  ApiError,
  approveMailDraft,
  discardMailDraft,
  mailDraftQueryOptions,
  mailDraftVariant,
  settleDeclinedLink,
  updateMailDraft,
} from '@/lib/api';
import { appNow } from '@/lib/clock';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { mailDraftMessages } from './mail-draft-messages';
import { OfferCheckCard } from './offer-check-card';

/**
 * PO-01 (K2-d.3b, K2-d.4b): Entwurf „Zusagen aus Mail“ nach der Vorlage K2-Mail-Zusage. Die Seite
 * öffnet aus Heute (E-K0-27); deshalb nennt der Titel die Aufgabe und der Kopf führt nach Heute
 * zurück, nicht „Kurz prüfen“ wie in der Vorlage. Freigeben und senden holt erst die Tokens eines
 * Menschen und gibt dann frei (T2-07); danach zeigt die Seite, was gesendet wurde.
 */
export function MailDraftPage({ draftId }: { draftId: string }) {
  const text = useMessages(mailDraftMessages);
  const accessToken = useToken();
  const query = useQuery({
    ...mailDraftQueryOptions(accessToken, draftId),
    enabled: accessToken !== '',
  });
  const back = <BackLink label={text.back} href="/heute" renderLink={routerLink} />;
  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.back} back={back} />
        <ErrorState
          title={missing ? text.missing : text.failed}
          action={
            missing ? undefined : (
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            )
          }
        />
      </div>
    );
  }
  if (!query.data) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.back} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  return <Draft data={query.data} back={back} />;
}

function Draft({ data, back }: { data: MailCommitmentsView; back: React.ReactNode }) {
  const text = useMessages(mailDraftMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [owners, setOwners] = useState<Record<number, string>>({});
  const [dues, setDues] = useState<Record<number, string>>({});
  const [reply, setReply] = useState(data.reply.text);
  const time = (iso: string) =>
    new Intl.DateTimeFormat(localeTags[locale], {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
  const sender = data.mail.fromName;
  const counterpart = data.relationship.name;
  // K2-g.3: Außerhalb des Mandats nennt der Titel die Aufgabe ohne Antwort
  const title = data.mandate?.blocked ? text.mandate.title(sender) : text.title(sender);
  useDocumentTitle(title);
  const today = appNow().toISOString().slice(0, 10);
  const own = data.commitments.find((entry) => entry.side === 'buyer') ?? null;
  // E-K2-13: Wer eine Zusage des Lieferanten trägt, und die Absenderin bekommen einen Link
  const linked = [
    ...new Set([
      ...data.commitments.filter((entry) => entry.side === 'supplier').map((e) => e.ownerName),
      sender,
    ]),
  ];
  const join = (names: string[]) =>
    names.length <= 1
      ? (names[0] ?? sender)
      : `${names.slice(0, -1).join(', ')} ${locale === 'de' ? 'und' : 'and'} ${names.at(-1)}`;
  const listed = join(linked);
  const overdue = data.commitments.filter(
    (entry) => entry.replaces && entry.replaces.dueOn < today && entry.dueOn,
  );
  const done = (view: MailCommitmentsView, note: string | null) => {
    client.setQueryData(mailDraftQueryOptions(accessToken, data.draftId).queryKey, view);
    void client.invalidateQueries({ queryKey: ['heute'] });
    setMessage(note);
  };
  const save = useMutation({
    mutationFn: () =>
      updateMailDraft(accessToken, data.draftId, {
        commitments: data.commitments.flatMap((entry, index) => {
          const ownerName = owners[index]?.trim();
          const dueOn = dues[index];
          const changed = {
            ...(ownerName && ownerName !== entry.ownerName ? { ownerName } : {}),
            ...(dueOn && dueOn !== entry.dueOn ? { dueOn } : {}),
          };
          return Object.keys(changed).length > 0 ? [{ index, ...changed }] : [];
        }),
        ...(reply.trim() && reply !== data.reply.text ? { replyText: reply.trim() } : {}),
      }),
    onSuccess: (view) => {
      setEditing(false);
      done(view, text.saved);
    },
  });
  const variant = useMutation({
    mutationFn: (value: MailReplyVariant) => mailDraftVariant(accessToken, data.draftId, value),
    onSuccess: (view) => {
      setReply(view.reply.text);
      done(view, null);
    },
  });
  const discard = useMutation({
    mutationFn: () => discardMailDraft(accessToken, data.draftId, reason.trim()),
    onSuccess: (view) => {
      setDiscarding(false);
      done(view, text.discarded(reason.trim()));
    },
  });
  const approve = useMutation({
    mutationFn: () => approveMailDraft(accessToken, data.draftId),
    onSuccess: (view) => done(view, text.approved),
    onError: (error) => {
      const code =
        error instanceof ApiError ? (error.body as { code?: string } | undefined)?.code : undefined;
      setMessage(
        code === 'token_fehlt'
          ? text.tokenFailed
          : code === 'frist_fehlt'
            ? text.dueMissing
            : text.approveFailed,
      );
    },
  });
  const open = data.status === 'draft' && data.canDecide;
  const accepted = data.status === 'accepted';
  const reached = data.outcome ? join(data.outcome.links.map((link) => link.name)) : null;
  const links = data.outcome?.links ?? [];
  const allConfirmed = links.length > 0 && links.every((link) => link.status === 'confirmed');
  // K2-d.5c: Was die Person beim Lieferanten über ihren Link geantwortet hat (BL-01 Regel 6)
  const settle = useMutation({
    mutationFn: (linkId: string) => settleDeclinedLink(accessToken, data.draftId, linkId),
    onSuccess: (view) => done(view, text.settled),
    onError: () => setMessage(text.approveFailed),
  });
  const linkDetail = (link: (typeof links)[number]) => {
    if (link.status === 'confirmed' && link.at)
      return text.linkConfirmed(shortDate(locale, link.at.slice(0, 10)));
    if (link.status === 'declined') {
      return link.handled
        ? text.linkDeclinedHandled(link.reason ?? '')
        : text.linkDeclined(link.reason ?? '');
    }
    if (link.status === 'expired') return text.linkExpired;
    return text.sentLinkDetail(link.count);
  };

  const row = (entry: MailCommitment) => {
    const supplier = entry.side === 'supplier';
    const due = entry.dueOn ? shortDate(locale, entry.dueOn) : null;
    const replaced = entry.replaces;
    const detail = [
      supplier ? counterpart : text.ownSide,
      entry.ownerName,
      replaced
        ? text.replaces(shortDate(locale, replaced.dueOn), replaced.dueOn < today)
        : supplier
          ? null
          : accepted
            ? text.freshApproved
            : text.fresh,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <Row
        key={entry.quote || entry.title}
        lead={
          <Monogram
            name={supplier ? counterpart : data.ownOrganization}
            tone={supplier ? 'petrol' : 'ink'}
          />
        }
        title={text.commitmentTitle(entry.title, due)}
        detail={detail}
        value={
          // Auf dem Telefon steht die Seite schon in der Unterzeile; der Chip nähme dem Titel Platz
          <span className="hidden shell:inline-flex">
            {supplier ? (
              <Badge variant="shared">{counterpart}</Badge>
            ) : (
              <Badge variant="warning">{text.ownSide}</Badge>
            )}
          </span>
        }
        wrap
      />
    );
  };

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={title}
        where={text.where(counterpart, time(data.mail.sentAt))}
        back={back}
      />
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {message && <StatusLine message={message} onHidden={() => setMessage(null)} />}
          <AiDraft
            heading={text.heading(time(data.createdAt))}
            sourcesLabel={text.sources}
            sources={[
              { key: 'mail', label: text.sourceMail },
              { key: 'zusagen', label: text.sourceCommitments },
            ]}
            className="gap-4 p-5"
          >
            <div className="flex flex-col gap-4">
              <p className="text-muted-foreground text-sm">
                {text.context(counterpart, data.mail.assignedBy === 'reziproq')}
              </p>
              <h2 className="text-balance font-display font-semibold text-section tracking-section">
                {data.mandate?.blocked
                  ? text.mandate.task(sender)
                  : text.task(data.commitments.length, sender)}
              </h2>
              <PrivateNote
                title={text.mailTitle(sender, time(data.mail.sentAt))}
                chip={text.mailOnly}
              >
                {data.mail.summary ?? text.noSummary}
              </PrivateNote>
              <RowGroup tone="shared" label={text.middle}>
                {data.commitments.map(row)}
              </RowGroup>
              {editing && (
                <div className="flex flex-col gap-3">
                  {data.commitments.map((entry, index) => (
                    <div
                      key={`edit-${entry.quote || entry.title}`}
                      className="grid gap-3 shell:grid-cols-2"
                    >
                      <FormField label={`${text.owner}: ${entry.title}`}>
                        {(field) => (
                          <Input
                            {...field}
                            value={owners[index] ?? entry.ownerName}
                            onChange={(event) =>
                              setOwners({ ...owners, [index]: event.target.value })
                            }
                          />
                        )}
                      </FormField>
                      <FormField label={`${text.due}: ${entry.title}`}>
                        {(field) => (
                          <Input
                            {...field}
                            type="date"
                            value={dues[index] ?? entry.dueOn ?? ''}
                            onChange={(event) => setDues({ ...dues, [index]: event.target.value })}
                          />
                        )}
                      </FormField>
                    </div>
                  ))}
                </div>
              )}
              {/* K2-g.3 (MD-01, E-K2-53): außerhalb des Mandats keine Antwort, Grenze und Abstand */}
              {data.mandate && (
                <MandateChecks
                  mandate={data.mandate}
                  relationshipId={data.relationship.id}
                  name={counterpart}
                />
              )}
              {/* K7-b.1 (PO-01 Ablauf 7, T7-12): Angebot gegen Zusage und Protokoll */}
              {data.offer && <OfferCheckCard offer={data.offer} />}
              {!data.mandate?.blocked && (
                <AiDraft
                  heading={text.reply(data.ownOrganization)}
                  sourcesLabel={text.sources}
                  sources={[]}
                >
                  {editing ? (
                    <FormField label={text.replyLabel}>
                      {(field) => (
                        <Textarea
                          {...field}
                          rows={9}
                          value={reply}
                          onChange={(event) => setReply(event.target.value)}
                        />
                      )}
                    </FormField>
                  ) : (
                    <p className="whitespace-pre-line text-base">{data.reply.text}</p>
                  )}
                  {open && !editing && (
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(
                        [
                          ['kuerzer', text.shorter],
                          ['foermlicher', text.formal],
                          ['englisch', text.english],
                        ] as const
                      ).map(([key, label]) => (
                        <Button
                          key={key}
                          variant="secondary"
                          size="sm"
                          loading={variant.isPending && variant.variables === key}
                          onClick={() => variant.mutate(key)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>
                  )}
                </AiDraft>
              )}
              {open && !discarding && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-2.5">
                    {!data.mandate?.blocked && (
                      <Button
                        aria-describedby="freigabe-hinweis"
                        disabled={editing}
                        loading={approve.isPending}
                        onClick={() => approve.mutate()}
                      >
                        {text.approve}
                      </Button>
                    )}
                    {editing ? (
                      <>
                        <Button
                          variant="secondary"
                          loading={save.isPending}
                          onClick={() => save.mutate()}
                        >
                          {text.save}
                        </Button>
                        <Button variant="secondary" onClick={() => setEditing(false)}>
                          {text.cancel}
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button variant="secondary" onClick={() => setEditing(true)}>
                          {text.adjust}
                        </Button>
                        <Button variant="secondary" onClick={() => setDiscarding(true)}>
                          {text.discard}
                        </Button>
                      </>
                    )}
                  </div>
                  {!data.mandate?.blocked && (
                    <p id="freigabe-hinweis" className="text-muted-foreground text-sm">
                      {text.approveHint(data.reply.to)}
                    </p>
                  )}
                </div>
              )}
              {open && discarding && (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(event) => {
                    event.preventDefault();
                    if (reason.trim()) discard.mutate();
                  }}
                >
                  <FormField label={text.reason}>
                    {(field) => (
                      <Textarea
                        {...field}
                        rows={2}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    )}
                  </FormField>
                  <div className="flex flex-wrap gap-2.5">
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={!reason.trim()}
                      loading={discard.isPending}
                    >
                      {text.discardYes}
                    </Button>
                    <Button variant="secondary" onClick={() => setDiscarding(false)}>
                      {text.cancel}
                    </Button>
                  </div>
                </form>
              )}
              {data.status === 'draft' && !data.canDecide && (
                <p className="text-muted-foreground text-sm">{text.readOnly}</p>
              )}
              {accepted && data.outcome && (
                <div className="flex flex-col gap-3">
                  <p className="text-base">{text.acceptedNote(counterpart)}</p>
                  <RowGroup label={text.sent}>
                    <Row
                      lead={<Monogram name={sender} tone="petrol" />}
                      title={text.sentReply(sender)}
                      detail={text.sentReplyDetail(data.outcome.replyTo)}
                      wrap
                    />
                    {data.outcome.links.map((link) => (
                      <Row
                        key={link.id}
                        lead={<Monogram name={link.name} tone="petrol" />}
                        title={text.sentLink(link.name)}
                        detail={linkDetail(link)}
                        value={
                          link.status === 'declined' && !link.handled ? (
                            <Button
                              variant="secondary"
                              size="sm"
                              loading={settle.isPending && settle.variables === link.id}
                              onClick={() => settle.mutate(link.id)}
                            >
                              {text.settle}
                            </Button>
                          ) : undefined
                        }
                        wrap
                      />
                    ))}
                    {data.outcome.withoutAddress.map((name) => (
                      <Row
                        key={`ohne-${name}`}
                        lead={<Monogram name={name} tone="petrol" />}
                        title={text.noAddress(name)}
                        detail={text.noAddressDetail}
                        wrap
                      />
                    ))}
                  </RowGroup>
                </div>
              )}
            </div>
          </AiDraft>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.next}>
            <Row
              lead={<StepRing state="done" number={1} doneLabel={text.stepAssigned} size="sm" />}
              title={text.stepAssigned}
              detail={text.stepAssignedDetail(time(data.mail.sentAt), counterpart)}
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={data.status === 'draft' ? 'current' : 'done'}
                  number={2}
                  doneLabel={text.stepApprove}
                  size="sm"
                />
              }
              title={data.mandate?.blocked ? text.mandate.step : text.stepApprove}
              detail={
                data.mandate?.blocked
                  ? text.mandate.stepDetail(data.mandate.missing ? null : data.mandate.lead)
                  : accepted
                    ? text.stepApprovedDetail
                    : text.stepApproveDetail(own?.ownerName ?? null)
              }
              wrap
            />
            <Row
              lead={
                <StepRing
                  state={allConfirmed ? 'done' : accepted ? 'current' : 'open'}
                  number={3}
                  doneLabel={text.stepConfirm(counterpart)}
                  size="sm"
                />
              }
              title={text.stepConfirm(counterpart)}
              detail={
                allConfirmed
                  ? text.stepConfirmedDetail
                  : reached
                    ? text.stepConfirmSentDetail(reached)
                    : text.stepConfirmDetail(listed)
              }
              wrap
            />
            <Row
              lead={<StepRing state="open" number={4} doneLabel="" size="sm" />}
              title={text.stepCount}
              detail={text.stepCountDetail}
              wrap
            />
          </RowGroup>
          <SoWhat
            heading={text.today}
            statement={overdue[0] ? text.todayOverdue(overdue[0].title) : text.todayNone}
          >
            {overdue[0]?.dueOn && (
              <p className="text-muted-foreground text-sm">
                {text.todayOverdueDetail(shortDate(locale, overdue[0].dueOn))}
              </p>
            )}
          </SoWhat>
          <PrivateNote title={text.guardrail} chip={text.guardrailChip}>
            {text.guardrailText(own?.ownerName ?? null, accepted)}
          </PrivateNote>
        </aside>
      </div>
    </div>
  );
}

/**
 * K2-g.3 (MD-01 Ablauf 3, E-K2-53): Prüfung der Mail gegen das Mandat. Private Fläche, denn das
 * Mandat sieht der Lieferant nie. Je Bedingung Grenze und Abstand; dazu der Weg zum Mandat.
 */
function MandateChecks({
  mandate,
  relationshipId,
  name,
}: {
  mandate: NonNullable<MailCommitmentsView['mandate']>;
  relationshipId: string;
  name: string;
}) {
  const text = useMessages(mailDraftMessages).mandate;
  return (
    <PrivateNote title={mandate.blocked ? text.blocked : text.checked} chip={text.never}>
      <RowGroup>
        {mandate.missing && <Row title={text.missing(name)} wrap />}
        {mandate.checks.map((check, index) => (
          <Row
            key={check.key}
            title={checkSentence(check)}
            // Dieselbe Stelle der Mail nur einmal
            {...(check.quote && check.quote !== mandate.checks[index - 1]?.quote
              ? { detail: text.quote(check.quote) }
              : {})}
            {...(check.status === 'not_regulated'
              ? {}
              : {
                  value: (
                    <Badge variant={check.status === 'outside' ? 'warning' : 'success'}>
                      {check.status === 'outside' ? text.outside : text.inside}
                    </Badge>
                  ),
                })}
            wrap
          />
        ))}
        <Row
          href={`/beziehungen/${relationshipId}/mandat`}
          title={text.link(name)}
          detail={text.linkDetail(mandate.version)}
          wrap
          renderLink={routerLink}
        />
      </RowGroup>
      {mandate.blocked && mandate.lead && !mandate.missing && (
        <p className="mt-2 text-muted-strong text-sm">{text.lead(mandate.lead)}</p>
      )}
    </PrivateNote>
  );
}
