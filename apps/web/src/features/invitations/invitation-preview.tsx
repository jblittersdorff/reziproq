import type { InvitationPreview } from '@reziproq/shared';
import { shortDate } from '@/features/start/next-action';
import { useLocale, useMessages } from '@/lib/i18n';
import { invitationMessages } from './invitation-messages';

// AK-01 (K2-f.4, T2-I24): Einladung mit Rolle, Ablauf des Links und der Mail, wie sie hinausgeht; in
// der Karte von Kurz prüfen und im Profil-Blatt.

export function InvitationPreviewDetails({ invitation }: { invitation: InvitationPreview }) {
  const text = useMessages(invitationMessages);
  const { locale } = useLocale();
  const block = 'flex flex-col gap-1 rounded-md bg-paper px-4.5 py-3.5';
  const heading = 'font-semibold text-muted-strong text-sm';
  return (
    <div data-slot="invitation-preview" className="flex flex-col gap-2.5 text-base leading-relaxed">
      <div className="grid gap-2.5 wide:grid-cols-2">
        <div className={block}>
          <p className={heading}>{text.role}</p>
          <p>
            {text.roleText(text.roles[invitation.teamRole], invitation.function)} · {text.roleHint}
          </p>
        </div>
        <div className={block}>
          <p className={heading}>{text.validity}</p>
          <p>{text.validUntil(shortDate(locale, invitation.validUntil))}</p>
        </div>
      </div>
      <div className={block}>
        <p className={heading}>{text.mail}</p>
        <p className="break-words font-semibold text-ink">{invitation.mail.subject}</p>
        <p className="whitespace-pre-line break-words text-muted-strong">{invitation.mail.text}</p>
      </div>
    </div>
  );
}
