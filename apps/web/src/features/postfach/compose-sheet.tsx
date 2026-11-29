import type { ComposePurpose } from '@reziproq/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { AiDraft } from '@/components/ui/ai-draft';
import { Button, buttonVariants } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { AkteSheet, sheetHref } from '@/features/akte/akte-sheet';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  ApiError,
  composeDraftQueryOptions,
  composeOptionsQueryOptions,
  sendComposedMail,
} from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { composeMessages } from './compose-messages';

/**
 * K2-d.6b (AK-01, KN-41): Blatt „Schreiben“ über der Akte, ohne Bildvorlage nach den Regeln der
 * Designsprache (Blatt, KI-Entwurf mit Quellen, eine Hauptaktion). An einen Ansprechpartner des
 * Lieferanten; Anlass „Zusagen nachhalten“ oder „Eigene Nachricht“. Reziproq entwirft, ein Mensch
 * passt an und gibt frei; gesendet wird mit Token im Namen der Person (E-K2-15). Danach führt die
 * Seite in den Verlauf zur gesendeten Mail.
 */
export function ComposeSheet({ relationshipId, to }: { relationshipId: string; to?: string }) {
  const text = useMessages(composeMessages);
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const options = useQuery({ ...composeOptionsQueryOptions(accessToken, relationshipId), enabled });
  const name = options.data?.relationship.name ?? '';

  return (
    <AkteSheet relationshipId={relationshipId} title={text.title(name)} subtitle={text.subtitle}>
      {options.isError ? (
        <ErrorState
          title={text.failed}
          action={
            <Button variant="secondary" onClick={() => options.refetch()}>
              {text.retry}
            </Button>
          }
        />
      ) : !options.data ? (
        <LoadingState label={text.loading} />
      ) : options.data.recipients.length === 0 ? (
        <EmptyState
          title={text.noRecipients}
          description={text.noRecipientsDetail(name)}
          action={routerLink({
            href: sheetHref(relationshipId, 'profil', 'privat'),
            className: cn(buttonVariants({ variant: 'secondary' }), 'no-underline'),
            children: text.toProfile,
          })}
        />
      ) : (
        <Composer
          relationshipId={relationshipId}
          {...(to ? { initialTo: to } : {})}
          recipients={options.data.recipients}
          openCommitments={options.data.openCommitments}
          canSend={options.data.canSend}
        />
      )}
    </AkteSheet>
  );
}

function Composer({
  relationshipId,
  initialTo,
  recipients,
  openCommitments,
  canSend,
}: {
  relationshipId: string;
  /** Vorgewählter Empfänger, wenn er unter den Ansprechpartnern ist (K2-d.7b „Doch eine Mail“) */
  initialTo?: string;
  recipients: { name: string; email: string }[];
  openCommitments: number;
  canSend: boolean;
}) {
  const text = useMessages(composeMessages);
  const accessToken = useToken();
  const router = useRouter();
  const preset = recipients.find(
    (recipient) => recipient.email.toLowerCase() === initialTo?.toLowerCase(),
  );
  const [to, setTo] = useState(preset?.email ?? recipients[0]?.email ?? '');
  const [purpose, setPurpose] = useState<ComposePurpose>(openCommitments > 0 ? 'zusagen' : 'frei');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const draft = useQuery({
    ...composeDraftQueryOptions(accessToken, relationshipId, { purpose, to }),
    enabled: accessToken !== '' && to !== '',
  });
  // Ein neuer Anlass oder Empfänger ersetzt den Text durch den neuen Entwurf
  useEffect(() => {
    if (!draft.data) return;
    setSubject(draft.data.subject);
    setBody(draft.data.text);
  }, [draft.data]);

  const send = useMutation({
    mutationFn: () =>
      sendComposedMail(accessToken, relationshipId, {
        to,
        subject: subject.trim(),
        text: body.trim(),
      }),
    onSuccess: (sent) => void router.navigate({ href: sent.href }),
    onError: (error) => {
      const code =
        error instanceof ApiError ? (error.body as { code?: string } | null)?.code : undefined;
      setMessage(code === 'token_fehlt' ? text.tokenFailed : text.sendFailed);
    },
  });

  return (
    <div className="flex flex-col gap-5">
      {message && <StatusLine message={message} tone="warning" />}
      <FormField label={text.to}>
        {(field) => (
          <NativeSelect {...field} value={to} onChange={(event) => setTo(event.target.value)}>
            {recipients.map((recipient) => (
              <option key={recipient.email} value={recipient.email}>
                {`${recipient.name} · ${recipient.email}`}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <SegmentedControl
        label={text.purpose}
        value={purpose}
        onChange={setPurpose}
        options={[
          {
            value: 'zusagen',
            label: text.purposeCommitments(openCommitments),
            disabled: openCommitments === 0,
          },
          { value: 'frei', label: text.purposeFree },
        ]}
      />
      {draft.isError ? (
        <ErrorState
          title={text.draftFailed}
          action={
            <Button variant="secondary" onClick={() => draft.refetch()}>
              {text.retry}
            </Button>
          }
        />
      ) : !draft.data ? (
        <LoadingState label={text.drafting} />
      ) : (
        <AiDraft
          heading={text.heading}
          sourcesLabel={text.sources}
          sources={draft.data.sources.map((source) => ({ key: source.key, label: source.label }))}
          className="gap-4 p-5"
        >
          <div className="flex flex-col gap-4">
            <FormField label={text.subject}>
              {(field) => (
                <Input
                  {...field}
                  value={subject}
                  maxLength={140}
                  onChange={(event) => setSubject(event.target.value)}
                />
              )}
            </FormField>
            <FormField label={text.text}>
              {(field) => (
                <Textarea
                  {...field}
                  rows={12}
                  value={body}
                  maxLength={4000}
                  onChange={(event) => setBody(event.target.value)}
                />
              )}
            </FormField>
          </div>
        </AiDraft>
      )}
      {canSend ? (
        <div className="flex flex-col gap-2">
          <div>
            <Button
              aria-describedby="schreiben-hinweis"
              disabled={!draft.data || !subject.trim() || !body.trim()}
              loading={send.isPending}
              onClick={() => send.mutate()}
            >
              {text.send}
            </Button>
          </div>
          <p id="schreiben-hinweis" className="text-muted-foreground text-sm">
            {subject.trim() ? text.sendHint(to) : text.subjectMissing}
          </p>
        </div>
      ) : (
        <p className="text-muted-foreground text-sm">{text.readOnly}</p>
      )}
    </div>
  );
}
