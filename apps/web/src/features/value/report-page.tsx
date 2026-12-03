import { type ValueReportPage as ReportData, reportSlug } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { NextStep } from '@/components/ui/next-step';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { PdfButton } from '@/features/print/pdf-button';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, sendValueReport, valueReportQueryOptions } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages } from '@/lib/i18n';
import { reportMessages } from './report-messages';

// WB-01 (K4-f.2, E-K4-31 bis E-K4-33), nach Vorlage K4-Wertbericht: Wertbericht eines Monats. Der
// Entwurf zeigt den Stand der Engine von heute; Senden (Admin, Lead) ist bindend für genau diesen
// Stand und friert die Fassung ein. Abweichungen von der Vorlage: Monat nach E-K0-34 (am 23.11.
// Oktober statt November); „Senden“ nur für Admin und Lead, sonst steht dort, wer sendet (E-K4-32);
// kein „Anpassen“, den Text schreibt Reziproq aus der Engine; Punkt 4 ist die größte Mappe in Prüfung
// statt der Strategie, die erst mit K6 kommt (E-K4-33, G-9).

export function ValueReportPage({ slug }: { slug: string }) {
  const text = useMessages(reportMessages);
  const accessToken = useToken();
  // Nur `2026-10` ist ein Monat; jede andere Adresse zeigt den leeren Zustand, ohne Anfrage
  const valid = /^\d{4}-(0[1-9]|1[0-2])$/.test(slug);
  const query = useQuery({
    ...valueReportQueryOptions(accessToken, slug),
    enabled: accessToken !== '' && valid,
  });
  const period = `${slug}-01`;
  const title = valid ? text.title(period) : text.titlePlain;
  useDocumentTitle(title);
  const back = <BackLink label={text.back} href="/wert" renderLink={routerLink} />;
  if (!valid || query.isError || !query.data) {
    const missing = !valid || (query.error instanceof ApiError && query.error.status === 404);
    return (
      <div className="flex flex-col gap-5.5">
        <PageTitle title={title} back={back} />
        {missing ? (
          <EmptyState title={text.missing} description={text.missingText} />
        ) : query.isError ? (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            }
          />
        ) : (
          <LoadingState label={text.loading} />
        )}
      </div>
    );
  }
  return <Report data={query.data} back={back} />;
}

function Report({ data, back }: { data: ReportData; back: React.ReactNode }) {
  const text = useMessages(reportMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const format = useFormat();
  const { locale } = useLocale();
  const [message, setMessage] = useState<{ text: string; tone?: 'warning' } | null>(null);
  const slug = reportSlug(data.period);
  const draft = data.status === 'entwurf';
  const recipient = data.recipient?.name ?? null;
  const weekday = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: '2-digit',
      month: '2-digit',
      timeZone: 'UTC',
    }).format(new Date(`${iso}T12:00:00Z`));
  const day = (iso: string) =>
    new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
  const send = useMutation({
    mutationFn: () => sendValueReport(accessToken, slug, data.token ?? ''),
    onSuccess: async (sent) => {
      setMessage({ text: text.sent(sent.recipient?.name ?? recipient) });
      client.setQueryData(valueReportQueryOptions(accessToken, slug).queryKey, sent);
      await Promise.all([
        client.invalidateQueries({ queryKey: ['wert'] }),
        client.invalidateQueries({ queryKey: ['heute'] }),
      ]);
    },
    onError: async (error) => {
      const changed = error instanceof ApiError && error.status === 409;
      setMessage({ text: changed ? text.changed : text.sendFailed, tone: 'warning' });
      if (changed) await client.invalidateQueries({ queryKey: ['wert', 'bericht', slug] });
    },
  });
  const where = draft
    ? text.whereDraft(recipient)
    : text.whereSent(day(data.sentAt ?? data.updatedAt), data.sentByName, recipient);
  const content = (
    <>
      <p className="font-display font-semibold text-lg tracking-section">{data.body.statement}</p>
      <RowGroup>
        {data.body.points.map((point, index) => (
          <Row
            key={point.key}
            title={text.point(index + 1, point.title)}
            detail={point.text}
            wrap
          />
        ))}
      </RowGroup>
      <p className="text-muted-foreground text-sm">{text.note}</p>
    </>
  );
  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title(data.period)} where={where} back={back} />
      {message && (
        <StatusLine
          message={message.text}
          {...(message.tone ? { tone: message.tone } : {})}
          onHidden={() => setMessage(null)}
        />
      )}
      <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="flex min-w-0 flex-col gap-5.5">
          {draft && data.canSend && recipient && (
            <NextStep
              eyebrow={text.nextKicker(weekday(data.dueOn))}
              title={text.nextTitle(recipient)}
              text={text.nextText}
              action={
                <Button
                  variant="mint"
                  size="hero"
                  loading={send.isPending}
                  onClick={() => send.mutate()}
                >
                  {text.send}
                </Button>
              }
            />
          )}
          {draft && data.canSend && !recipient && (
            <NextStep
              eyebrow={text.nextKicker(weekday(data.dueOn))}
              title={text.noRecipientTitle}
              text={text.noRecipientText}
              action={
                <Button variant="mint" size="hero" asChild>
                  {routerLink({
                    href: '/einstellungen/wert',
                    className: '',
                    children: text.toSettings,
                  })}
                </Button>
              }
            />
          )}
          {draft && !data.canSend && data.senders.length > 0 && (
            <RowGroup>
              <Row title={text.waiting(data.senders, weekday(data.dueOn), recipient)} wrap />
            </RowGroup>
          )}
          {draft ? (
            <AiDraft
              heading={text.draftHeading(format.dateTime(data.updatedAt))}
              sourcesLabel={text.sources.join(' · ')}
              sources={text.sources.map((label) => ({ key: label, label }))}
            >
              {content}
            </AiDraft>
          ) : (
            <section aria-label={text.sentHeading} className="flex flex-col gap-4">
              {content}
            </section>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-5.5">
          <PrivateNote title={text.privateTitle} chip={text.privateChip}>
            <p className="text-base">{text.privateText}</p>
          </PrivateNote>
          <RowGroup label={text.earlierLabel}>
            {data.earlier.length === 0 ? (
              <Row title={text.noEarlier} />
            ) : (
              data.earlier.map((entry) => (
                <Row
                  key={entry.period}
                  href={`/wert/bericht/${reportSlug(entry.period)}`}
                  renderLink={routerLink}
                  title={text.month(entry.period)}
                  detail={
                    entry.status === 'gesendet' && entry.sentAt
                      ? text.earlierSent(day(entry.sentAt), entry.recipientName)
                      : text.earlierDraft
                  }
                  value={
                    <Badge variant={entry.status === 'gesendet' ? 'success' : 'neutral'}>
                      {entry.status === 'gesendet' ? text.statusSent : text.statusDraft}
                    </Badge>
                  }
                  wrap
                />
              ))
            )}
          </RowGroup>
          <PdfButton path={`/wert/bericht/${slug}/pdf`} fileName={text.pdfName(slug)} />
        </aside>
      </div>
    </div>
  );
}
