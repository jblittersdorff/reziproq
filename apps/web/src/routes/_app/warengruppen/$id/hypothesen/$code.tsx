import { createFileRoute } from '@tanstack/react-router';
import { HypothesisPage } from '@/features/strategy/hypothesis-page';

// WT-01 (K8-a.3, Vorlage K8-Hypothese): eine Hypothese der geltenden Strategie mit Annahmen
export const Route = createFileRoute('/_app/warengruppen/$id/hypothesen/$code')({
  component: function Hypothesis() {
    const { id, code } = Route.useParams();
    return <HypothesisPage key={`${id}-${code}`} groupId={id} code={code} />;
  },
});
