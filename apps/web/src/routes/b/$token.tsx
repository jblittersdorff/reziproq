import { createFileRoute } from '@tanstack/react-router';
import { ConfirmLinkPage } from '@/features/confirm-links/confirm-link-page';

// BL-01 (K2-d.5b): Bestätigen per Link ohne Konto und ohne Seitenleiste. Der Token im Link ist der
// Schlüssel; Einmalcode und Passkey binden ihn an die Person.
export const Route = createFileRoute('/b/$token')({
  component: function ConfirmLink() {
    const { token } = Route.useParams();
    return <ConfirmLinkPage key={token} token={token} />;
  },
});
