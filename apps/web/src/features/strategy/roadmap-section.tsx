import type { RoadmapRequest } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { useToken } from '@/features/ratings/use-rating';
import {
  ApiError,
  prepareRoadmap,
  releaseRoadmap,
  roadmapListQueryOptions,
  roadmapToken,
} from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { roadmapMessages } from './roadmap-messages';

// WZ-01 (K8-b.3, E-K8-13, T8-16), nach Regeln (keine Vorlage): Roadmaps der Lieferanten in Teil 2.
// Reziproq legt den Text als Entwurf an; ein Mensch prüft ihn im Blatt und gibt ihn mit Token frei,
// erst dann geht der Link hinaus. Beantwortete Roadmaps stehen als Quelle mit Datum.

type Text = (typeof roadmapMessages)['de'];
const germanDay = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

function ReleaseSheet({
  request,
  groupId,
  text,
  onClose,
  onDone,
}: {
  request: RoadmapRequest;
  groupId: string;
  text: Text;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const accessToken = useToken();
  const client = useQueryClient();
  const [question, setQuestion] = useState(request.question);
  const [dueOn, setDueOn] = useState(request.dueOn);
  const [message, setMessage] = useState<string | null>(null);
  const release = useMutation({
    mutationFn: async () => {
      const { confirm } = await roadmapToken(accessToken, groupId, request.id);
      return releaseRoadmap(accessToken, groupId, request.id, {
        token: confirm,
        question,
        fields: request.fields,
        dueOn,
      });
    },
    onSuccess: (list) => {
      client.setQueryData(roadmapListQueryOptions(accessToken, groupId).queryKey, list);
      onDone(text.sent);
    },
    onError: (error) => {
      const body =
        error instanceof ApiError ? (error.body as { code?: string; leaks?: string[] }) : null;
      setMessage(
        body?.code === 'interna_im_text'
          ? text.leaks((body.leaks ?? []).join(', '))
          : body?.code === 'keine_person'
            ? text.noPerson
            : text.failed,
      );
    },
  });
  return (
    <Sheet
      open
      onClose={onClose}
      closeLabel={text.close}
      title={text.sheetTitle(request.supplier)}
      subtitle={text.sheetSubtitle}
    >
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          release.mutate();
        }}
      >
        <p className="text-muted-foreground text-sm">{text.to(request.personName)}</p>
        <FormField label={text.questionLabel}>
          {(props) => (
            <Textarea
              {...props}
              value={question}
              rows={6}
              maxLength={1000}
              onChange={(event) => setQuestion(event.target.value)}
            />
          )}
        </FormField>
        <RowGroup label={text.fieldsLabel}>
          {request.fields.map((field) => (
            <Row
              key={field.key}
              title={field.label}
              {...(field.unit ? { value: field.unit } : {})}
            />
          ))}
        </RowGroup>
        <FormField label={text.dueLabel}>
          {(props) => (
            <Input
              {...props}
              type="date"
              value={dueOn}
              onChange={(event) => setDueOn(event.target.value)}
            />
          )}
        </FormField>
        <PrivateNote title={text.guardrailTitle} chip={text.guardrailChip}>
          {text.guardrail}
        </PrivateNote>
        {message && <StatusLine message={message} tone="warning" />}
        <Button type="submit" className="self-start" loading={release.isPending}>
          {text.release}
        </Button>
      </form>
    </Sheet>
  );
}

export function RoadmapSection({ groupId }: { groupId: string }) {
  const text = useMessages(roadmapMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const query = useQuery({
    ...roadmapListQueryOptions(accessToken, groupId),
    enabled: accessToken !== '',
  });
  const [open, setOpen] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const prepare = useMutation({
    mutationFn: (relationshipId: string) => prepareRoadmap(accessToken, groupId, relationshipId),
    onSuccess: (list) => {
      client.setQueryData(roadmapListQueryOptions(accessToken, groupId).queryKey, list);
      setStatus(text.prepared);
    },
    onError: () => setStatus(text.failed),
  });
  const list = query.data;
  if (!list || (list.requests.length === 0 && (!list.canRequest || list.candidates.length === 0))) {
    return null;
  }
  const shown = list.requests.find((request) => request.id === open) ?? null;
  return (
    <div className="flex flex-col gap-2">
      {status && <StatusLine message={status} onHidden={() => setStatus(null)} />}
      <RowGroup
        label={text.heading}
        level={3}
        intro={<p className="px-1 text-muted-foreground text-sm">{text.intro}</p>}
      >
        {list.requests.map((request) => (
          <Row
            key={request.id}
            title={request.supplier}
            detail={
              request.status === 'beantwortet' && request.answeredAt
                ? [
                    text.answeredDetail(germanDay(request.answeredAt)),
                    ...request.fields.flatMap((field) =>
                      request.answer?.[field.key]
                        ? [`${field.label}: ${request.answer[field.key]}`]
                        : [],
                    ),
                  ].join(' · ')
                : request.status === 'entwurf'
                  ? text.draftDetail
                  : text.askedDetail(request.personName, germanDay(request.dueOn))
            }
            wrap
            control={
              request.status === 'entwurf' && list.canRequest ? (
                <Button size="sm" variant="secondary" onClick={() => setOpen(request.id)}>
                  {text.review}
                </Button>
              ) : (
                <Badge variant={request.status === 'beantwortet' ? 'success' : 'neutral'}>
                  {text.statuses[request.status]}
                </Badge>
              )
            }
          />
        ))}
        {list.canRequest &&
          list.candidates.map((candidate) => (
            <Row
              key={candidate.relationshipId}
              title={candidate.supplier}
              detail={text.candidateDetail(candidate.contact)}
              control={
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={text.requestLabel(candidate.supplier)}
                  disabled={prepare.isPending}
                  onClick={() => prepare.mutate(candidate.relationshipId)}
                >
                  {text.request}
                </Button>
              }
            />
          ))}
      </RowGroup>
      {shown && (
        <ReleaseSheet
          request={shown}
          groupId={groupId}
          text={text}
          onClose={() => setOpen(null)}
          onDone={(message) => {
            setOpen(null);
            setStatus(message);
          }}
        />
      )}
    </div>
  );
}
