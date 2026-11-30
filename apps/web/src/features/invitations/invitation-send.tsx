import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AiDraft } from '@/components/ui/ai-draft';
import { NextCard } from '@/components/ui/next-card';
import { StatusLine } from '@/components/ui/status-line';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { shortDate } from '@/features/start/next-action';
import { invitationsQueryOptions, sendInvitation } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { invitationMessages } from './invitation-messages';
import { InvitationPreviewDetails } from './invitation-preview';

/**
 * Profil-Blatt (K2-f.4, E-K2-48, nach Regeln, die Vorlage K2-Profil hat diesen Stand nicht): eine in
 * Kurz prüfen übernommene Einladung als Hauptaktion „Einladung an <Person> senden“. „Senden“ holt den
 * Token im Hintergrund; erst dann geht die Mail hinaus. Darunter die Einladung, wie sie hinausgeht.
 */
export function InvitationSend({
  relationshipId,
  onSent,
}: {
  relationshipId: string;
  onSent: (message: string) => void;
}) {
  const text = useMessages(invitationMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  const client = useQueryClient();
  const list = useQuery({
    ...invitationsQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const first = list.data?.canInvite ? list.data.ready[0] : undefined;
  const send = useMutation({
    mutationFn: (draftId: string) => sendInvitation(accessToken, relationshipId, draftId),
    onSuccess: async (data) => {
      if (first) onSent(text.sent(first.name));
      client.setQueryData(invitationsQueryOptions(accessToken, relationshipId).queryKey, data);
      // Heute verliert „Einladung an <Person> senden“
      await client.invalidateQueries();
    },
  });
  if (!first) return null;
  const role = text.roleText(text.roles[first.teamRole], first.function);
  return (
    <div className="flex flex-col gap-2.5">
      <NextCard
        headingAs="h3"
        kicker={text.nextKicker}
        title={text.nextTitle(first.name)}
        text={text.nextText(role, shortDate(locale, first.validUntil))}
        action={{
          label: text.send,
          onClick: () => send.mutate(first.draftId),
          loading: send.isPending,
        }}
        renderLink={routerLink}
      />
      {send.isError && <StatusLine message={text.sendFailed} tone="warning" />}
      <AiDraft
        heading={text.readyHeading(first.name)}
        sourcesLabel={text.sources}
        sources={[]}
        confirmed
      >
        <InvitationPreviewDetails invitation={first} />
      </AiDraft>
    </div>
  );
}
