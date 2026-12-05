import type { ChatValueCard } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Logo } from '@/components/ui/brand-mark';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, chatChannelQueryOptions, laterFromChat, releaseFromChat } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { formatKilo, formatMoney, localeTags } from '@/lib/money';
import { chatMessages } from './chat-messages';

// KA-01 Chat (K7-d, DM-01 Drehbuch K7 Schritt 2), nach Vorlage K7-Teams: Ohne Verbindung zu einem
// Chatprogramm zeigt die Regie den Kanal als Vorschau. Tageslage von 06:30 mit demselben Satz wie
// Heute; Karte „Wirkung freigeben“ mit denselben Zahlen und demselben Rechenweg wie die Mappe;
// Freigeben mit Anmeldung und Token, danach die Bestätigung im Chat und der Eintrag in Erledigt.
// Fremde Programme ohne fremde Marken (KA-01); bewusst ohne die Leiste der App, wie die Vorlage.

type Text = (typeof chatMessages)['de'];

const time = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(iso));
const month = (iso: string, locale: Locale) =>
  new Intl.DateTimeFormat(localeTags[locale], { month: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso}T12:00:00Z`),
  );
const euros = (cents: number, currency: string, locale: Locale) =>
  formatMoney({ amountCents: cents, currency }, locale, { wholeUnits: true });

/** „Mo 23.11., 07:50“ */
function now(locale: Locale) {
  const at = appNow().toISOString();
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(new Date(at))
    .replace('.', '');
  return `${weekday} ${dayMonth(at, locale)}, ${time(at, locale)}`;
}

function ValueCard({
  card,
  text,
  locale,
  onDone,
}: {
  card: ChatValueCard;
  text: Text;
  locale: Locale;
  onDone: (message: string) => void;
}) {
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const release = useMutation({
    mutationFn: () => releaseFromChat(accessToken, card.bookingId),
    onSuccess: (result) => {
      onDone(text.approved(result.byName, time(result.at, locale)));
      void queryClient.invalidateQueries({ queryKey: ['kanaele', 'chat'] });
    },
    onError: () => onDone(text.failedRelease),
  });
  const later = useMutation({
    mutationFn: () => laterFromChat(accessToken, card.bookingId),
    onSuccess: () => {
      onDone(text.laterDone);
      void queryClient.invalidateQueries({ queryKey: ['kanaele', 'chat'] });
    },
  });
  const first = card.months[0]?.month ?? '';
  const last = card.months.at(-1)?.month ?? first;
  // Wie in der Mappe: beim Hebel Preis der eingefrorene alte Stückpreis (Baseline)
  const price =
    card.lever === 'price' && card.baseline.price_old
      ? formatMoney(
          { amountCents: Number(card.baseline.price_old), currency: card.currency },
          locale,
        )
      : null;
  return (
    <Card className="flex flex-col gap-3 p-4">
      <p className="text-muted-foreground text-sm">{text.release}</p>
      <h2 className="font-semibold text-row">
        {text.cardTitle(
          card.title,
          text.months(month(first, locale), month(last, locale)),
          formatKilo({ amountCents: card.cents, currency: card.currency }, locale),
          text.types[card.valueType] ?? card.valueType,
        )}
      </h2>
      <RowGroup>
        {card.months.map((entry) => (
          <Row
            key={entry.month}
            title={month(entry.month, locale)}
            {...(entry.planCents !== null && entry.cents < entry.planCents
              ? { detail: text.belowPlan }
              : {})}
            value={euros(entry.cents, card.currency, locale)}
          />
        ))}
        <Row
          title={text.total}
          detail={text.baseline(price, card.frozenAt ? dayMonth(card.frozenAt, locale) : null)}
          value={euros(card.cents, card.currency, locale)}
          valueTone="strong"
          wrap
        />
      </RowGroup>
      <p className="text-muted-foreground text-sm">{text.evidence(card.evidence)}</p>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          loading={release.isPending}
          disabled={later.isPending}
          onClick={() => release.mutate()}
        >
          {text.approve}
        </Button>
        {routerLink({
          href: `/mappe/wert/${card.bookingId}`,
          className: buttonVariants({ variant: 'secondary', size: 'sm' }),
          children: text.openFolder,
        })}
        <Button
          size="sm"
          variant="secondary"
          disabled={release.isPending || later.isPending}
          onClick={() => later.mutate()}
        >
          {text.later}
        </Button>
      </div>
    </Card>
  );
}

export function ChatPreviewPage() {
  const text = useMessages(chatMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  useDocumentTitle(text.chat);
  const query = useQuery({ ...chatChannelQueryOptions(accessToken), enabled: accessToken !== '' });
  const [messages, setMessages] = useState<string[]>([]);
  const view = query.data;
  const off = query.error instanceof ApiError && query.error.status === 403;
  return (
    <main className="flex min-h-svh flex-col gap-3.5 bg-line-soft p-4 shell:p-6">
      <BackLink label={text.back} href="/demo" renderLink={routerLink} />
      <h1 className="font-normal text-muted-strong text-sm">{text.preview(now(locale))}</h1>
      <section
        aria-label={text.chat}
        className="flex flex-1 flex-col overflow-hidden rounded-lg bg-card shadow-card wide:flex-row"
      >
        <div className="flex flex-col gap-2 border-line border-b bg-muted p-4 wide:w-72 wide:flex-none wide:border-r wide:border-b-0">
          <p className="font-semibold text-muted-strong text-sm">{text.chats}</p>
          <RowGroup>
            <Row title={text.brand} current />
          </RowGroup>
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-4 p-5 shell:p-6.5">
          <Logo name={text.brand} />
          {off ? (
            <StatusLine message={text.off} tone="warning" />
          ) : query.isError ? (
            <ErrorState title={text.failed} />
          ) : !view ? (
            <LoadingState label={text.loading} />
          ) : (
            <>
              {view.daily && (
                <Card className="flex flex-col gap-3 p-4">
                  <p className="text-muted-foreground text-sm">
                    {text.from(time(view.daily.at, locale))}
                  </p>
                  <p className="text-pretty">{`${text.greeting} ${view.daily.sentence}`}</p>
                  {routerLink({
                    href: '/heute',
                    className: buttonVariants({
                      variant: 'secondary',
                      size: 'sm',
                      className: 'self-start',
                    }),
                    children: text.openToday,
                  })}
                </Card>
              )}
              {view.releaseOff && <StatusLine message={text.releaseOff} />}
              {view.cards.map((card) => (
                <ValueCard
                  key={card.bookingId}
                  card={card}
                  text={text}
                  locale={locale}
                  onDone={(message) => setMessages((current) => [...current, message])}
                />
              ))}
              {!view.releaseOff && view.cards.length === 0 && messages.length === 0 && (
                <p className="text-muted-foreground text-sm">{text.noCards}</p>
              )}
              {messages.map((message) => (
                <Card key={message} className="p-4">
                  <p className="text-muted-foreground text-sm">{text.release}</p>
                  <p>{message}</p>
                </Card>
              ))}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
