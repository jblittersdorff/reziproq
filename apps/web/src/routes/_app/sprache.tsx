import { createFileRoute } from '@tanstack/react-router';
import { VoicePage } from '@/features/channels/voice-page';

// KA-01 Sprache (K7-e, Vorlage K7-Sprache-Mobil): Halten zum Sprechen; zuerst nur mobil (E-K7-3),
// tippen geht überall
export const Route = createFileRoute('/_app/sprache')({
  component: VoicePage,
});
