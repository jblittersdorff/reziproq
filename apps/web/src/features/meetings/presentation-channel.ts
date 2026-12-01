import { useNavigate } from '@tanstack/react-router';
import { useCallback, useEffect, useRef } from 'react';

// E-K3-28 (K3-e.2): Moderatoransicht und Folienfenster sprechen im selben Browser über einen
// BroadcastChannel je Termin, ohne Server. Das Folienfenster meldet sich beim Öffnen; die
// Moderatoransicht antwortet mit der Folie, die gerade dran ist, und schickt jede neue.

export type PresentationMessage =
  | { type: 'hallo' }
  | { type: 'folie'; position: number }
  | { type: 'ende' };

export const slidesWindowName = 'reziproq-folien';

export function slidesHref(meetingId: string) {
  return `/folien/${meetingId}`;
}

/** Öffnet das Folienfenster (nur aus einem Klick heraus, sonst blockt der Browser) */
export function openSlidesWindow(meetingId: string): boolean {
  const opened = window.open(
    slidesHref(meetingId),
    slidesWindowName,
    'popup,width=1280,height=800',
  );
  return opened !== null;
}

/** Kanal je Termin; `onMessage` bekommt jede Nachricht des anderen Fensters */
export function usePresentationChannel(
  meetingId: string,
  onMessage: (message: PresentationMessage) => void,
) {
  const channel = useRef<BroadcastChannel | null>(null);
  const handler = useRef(onMessage);
  handler.current = onMessage;
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const created = new BroadcastChannel(`reziproq-praesentation:${meetingId}`);
    created.onmessage = (event: MessageEvent<PresentationMessage>) => handler.current(event.data);
    channel.current = created;
    return () => {
      created.close();
      channel.current = null;
    };
  }, [meetingId]);
  return useCallback((message: PresentationMessage) => channel.current?.postMessage(message), []);
}

/** „Präsentation starten“: Folienfenster öffnen (aus dem Klick heraus), dann die Moderatoransicht */
export function useStartPresentation() {
  const navigate = useNavigate();
  return (meetingId: string) => {
    openSlidesWindow(meetingId);
    void navigate({ to: '/moderation/$meetingId', params: { meetingId } });
  };
}
