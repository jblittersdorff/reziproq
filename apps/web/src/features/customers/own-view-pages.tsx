import type { AccountObjective, AccountPlan } from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type FormEvent, type ReactNode, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { ErrorState } from '@/components/ui/error-state';
import { FormActions, FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { VisibilityBadge } from '@/components/ui/visibility-badge';
import { useToken } from '@/features/ratings/use-rating';
import { PageHeader } from '@/features/shell/page-header';
import {
  accountPlanQueryOptions,
  saveAccountObjective,
  saveAccountSummary,
  saveAccountView,
} from '@/lib/api';
import { appNow } from '@/lib/clock';
import { flash } from '@/lib/flash';
import { useT } from '@/lib/i18n';
import { CustomerFrame } from './customer-frame';

// LIF-03: Eigene Sicht des Lieferanten auf einen Kunden, nur für die Lieferantenseite. Jede Seite
// trägt das Kennzeichen „Nur für Sie sichtbar“. LP-01 (K5-b.2): Die Übersicht steht in der Akte unter
// Nur für dich; hier bleiben die Seiten zum Bearbeiten.

// LP-01 (K5-b.2): Die Übersicht steht in der Akte unter Nur für dich; nach dem Speichern und beim
// Abbrechen geht es dorthin zurück.
const backToAkte = (relationshipId: string) =>
  ({
    to: '/kunden/$id',
    params: { id: relationshipId },
    search: { sicht: 'privat' },
    hash: 'eigene-sicht',
  }) as const;

function OnlyYou() {
  const text = useT().ownView;
  return (
    <div className="flex flex-wrap items-center gap-3" data-slot="only-you">
      <VisibilityBadge visibility="internal" label={text.onlyYou} />
      <span className="text-muted-foreground text-sm">{text.onlyYouHint}</span>
    </div>
  );
}

function usePlan(relationshipId: string) {
  const accessToken = useToken();
  const query = useQuery({
    ...accountPlanQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  return { query, accessToken };
}

function Frame({
  relationshipId,
  title,
  purpose,
  sub,
  children,
}: {
  relationshipId: string;
  title: string;
  purpose: string;
  sub?: boolean;
  children: ReactNode;
}) {
  const text = useT().ownView;
  // Der Bereich „Eigene Sicht“ steht schon im Pfad; Unterseiten hängen nur ihren Titel an.
  return (
    <CustomerFrame relationshipId={relationshipId} area="own" current={sub ? title : text.title}>
      <PageHeader title={title} purpose={purpose} />
      <OnlyYou />
      {children}
    </CustomerFrame>
  );
}

function useSaved(relationshipId: string) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const text = useT().ownView;
  return async (next: AccountPlan) => {
    queryClient.setQueryData(['eigene-sicht', relationshipId], next);
    flash.set(text.saved);
    await navigate(backToAkte(relationshipId));
  };
}

function Loader({
  relationshipId,
  children,
}: {
  relationshipId: string;
  children: (data: AccountPlan, accessToken: string) => ReactNode;
}) {
  const text = useT().ownView;
  const { query, accessToken } = usePlan(relationshipId);
  if (query.isError) return <ErrorState title={text.failed} />;
  if (!query.data) return <LoadingState label={text.loading} />;
  if (!query.data.canEdit) {
    return (
      <p role="status" className="rounded-lg bg-card px-4 py-3 text-muted-foreground">
        {text.readOnly}
      </p>
    );
  }
  return <>{children(query.data, accessToken)}</>;
}

export function OwnSummaryPage({ relationshipId }: { relationshipId: string }) {
  const text = useT().ownView;
  return (
    <Frame relationshipId={relationshipId} title={text.editSummary} purpose={text.purpose} sub>
      <Loader relationshipId={relationshipId}>
        {(data, accessToken) => (
          <TextForm
            relationshipId={relationshipId}
            label={text.summary}
            initial={data.plan?.summary ?? ''}
            onSave={(value) =>
              saveAccountSummary(accessToken, relationshipId, { summary: value || null })
            }
          />
        )}
      </Loader>
    </Frame>
  );
}

function TextForm({
  relationshipId,
  label,
  initial,
  onSave,
  extra,
}: {
  relationshipId: string;
  label: string;
  initial: string;
  onSave: (value: string) => Promise<AccountPlan>;
  extra?: ReactNode;
}) {
  const text = useT().ownView;
  const navigate = useNavigate();
  const saved = useSaved(relationshipId);
  const [value, setValue] = useState(initial);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setFailed(false);
    try {
      await saved(await onSave(value.trim()));
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex max-w-2xl flex-col gap-6"
    >
      <FormField label={label}>
        {(field) => (
          <Textarea
            {...field}
            rows={6}
            maxLength={4000}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </FormField>
      {extra}
      {failed && (
        <p role="alert" className="text-destructive">
          {text.saveFailed}
        </p>
      )}
      <FormActions>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void navigate(backToAkte(relationshipId))}
        >
          {text.cancel}
        </Button>
        <Button type="submit" loading={saving}>
          {text.save}
        </Button>
      </FormActions>
    </form>
  );
}

export function OwnViewEditPage({ relationshipId }: { relationshipId: string }) {
  const text = useT().ownView;
  return (
    <Frame relationshipId={relationshipId} title={text.editView} purpose={text.purpose} sub>
      <Loader relationshipId={relationshipId}>
        {(data, accessToken) => (
          <ViewForm relationshipId={relationshipId} data={data} accessToken={accessToken} />
        )}
      </Loader>
    </Frame>
  );
}

function ViewForm({
  relationshipId,
  data,
  accessToken,
}: {
  relationshipId: string;
  data: AccountPlan;
  accessToken: string;
}) {
  const text = useT().ownView;
  const [importance, setImportance] = useState(String(data.plan?.importance ?? ''));
  return (
    <TextForm
      relationshipId={relationshipId}
      label={text.view}
      initial={data.plan?.ownView ?? ''}
      onSave={(value) =>
        saveAccountView(accessToken, relationshipId, {
          ownView: value || null,
          importance: importance ? Number(importance) : null,
        })
      }
      extra={
        <FormField label={text.importance}>
          {(field) => (
            <NativeSelect
              {...field}
              className="w-48"
              value={importance}
              onChange={(event) => setImportance(event.target.value)}
            >
              <option value="">{text.importanceNone}</option>
              {[1, 2, 3, 4, 5].map((step) => (
                <option key={step} value={step}>
                  {text.importanceValue(step)}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      }
    />
  );
}

export function OwnObjectivePage({
  relationshipId,
  objectiveId,
}: {
  relationshipId: string;
  objectiveId?: string;
}) {
  const text = useT().ownView;
  return (
    <Frame
      relationshipId={relationshipId}
      title={objectiveId ? text.editObjective : text.newObjective}
      purpose={text.purpose}
      sub
    >
      <Loader relationshipId={relationshipId}>
        {(data, accessToken) => {
          const existing = objectiveId
            ? data.objectives.find((entry) => entry.id === objectiveId)
            : undefined;
          if (objectiveId && !existing) return <ErrorState title={text.notFound} />;
          return (
            <ObjectiveForm
              relationshipId={relationshipId}
              data={data}
              existing={existing}
              accessToken={accessToken}
            />
          );
        }}
      </Loader>
    </Frame>
  );
}

function ObjectiveForm({
  relationshipId,
  data,
  existing,
  accessToken,
}: {
  relationshipId: string;
  data: AccountPlan;
  existing: AccountObjective | undefined;
  accessToken: string;
}) {
  const text = useT().ownView;
  const navigate = useNavigate();
  const saved = useSaved(relationshipId);
  const [value, setValue] = useState(existing?.text ?? '');
  const [owner, setOwner] = useState(existing?.ownerUserId ?? '');
  const [year, setYear] = useState(String(existing?.targetYear ?? appNow().getFullYear() + 1));
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!value.trim()) {
      setError(text.required);
      return;
    }
    setError(null);
    setSaving(true);
    setFailed(false);
    try {
      await saved(
        await saveAccountObjective(accessToken, relationshipId, existing?.id ?? null, {
          text: value.trim(),
          ownerUserId: owner || null,
          targetYear: Number(year),
        }),
      );
    } catch {
      setFailed(true);
      setSaving(false);
    }
  };
  const remove = async () => {
    if (!existing) return;
    try {
      await saved(await saveAccountObjective(accessToken, relationshipId, existing.id, null));
    } catch {
      setFailed(true);
    }
  };
  const thisYear = appNow().getFullYear();
  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex max-w-2xl flex-col gap-6"
    >
      <FormField label={text.objectiveText} error={error ?? undefined}>
        {(field) => (
          <Input
            {...field}
            maxLength={500}
            value={value}
            onChange={(event) => setValue(event.target.value)}
          />
        )}
      </FormField>
      <div className="grid gap-6 sm:grid-cols-2">
        <FormField label={text.owner}>
          {(field) => (
            <NativeSelect
              {...field}
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            >
              <option value="">{text.nobody}</option>
              {data.people.map((person) => (
                <option key={person.userId} value={person.userId}>
                  {person.name}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField label={text.targetYear}>
          {(field) => (
            <NativeSelect {...field} value={year} onChange={(event) => setYear(event.target.value)}>
              {Array.from({ length: 6 }, (_, index) => thisYear + index).map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
      </div>
      {failed && (
        <p role="alert" className="text-destructive">
          {text.saveFailed}
        </p>
      )}
      <FormActions>
        <Button
          type="button"
          variant="secondary"
          onClick={() => void navigate(backToAkte(relationshipId))}
        >
          {text.cancel}
        </Button>
        <Button type="submit" loading={saving}>
          {text.save}
        </Button>
      </FormActions>
      {existing && (
        <div className="border-line-soft border-t pt-4">
          <ConfirmButton
            question={text.removeQuestion}
            confirmLabel={text.removeConfirm}
            cancelLabel={text.cancel}
            onConfirm={() => void remove()}
          >
            {text.remove}
          </ConfirmButton>
        </div>
      )}
    </form>
  );
}
