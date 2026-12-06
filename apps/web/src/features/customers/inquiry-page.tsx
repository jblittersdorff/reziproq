import type { SupplierInquiry } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NextCard } from '@/components/ui/next-card';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { inquiryMessages } from '@/features/strategy/negotiation-messages';
import { millions, signed } from '@/features/strategy/sourcing-page';
import {
  confirmInquiry,
  inquiriesQueryOptions,
  inquiryQueryOptions,
  saveInquirySetting,
  sendInquiryDraft,
} from '@/lib/api';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';

// VG-01 (K8-e.3), nach Vorlage L8-Angebot: Anfrage eines Kunden beim Lieferanten mit eigenem
// Angebot, Verlauf der Runden (gekennzeichnet wie beim Kunden), Schalter „Verhandlung durch euren
// Agenten“ (Standard aus, E-K8-6), Untergrenze und Kalkulation nur für euch, „Was ihr nie
// erfahrt“; bindend erst „Angebot bestätigen“ mit Token (T8-09). Ohne Zulassung sendet ein Mensch
// die vorbereitete Antwort (T8-VG1).

type Text = (typeof inquiryMessages)['de'];

const euro = (cents: number, locale: Locale) =>
  new Intl.NumberFormat(localeTags[locale], { style: 'currency', currency: 'EUR' }).format(
    cents / 100,
  );
const when = (iso: string | null, locale: Locale) => {
  if (!iso) return null;
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));
  return `${dayMonth(iso, locale)}, ${time}`;
};
const dayOf = (date: string, locale: Locale) => dayMonth(`${date}T12:00:00.000Z`, locale);

function SettingForm({
  inquiry,
  text,
  locale,
  onSave,
  saving,
}: {
  inquiry: SupplierInquiry;
  text: Text;
  locale: Locale;
  onSave: (setting: SupplierInquiry['setting']) => void;
  saving: boolean;
}) {
  const decimal = (value: number | null) =>
    value === null
      ? ''
      : new Intl.NumberFormat(localeTags[locale], { maximumFractionDigits: 1 }).format(value);
  const [floor, setFloor] = useState(decimal(inquiry.setting.floorPercent));
  const [volume, setVolume] = useState(
    decimal(
      inquiry.setting.minVolumeCents === null ? null : inquiry.setting.minVolumeCents / 100_000_000,
    ),
  );
  const [note, setNote] = useState(inquiry.setting.note ?? '');
  const parse = (value: string) => {
    const number = Number(value.replace('−', '-').replace(',', '.'));
    return value.trim() === '' || Number.isNaN(number) ? null : number;
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const floorValue = parse(floor);
    const volumeValue = parse(volume);
    onSave({
      allowed: inquiry.setting.allowed,
      floorPercent: floorValue === null ? null : -Math.abs(floorValue),
      minVolumeCents: volumeValue === null ? null : Math.round(volumeValue * 100_000_000),
      note: note.trim() || null,
    });
  };
  return (
    <form className="flex flex-col gap-3" onSubmit={submit}>
      <FormField label={text.floor}>
        {(field) => (
          <Input
            {...field}
            inputMode="decimal"
            value={floor}
            onChange={(event) => setFloor(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={text.minVolume}>
        {(field) => (
          <Input
            {...field}
            inputMode="decimal"
            value={volume}
            onChange={(event) => setVolume(event.target.value)}
          />
        )}
      </FormField>
      <FormField label={text.note}>
        {(field) => (
          <Textarea
            {...field}
            rows={2}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </FormField>
      <Button type="submit" variant="secondary" className="self-start" loading={saving}>
        {text.save}
      </Button>
    </form>
  );
}

export function InquiryPage({
  relationshipId,
  inviteId,
}: {
  relationshipId: string;
  inviteId: string;
}) {
  const text = useMessages(inquiryMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const options = inquiryQueryOptions(accessToken, relationshipId, inviteId);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const inquiry = query.data;
  useDocumentTitle(inquiry ? text.title(inquiry.title) : text.loading);
  const update = (next: SupplierInquiry) => {
    client.setQueryData(options.queryKey, next);
    void client.invalidateQueries({ queryKey: ['kunden', relationshipId, 'anfragen'] });
  };
  const confirm = useMutation({
    mutationFn: () => confirmInquiry(accessToken, relationshipId, inviteId),
    onSuccess: update,
    onError: () => setMessage({ text: text.confirmFailed, tone: 'warning' }),
  });
  const save = useMutation({
    mutationFn: (setting: SupplierInquiry['setting']) =>
      saveInquirySetting(accessToken, relationshipId, inviteId, setting),
    onSuccess: (next) => {
      update(next);
      setMessage({ text: text.saved });
    },
    onError: () => setMessage({ text: text.saveFailed, tone: 'warning' }),
  });
  const send = useMutation({
    mutationFn: (roundId: string) =>
      sendInquiryDraft(accessToken, relationshipId, inviteId, roundId),
    onSuccess: update,
    onError: () => setMessage({ text: text.sendFailed, tone: 'warning' }),
  });
  const back = (
    <BackLink label={text.back} href={`/kunden/${relationshipId}`} renderLink={routerLink} />
  );
  if (query.isError) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.failed} back={back} />
        <ErrorState title={text.failed} />
      </div>
    );
  }
  if (!inquiry) {
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={text.loading} back={back} />
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const first = inquiry.offers[0];
  const proposal = inquiry.proposal;
  const rounds = new Set(inquiry.rounds.map((round) => round.round)).size;
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title(inquiry.title)}
        where={text.where(
          inquiry.customer,
          inquiry.sentAt ? dayMonth(inquiry.sentAt, locale) : null,
          first ? dayOf(first.receivedOn, locale) : null,
        )}
        back={back}
      />
      {message && (
        <StatusLine
          message={message.text}
          {...(message.tone ? { tone: message.tone } : {})}
          onHidden={() => setMessage(null)}
        />
      )}
      {inquiry.outcome ? (
        <StatusLine message={text.outcome(inquiry.outcome.kind, inquiry.outcome.text)} />
      ) : (
        proposal &&
        inquiry.canConfirm && (
          <NextCard
            kicker={text.confirmKicker}
            title={text.confirmTitle(
              signed(proposal.percent, locale).replace('±', ''),
              proposal.volumeCents ? millions(proposal.volumeCents, locale) : null,
              proposal.program,
            )}
            text={text.confirmText(rounds, proposal.aboveFloor)}
            action={{
              label: text.confirm,
              onClick: () => confirm.mutate(),
              loading: confirm.isPending,
            }}
          />
        )
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          <SoWhat
            heading={text.summaryHeading}
            sources={text.sources(inquiry.customer)}
            statement={proposal ? text.statement(proposal.aboveFloor) : text.statementNone}
          />
          <RowGroup label={text.history(inquiry.customer)}>
            {inquiry.rounds.length === 0 ? (
              <Row title={text.noRounds} wrap />
            ) : (
              inquiry.rounds.map((round) => (
                <Row
                  key={round.id}
                  title={round.text}
                  detail={[
                    text.roundTitle(round.round, when(round.sentAt, locale)),
                    text.by(round.authorOrg, round.authorKind !== 'reziproq'),
                  ].join(' · ')}
                  wrap
                  value={
                    round.state === 'entwurf' ? (
                      <span className="flex flex-col items-end gap-1.5">
                        <Badge variant="neutral">{text.draftChip}</Badge>
                        <Button
                          size="sm"
                          onClick={() => send.mutate(round.id)}
                          loading={send.isPending}
                        >
                          {text.send}
                        </Button>
                      </span>
                    ) : (
                      <Badge variant="shared">{text.reziproqChip}</Badge>
                    )
                  }
                />
              ))
            )}
          </RowGroup>
          <RowGroup label={text.offers}>
            {inquiry.offers.map((offer) => (
              <Row
                key={offer.version}
                title={text.offerTitle(offer.version, dayOf(offer.receivedOn, locale))}
                detail={[
                  text.offerDetail(
                    euro(offer.priceCents, locale),
                    inquiry.request.unit,
                    millions(offer.capacityCents, locale),
                  ),
                  ...offer.conditions,
                ].join(' · ')}
                wrap
                value={
                  <Badge variant={offer.confirmed ? 'success' : 'neutral'}>
                    {offer.confirmed ? text.offerStates.confirmed : text.offerStates.open}
                  </Badge>
                }
              />
            ))}
          </RowGroup>
          <RowGroup label={text.requested(inquiry.customer)}>
            <Row
              title={text.requestTitle(
                inquiry.request.family,
                dayOf(inquiry.request.startsOn, locale),
              )}
              detail={[inquiry.request.period, inquiry.request.text].filter(Boolean).join(' · ')}
              wrap
            />
            <Row title={text.mandatory} detail={inquiry.request.mandatory.join(' · ')} wrap />
          </RowGroup>
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <RowGroup label={text.agent}>
            <Row
              title={text.agentTitle}
              detail={text.agentDetail}
              wrap
              value={
                <Switch
                  aria-label={text.agentTitle}
                  checked={inquiry.setting.allowed}
                  disabled={save.isPending}
                  onCheckedChange={(allowed) => save.mutate({ ...inquiry.setting, allowed })}
                />
              }
            />
          </RowGroup>
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            <div className="flex flex-col gap-3">
              <SettingForm
                key={`${inquiry.setting.floorPercent}-${inquiry.setting.minVolumeCents}-${inquiry.setting.note}`}
                inquiry={inquiry}
                text={text}
                locale={locale}
                onSave={(setting) => save.mutate(setting)}
                saving={save.isPending}
              />
              <p className="text-muted-foreground text-sm">{text.hidden(inquiry.customer)}</p>
            </div>
          </PrivateNote>
          <RowGroup>
            <Row
              title={text.neverTitle}
              detail={text.neverText(inquiry.customer)}
              wrap
              value={<Badge variant="neutral">{text.rule}</Badge>}
            />
          </RowGroup>
        </aside>
      </div>
    </div>
  );
}

/** Anfragen des Kunden in der Akte des Lieferanten; ohne Anfrage nichts */
export function InquirySection({
  relationshipId,
  customer,
}: {
  relationshipId: string;
  customer: string;
}) {
  const text = useMessages(inquiryMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const query = useQuery({
    ...inquiriesQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const inquiries = query.data?.inquiries ?? [];
  if (inquiries.length === 0) return null;
  return (
    <RowGroup label={text.section(customer)}>
      {inquiries.map((inquiry) => (
        <Row
          key={inquiry.inviteId}
          href={inquiry.href}
          renderLink={routerLink}
          title={inquiry.title}
          detail={text.sectionDetail(
            inquiry.dueOn ? dayOf(inquiry.dueOn, locale) : null,
            inquiry.offered,
          )}
          wrap
          {...(inquiry.outcome
            ? { value: <Badge variant="neutral">{text.outcomes[inquiry.outcome]}</Badge> }
            : {})}
        />
      ))}
    </RowGroup>
  );
}
