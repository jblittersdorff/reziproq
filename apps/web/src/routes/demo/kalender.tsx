import { createFileRoute } from '@tanstack/react-router';
import { CalendarPreviewPage } from '@/features/channels/calendar-preview-page';

// KA-01 Kalender (K7-c, Vorlage K7-Kalender): Vorschau des Kalenders mit dem Abschnitt „Briefing von
// Reziproq“, für die Regie ohne Verbindung zu einem Kalender (DM-01 Drehbuch K7, Schritt 3)
export const Route = createFileRoute('/demo/kalender')({
  component: CalendarPreviewPage,
});
