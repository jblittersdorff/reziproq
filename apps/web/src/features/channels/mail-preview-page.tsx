import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NativeSelect } from '@/components/ui/native-select';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { filedMailQueryOptions, mailChannelListQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { mailChannelMessages } from './mail-channel-messages';
import { MailSidePanel } from './mail-side-panel';

// KA-01 Mail (K7-b.2, DM-01 Drehbuch K7 Schritt 4), nach Vorlage K7-Mail: Ohne Verbindung zu einem
// Mailprogramm zeigt die Regie den Kanal als Vorschau im Browser. Das Mailprogramm ist stark
// vereinfacht (fremde Programme ohne fremde Marken, KA-01); rechts derselbe Seitenbereich wie im
// Add-in. Bewusst ohne die Leiste der App, wie die Vorlage.

/** „Do 17.12., 09:12“ */
function when(iso: string, locale: 'de' | 'en') {
  const parts = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('weekday').replace('.', '')} ${part('day')}.${part('month')}., ${part('hour')}:${part('minute')}`;
}

/** Ohne den Kopf einer Weiterleitung („Ursprüngliche Nachricht“ bis zur ersten Leerzeile) */
function withoutForwardHeader(body: string) {
  const lines = body.split('\n');
  if (!lines[0]?.includes('Ursprüngliche Nachricht')) return body;
  const blank = lines.findIndex((line) => line.trim() === '');
  return blank < 0 ? body : lines.slice(blank + 1).join('\n');
}

export function MailPreviewPage() {
  const text = useMessages(mailChannelMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  useDocumentTitle(text.inbox);
  const list = useQuery({
    ...mailChannelListQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const [chosen, setChosen] = useState<string | null>(null);
  const mails = list.data?.mails ?? [];
  const current = mails.find((mail) => mail.id === chosen) ?? mails[0] ?? null;
  const body = useQuery({
    ...filedMailQueryOptions(accessToken, current?.relationship.id ?? '', current?.id ?? ''),
    enabled: accessToken !== '' && current !== null,
  });
  return (
    <main className="flex min-h-svh flex-col gap-3.5 bg-line-soft p-4 shell:p-6">
      <BackLink label={text.back} href="/demo" renderLink={routerLink} />
      {/* Die Seite heißt nach ihrem Zweck; der Betreff der Mail ist die zweite Ebene */}
      <h1 className="font-normal text-muted-strong text-sm">{text.preview}</h1>
      {list.isError ? (
        <ErrorState title={text.failed} />
      ) : !list.data ? (
        <LoadingState label={text.loading} />
      ) : !current ? (
        <EmptyState title={text.inbox} description={text.empty} />
      ) : (
        <section
          aria-label={text.inbox}
          className="flex flex-1 flex-col overflow-hidden rounded-lg bg-card shadow-card"
        >
          <div className="flex flex-wrap items-center gap-2.5 border-line border-b bg-muted px-4 py-2.5">
            <span className="font-semibold text-muted-strong text-sm">{text.inbox}</span>
            {mails.length > 1 ? (
              <div className="ml-auto w-72">
                <NativeSelect
                  aria-label={text.choose}
                  className="rounded-full pl-4"
                  value={current.id}
                  onChange={(event) => setChosen(event.target.value)}
                >
                  {mails.map((mail) => (
                    <option key={mail.id} value={mail.id}>
                      {`${mail.fromName} · ${mail.subject}`}
                    </option>
                  ))}
                </NativeSelect>
              </div>
            ) : (
              <span className="ml-auto text-muted-foreground text-sm">
                {`${current.fromName} · ${current.subject}`}
              </span>
            )}
          </div>
          <div className="flex min-h-0 flex-1 flex-col wide:flex-row">
            <article className="flex min-w-0 flex-1 flex-col gap-3 p-5 shell:px-6.5 shell:py-5.5">
              <div className="flex items-center gap-3">
                <Monogram name={current.fromName} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{`${current.fromName} · ${current.relationship.name}`}</p>
                  <p className="text-muted-foreground text-sm">
                    {text.to((body.data?.toEmails ?? []).join(', '), when(current.sentAt, locale))}
                  </p>
                </div>
              </div>
              <h2 className="font-display font-semibold text-title-work tracking-title-work">
                {current.subject}
              </h2>
              {body.data ? (
                <p className="whitespace-pre-line text-pretty">
                  {withoutForwardHeader(body.data.bodyText)}
                </p>
              ) : (
                <LoadingState label={text.loading} />
              )}
            </article>
            <aside
              aria-label={text.brand}
              className="flex-none border-line border-t bg-muted p-4.5 wide:w-110 wide:border-t-0 wide:border-l"
            >
              <MailSidePanel key={current.id} mailId={current.id} renderLink={routerLink} />
            </aside>
          </div>
        </section>
      )}
    </main>
  );
}
