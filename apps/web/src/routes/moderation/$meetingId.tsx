import { createFileRoute } from '@tanstack/react-router';
import { RequireLogin } from '@/features/auth/require-login';
import { ModerationPage } from '@/features/meetings/moderation-page';

// PR-01 (K3-e.2, Vorlage J-Moderation): Präsentationsmodus im Vollbild, ohne Seitenleiste
export const Route = createFileRoute('/moderation/$meetingId')({
  component: Moderation,
});

function Moderation() {
  const { meetingId } = Route.useParams();
  return (
    <RequireLogin>
      <ModerationPage meetingId={meetingId} />
    </RequireLogin>
  );
}
