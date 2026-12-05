import { createFileRoute } from '@tanstack/react-router';
import { ChatPreviewPage } from '@/features/channels/chat-preview-page';

// KA-01 Chat (K7-d, Vorlage K7-Teams): Vorschau des Chatprogramms mit Tageslage und Freigabe-Karte,
// für die Regie ohne Verbindung zu einem Chatprogramm (DM-01 Drehbuch K7, Schritt 2)
export const Route = createFileRoute('/demo/chat')({
  component: ChatPreviewPage,
});
