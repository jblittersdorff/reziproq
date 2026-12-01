import { createFileRoute } from '@tanstack/react-router';
import { ValueSettingsPage } from '@/features/settings/value-settings-page';

// WK-01 (K4-c.6, E-K4-12, E-K4-19): Jahresziel und Empfänger Controlling
export const Route = createFileRoute('/_app/einstellungen/wert')({
  component: ValueSettingsPage,
});
