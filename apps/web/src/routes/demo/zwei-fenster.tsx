import { createFileRoute } from '@tanstack/react-router';
import { TwoWindowsPage } from '@/features/demo/two-windows-page';

// SI-01 (K5-g.2, E-K5-28): Zwei Fenster, Käufer links und Lieferant rechts, je mit eigener
// Demo-Sitzung; nur im Demo-Mandanten (die API der Regie antwortet sonst 404). Ohne die Leiste der
// App, damit beide Fenster Platz haben.
export const Route = createFileRoute('/demo/zwei-fenster')({
  component: TwoWindowsPage,
});
