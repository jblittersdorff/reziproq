import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { TwoWindowsPage } from '@/features/demo/two-windows-page';

// SI-01 (K5-g.2, E-K5-28): Zwei Fenster, Käufer links und Lieferant rechts, je mit eigener
// Demo-Sitzung; nur im Demo-Mandanten (die API der Regie antwortet sonst 404). Ohne die Leiste der
// App, damit beide Fenster Platz haben. `?drehbuch=k8`: die Verhandlung mit Saar im Drehbuch K8
// (DM-01 Schritt 6), sonst „Deal Rheintal“.
export const Route = createFileRoute('/demo/zwei-fenster')({
  validateSearch: z.object({ drehbuch: z.enum(['k8']).optional().catch(undefined) }),
  component: function TwoWindows() {
    const { drehbuch } = Route.useSearch();
    return <TwoWindowsPage script={drehbuch === 'k8' ? 'k8_verhandlung' : 'deal_rheintal'} />;
  },
});
