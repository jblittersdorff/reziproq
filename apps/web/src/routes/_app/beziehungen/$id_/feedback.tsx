import { surveyDimensions } from '@reziproq/shared';
import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';
import { FeedbackObjectPage } from '@/features/feedback/feedback-object-page';

// AK-01 (K2-f.1, Vorlage K2-Feedback): Feedback als Objekt der Beziehung. Eigene Seite, nicht als
// Blatt über der Akte (`$id_` löst sie aus der Akte); `?welle=` zeigt eine frühere Welle, `?thema=`
// ein anderes Thema im Spiegel.
const searchSchema = z.object({
  welle: z.uuid().optional().catch(undefined),
  thema: z.enum(surveyDimensions).optional().catch(undefined),
});

export const Route = createFileRoute('/_app/beziehungen/$id_/feedback')({
  validateSearch: searchSchema,
  component: function Feedback() {
    const { id } = Route.useParams();
    const { welle, thema } = Route.useSearch();
    return <FeedbackObjectPage key={id} relationshipId={id} welle={welle} thema={thema} />;
  },
});
