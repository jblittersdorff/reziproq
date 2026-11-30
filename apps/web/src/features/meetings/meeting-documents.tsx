import type { MeetingDocument } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FileButton } from '@/components/ui/file-button';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { Row, RowGroup } from '@/components/ui/row-group';
import { VisibilityBadge } from '@/components/ui/visibility-badge';
import { useToken } from '@/features/ratings/use-rating';
import {
  ApiError,
  assignMeetingDocument,
  meetingDocumentsQueryOptions,
  uploadMeetingDocument,
} from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { prepareMessages } from './prepare-messages';

// KI-18 schlank (K3-d.1, E-K3-23, DK-01 Schritt 2): Unterlagen zum Termin in der rechten Spalte von
// Vorbereiten, nach Regeln (die Vorlage Termin-Briefing hat keinen Block dafür; J-Deck zeigt Uploads
// erst mit dem Deck in K3-d.3). Je Datei privat oder geteilt, Art und Seiten, der Punkt, dem
// Reziproq sie zugeordnet hat, und ersetzte Schriften als Text; umhängen über die Auswahl.

const accept =
  '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function MeetingDocuments({
  relationshipId,
  meetingId,
  side = 'buyer',
  customer,
}: {
  relationshipId: string;
  meetingId: string;
  /** supplier: Terminseite des Lieferanten (E-K3-26), nur Geteiltes, ohne Umhängen */
  side?: 'buyer' | 'supplier';
  /** Name des Kunden für den Hinweis beim Lieferanten */
  customer?: string;
}) {
  const text = useMessages(prepareMessages).documents;
  const accessToken = useToken();
  const client = useQueryClient();
  const hintId = useId();
  const options = meetingDocumentsQueryOptions(accessToken, relationshipId, meetingId, side);
  const query = useQuery({ ...options, enabled: accessToken !== '' });
  const [error, setError] = useState<string | null>(null);
  const onError = (failure: unknown) => {
    const code =
      failure instanceof ApiError
        ? (failure.body as { code?: string } | undefined)?.code
        : undefined;
    setError(text.errors[code ?? ''] ?? text.errors.other ?? '');
  };
  const upload = useMutation({
    mutationFn: (file: File) =>
      uploadMeetingDocument(accessToken, relationshipId, meetingId, file, side),
    onMutate: () => setError(null),
    onSuccess: (state) => client.setQueryData(options.queryKey, state),
    onError,
  });
  const assign = useMutation({
    mutationFn: (input: { documentId: string; agendaItemId: string | null }) =>
      assignMeetingDocument(accessToken, relationshipId, meetingId, input.documentId, {
        agendaItemId: input.agendaItemId,
      }),
    onMutate: () => setError(null),
    onSuccess: (state) => client.setQueryData(options.queryKey, state),
    onError,
  });

  // Laden und Fehler in derselben Gruppe, damit die Gruppe beim Wechsel stehen bleibt
  if (query.isPending || query.isError) {
    return (
      <div data-slot="meeting-documents" className="flex flex-col gap-2">
        <RowGroup label={text.title}>
          {query.isPending ? (
            <div className="px-3.5 py-4">
              <LoadingState label={text.loading} />
            </div>
          ) : (
            <div role="alert" className="flex flex-wrap items-center gap-3 px-3.5 py-3">
              <span className="text-detail text-muted-strong">{text.failed}</span>
              <Button variant="secondary" size="sm" onClick={() => void query.refetch()}>
                {text.retry}
              </Button>
            </div>
          )}
        </RowGroup>
      </div>
    );
  }
  const state = query.data;
  const detail = (document: MeetingDocument) =>
    [
      text.kind[document.kind],
      text.pages(document.kind, document.shownPages, document.pages),
      document.status === 'unreadable' ? text.unreadable : null,
      document.agendaPosition
        ? `${text.point(document.agendaPosition)}${
            document.assignedBy === 'reziproq' ? ` · ${text.byReziproq}` : ''
          }`
        : text.unassigned,
      document.fontPages.length > 0 ? text.fonts(document.fontPages) : null,
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <div data-slot="meeting-documents" className="flex flex-col gap-2">
      <RowGroup
        label={text.title}
        action={
          state.canUpload && (
            <FileButton
              label={text.upload}
              size="sm"
              accept={accept}
              describedBy={hintId}
              loading={upload.isPending}
              onFile={(file) => upload.mutate(file)}
            />
          )
        }
      >
        {state.documents.length === 0 ? (
          <Row title={text.empty} detail={text.emptyDetail} wrap />
        ) : (
          state.documents.map((document) => (
            <Row
              key={document.id}
              lead={
                <VisibilityBadge
                  visibility={document.shared ? 'shared' : 'internal'}
                  label={document.shared ? text.shared : text.private}
                />
              }
              title={document.title}
              detail={detail(document)}
              wrap
              {...(state.canUpload && side === 'buyer'
                ? {
                    control: (
                      <NativeSelect
                        aria-label={text.assignLabel(document.title)}
                        value={document.agendaItemId ?? ''}
                        disabled={assign.isPending}
                        onChange={(event) =>
                          assign.mutate({
                            documentId: document.id,
                            agendaItemId: event.target.value || null,
                          })
                        }
                      >
                        <option value="">{text.noPoint}</option>
                        {state.agenda.map((item) => (
                          <option key={item.id} value={item.id}>
                            {text.option(item.position, item.title)}
                          </option>
                        ))}
                      </NativeSelect>
                    ),
                  }
                : {})}
            />
          ))
        )}
      </RowGroup>
      {state.canUpload && (
        <p id={hintId} className="px-1 text-detail text-muted-foreground">
          {side === 'supplier' ? text.supplierHint(customer ?? '') : text.hint}
        </p>
      )}
      {error && (
        <p role="alert" className="px-1 text-destructive text-sm">
          {error}
        </p>
      )}
    </div>
  );
}
