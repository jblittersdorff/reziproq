import { createFileRoute } from '@tanstack/react-router';
import { MailPreviewPage } from '@/features/channels/mail-preview-page';

// KA-01 Mail (K7-b.2, Vorlage K7-Mail): Vorschau des Mailprogramms mit dem Seitenbereich von
// Reziproq, für die Regie ohne Verbindung zu einem Mailprogramm (DM-01 Drehbuch K7). Ohne die
// Leiste der App, wie die Vorlage.
export const Route = createFileRoute('/demo/mail')({
  component: MailPreviewPage,
});
