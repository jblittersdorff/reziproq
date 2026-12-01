import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { LoadingState } from '@/components/ui/loading-state';
import { useToken } from '@/features/ratings/use-rating';
import { meetingObjectQueryOptions, presentationSlidesQueryOptions } from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { SlidePreview } from './deck-page';
import { moderationMessages } from './moderation-messages';
import { usePresentationChannel } from './presentation-channel';

// E-K3-28 (K3-e.2): Folienfenster „Reziproq · Folien“. Das ist das Fenster, das in Teams geteilt
// wird: nur die geteilte Fassung des Decks, nichts aus der Moderatoransicht. Die Folie bestimmt die
// Moderatoransicht im selben Browser; beim Öffnen meldet sich das Fenster dort.

export function SlidesWindow({ meetingId }: { meetingId: string }) {
  const text = useMessages(moderationMessages);
  const token = useToken();
  const meeting = useQuery({
    ...meetingObjectQueryOptions(token, meetingId),
    enabled: token !== '',
  });
  const relationshipId = meeting.data?.relationshipId ?? '';
  const slides = useQuery({
    ...presentationSlidesQueryOptions(token, relationshipId, meetingId),
    enabled: token !== '' && relationshipId !== '',
  });
  const [position, setPosition] = useState(1);
  const [ended, setEnded] = useState(false);
  const send = usePresentationChannel(meetingId, (message) => {
    if (message.type === 'folie') {
      setPosition(message.position);
      setEnded(false);
    }
    if (message.type === 'ende') setEnded(true);
  });
  useEffect(() => {
    send({ type: 'hallo' });
  }, [send]);
  useEffect(() => {
    document.title = text.windowTitle;
  }, [text.windowTitle]);
  const deck = slides.data?.deck;
  const slide = deck?.slides.find((entry) => entry.position === position) ?? deck?.slides[0];
  return (
    <main
      id="inhalt"
      data-slot="slides-window"
      className="flex min-h-dvh items-center justify-center bg-stage p-4 text-stage-foreground shell:p-8"
    >
      {/* Jede Seite hat einen Titel (PLT-09); hier nur für Screenreader, geteilt wird die Folie */}
      <h1 className="sr-only">{text.windowTitle}</h1>
      {meeting.isError || slides.isError ? (
        <p className="font-display font-semibold text-xl">{text.failed}</p>
      ) : !slides.data ? (
        <LoadingState label={text.loading} />
      ) : ended ? (
        <p className="font-display font-semibold text-xl">{text.ended}</p>
      ) : slide ? (
        <div className="w-full max-w-7xl">
          <SlidePreview entry={slide} />
        </div>
      ) : (
        <p className="font-display font-semibold text-xl">{text.windowNoDeck}</p>
      )}
    </main>
  );
}
