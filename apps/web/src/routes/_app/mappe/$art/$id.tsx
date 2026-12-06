import { createFileRoute } from '@tanstack/react-router';
import { AutonomyPage } from '@/features/agents/autonomy-page';
import { DealFolderPage } from '@/features/deals/deal-folder-page';
import { MandateProposalPage } from '@/features/mandates/mandate-proposal-page';
import { MailDraftPage } from '@/features/postfach/mail-draft-page';
import { SegmentMappePage } from '@/features/relationships/segment-mappe-page';
import { ReviewPackPage } from '@/features/strategy/review-pack-page';
import { ShareFolderPage } from '@/features/strategy/share-folder-page';
import { SourcingFolderPage } from '@/features/strategy/sourcing-folder-page';
import { StrategyFolderPage } from '@/features/strategy/strategy-folder-page';
import { MapPage } from '@/features/today/map-page';
import { ValueFolderPage } from '@/features/value/folder-page';
import { PotentialFolderPage } from '@/features/value/potential-folder-page';

// HE-01 Fokus-Mappe (K1-e.4); die Art im Pfad nennt, worum es geht (z. B. freigabe, hinweis).
// PO-01 (K2-d.3b): Zusagen aus einer Mail haben eine eigene Seite zum Entwurf (/mappe/mail/<Entwurf>)
// BZ-01 (K2-e.3b): Segment-Mappe einer Beziehung (/mappe/segment/<Beziehung>)
export const Route = createFileRoute('/_app/mappe/$art/$id')({
  component: function FocusFolder() {
    const { art, id } = Route.useParams();
    if (art === 'mail') return <MailDraftPage key={id} draftId={id} />;
    if (art === 'segment') return <SegmentMappePage key={id} relationshipId={id} />;
    // WK-01 (K4-c.3): Mappe „Wirkung freigeben“ je Buchung des ersten Monats
    if (art === 'wert') return <ValueFolderPage key={id} id={id} />;
    // WK-01 (K4-d.4): Mappe „Wertpotenzial fürs JBP“ je Potenzial des Wertfinders
    if (art === 'potenzial') return <PotentialFolderPage key={id} id={id} />;
    // DL-01 (K5-d.3): Mappe „<Lieferant> Deal entscheiden“ je Deal
    if (art === 'deal') return <DealFolderPage key={id} dealId={id} />;
    // AU-01 (K5-f.2): Mappe „Mehr Spielraum für …?“ je Angebot
    if (art === 'autonomie') return <AutonomyPage key={id} id={id} />;
    // ST-01 (K6-c.2): Mappe „Strategie freigeben“ je Version
    if (art === 'strategie') return <StrategyFolderPage key={id} versionId={id} />;
    // MV-01 (K6-d.2): Mappe „Mandat <Lieferant> an die Strategie anpassen“ je Vorschlag
    if (art === 'mandat') return <MandateProposalPage key={id} id={id} />;
    // SZ-01 (K8-c.2): Mappe „Anteile anpassen“ je Lauf des Anteile-Rechners
    if (art === 'anteile') return <ShareFolderPage key={id} runId={id} />;
    // VG-01 (K8-d.3): Mappe „<Familie> vergeben“ je Vergabe
    if (art === 'vergabe') return <SourcingFolderPage key={id} eventId={id} />;
    // RV-01 (K8-f): Mappe „Review <Warengruppe> <Quartal> vorbereiten“
    if (art === 'review') return <ReviewPackPage key={id} id={id} />;
    return <MapPage id={id} />;
  },
});
