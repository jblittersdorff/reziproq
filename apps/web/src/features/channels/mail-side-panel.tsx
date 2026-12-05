import { useQuery } from '@tanstack/react-query';
import { Badge } from '@/components/ui/badge';
import { Logo } from '@/components/ui/brand-mark';
import { buttonVariants } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import type { RenderLink } from '@/components/ui/nav-link';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { OfferCheckCard } from '@/features/postfach/offer-check-card';
import { useToken } from '@/features/ratings/use-rating';
import { ApiError, mailChannelQueryOptions } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { mailChannelMessages } from './mail-channel-messages';

// KA-01 Mail (K7-b.2), nach Vorlage K7-Mail: Seitenbereich im Mailprogramm. Zuordnung, „Geprüft von
// Reziproq“, vorbereitete Schritte (Zusage erfüllt, Antwort als Entwurf), Antwort prüfen und Akte
// öffnen. Der Kanal sendet nichts im Namen der Organisation; was bindet, geht nur in Reziproq.

/** Im Add-in öffnen Links Reziproq in einem neuen Fenster, in der Vorschau in derselben App */
export const externalLink: RenderLink = ({ href, children, ...props }) => (
  <a href={href} target="_blank" rel="noreferrer" {...props}>
    {children}
  </a>
);

export function MailSidePanel({
  mailId,
  renderLink = externalLink,
}: {
  mailId: string;
  renderLink?: RenderLink;
}) {
  const text = useMessages(mailChannelMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const me = useMe();
  const query = useQuery({
    ...mailChannelQueryOptions(accessToken, mailId),
    enabled: accessToken !== '',
  });
  const view = query.data;
  const header = (
    <div className="flex items-center gap-2">
      <Logo name={text.brand} />
      {me.data && (
        <span className="ml-auto text-muted-foreground text-sm">{me.data.firstName}</span>
      )}
    </div>
  );
  if (query.isError) {
    const off = query.error instanceof ApiError && query.error.status === 403;
    return (
      <div className="flex flex-col gap-3.5">
        {header}
        {off ? (
          <StatusLine message={text.off} tone="warning" />
        ) : (
          <ErrorState title={text.failed} />
        )}
      </div>
    );
  }
  if (!view) {
    return (
      <div className="flex flex-col gap-3.5">
        {header}
        <LoadingState label={text.loading} />
      </div>
    );
  }
  const month = (period: string) =>
    new Intl.DateTimeFormat(localeTags[locale], { month: 'long', timeZone: 'UTC' }).format(
      new Date(`${period}T12:00:00Z`),
    );
  const prepared = [view.fulfilled, view.reply].filter(Boolean).length;
  const akte = `/beziehungen/${view.relationship.id}`;
  const draft = view.reply ? `/mappe/mail/${view.reply.draftId}` : null;
  return (
    <div className="flex flex-col gap-3.5">
      {header}
      <RowGroup>
        <Row
          lead={<Monogram name={view.relationship.name} />}
          title={view.relationship.name}
          detail={view.assignedBy === 'reziproq' ? text.assigned : text.assignedByYou}
          value={<Badge variant="success">{text.done}</Badge>}
          href={akte}
          renderLink={renderLink}
          wrap
        />
      </RowGroup>
      {view.offer && <OfferCheckCard offer={view.offer} />}
      {prepared > 0 && (
        <RowGroup label={text.prepared(prepared)} level={3}>
          {view.fulfilled && (
            <Row
              title={text.fulfilled(
                view.fulfilled.title.split(',')[0] ?? view.fulfilled.title,
                dayMonth(view.fulfilled.dueOn, locale),
              )}
              detail={view.fulfilled.booked ? text.fulfilledBooked : text.fulfilledOpen}
              value={
                <Badge variant={view.fulfilled.booked ? 'shared' : 'neutral'}>
                  {view.fulfilled.booked ? text.doIt : text.suggestion}
                </Badge>
              }
              wrap
            />
          )}
          {view.reply && draft && (
            <Row
              title={text.reply(view.reply.to)}
              detail={
                view.reply.onBase && view.offer
                  ? text.replyOnBase(month(view.offer.agreedBase))
                  : text.replyDraft
              }
              value={<Badge variant="shared">{text.draft}</Badge>}
              href={draft}
              renderLink={renderLink}
              wrap
            />
          )}
        </RowGroup>
      )}
      <div className="flex flex-wrap gap-2">
        {draft &&
          renderLink({
            href: draft,
            className: buttonVariants({ size: 'sm' }),
            children: text.checkReply,
          })}
        {renderLink({
          href: akte,
          className: buttonVariants({ variant: 'secondary', size: 'sm' }),
          children: text.openFile,
        })}
      </div>
      <p className="text-muted-foreground text-sm">
        {text.never(me.data?.organization?.name ?? '')}
      </p>
    </div>
  );
}
