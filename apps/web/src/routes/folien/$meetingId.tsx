import { createFileRoute } from '@tanstack/react-router';
import { RequireLogin } from '@/features/auth/require-login';
import { SlidesWindow } from '@/features/meetings/slides-window';

// E-K3-28 (K3-e.2): Folienfenster „Reziproq · Folien“ für den geteilten Bildschirm
export const Route = createFileRoute('/folien/$meetingId')({
  component: Slides,
});

function Slides() {
  const { meetingId } = Route.useParams();
  return (
    <RequireLogin>
      <SlidesWindow meetingId={meetingId} />
    </RequireLogin>
  );
}
