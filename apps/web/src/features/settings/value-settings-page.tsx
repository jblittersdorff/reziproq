import type { ControllingContact } from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { AmountForm } from '@/features/insights/insight-pages';
import { useToken } from '@/features/ratings/use-rating';
import { PageHeader } from '@/features/shell/page-header';
import { PagePath } from '@/features/shell/page-path';
import {
  controllingSettingQueryOptions,
  overviewInsightQueryOptions,
  saveControlling,
  saveEbitGoal,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useMessages, useT } from '@/lib/i18n';
import { valueSettingsMessages } from './value-settings-messages';

// WK-01 (K4-c.6, E-K4-12, E-K4-19), nach Regeln wie die übrigen Einstellungen (keine Vorlage):
// Jahresziel EBIT des Geschäftsjahrs (Admin oder Lead, wie AW-01) und Empfänger Controlling für den
// Link „Wirkung bestätigen“ (Admin). Ergebnisse rechnet mit dem Jahresziel, sonst mit der Summe der
// Ziele je Beziehung.

export function ValueSettingsPage() {
  const t = useT();
  const text = useMessages(valueSettingsMessages);
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const goal = useQuery({ ...overviewInsightQueryOptions(accessToken), enabled });
  const controlling = useQuery({ ...controllingSettingQueryOptions(accessToken), enabled });
  return (
    <>
      <PagePath
        trail={[
          { label: t.profile.title, href: '/profil' },
          { label: t.settings.title, href: '/einstellungen' },
        ]}
        current={text.title}
      />
      <PageHeader title={text.title} purpose={text.purpose} />
      {goal.isError || controlling.isError ? (
        <ErrorState title={text.failed} />
      ) : !goal.data || !controlling.data ? (
        <LoadingState label={text.loading} />
      ) : (
        <div className="flex max-w-2xl flex-col gap-5.5">
          <Goal
            year={goal.data.fiscalYear}
            currency={goal.data.currency}
            cents={goal.data.goalEbitCents}
            canEdit={goal.data.canSetGoal}
          />
          <Controlling contact={controlling.data.contact} canEdit={controlling.data.canEdit} />
        </div>
      )}
    </>
  );
}

function Goal({
  year,
  currency,
  cents,
  canEdit,
}: {
  year: number;
  currency: string;
  cents: number | null;
  canEdit: boolean;
}) {
  const text = useMessages(valueSettingsMessages);
  const format = useFormat();
  const accessToken = useToken();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      {saved && <StatusLine message={text.goalSaved} onHidden={() => setSaved(false)} />}
      <RowGroup label={text.goalLabel(year)}>
        <Row
          title={
            cents === null
              ? text.goalMissing
              : format.money({ amountCents: cents, currency }, { wholeUnits: true })
          }
          detail={cents === null ? text.goalMissingDetail : text.goalDetail}
          wrap
          {...(canEdit && !editing
            ? {
                control: (
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    {cents === null ? text.goalSet : text.goalChange}
                  </Button>
                ),
              }
            : {})}
        />
      </RowGroup>
      {editing && (
        <AmountForm
          label={text.goalField(year)}
          submitLabel={text.save}
          onCancel={() => setEditing(false)}
          onSubmit={async (amountCents) => {
            await saveEbitGoal(accessToken, { year, amountCents });
            await client.invalidateQueries({ queryKey: ['uebersicht'] });
            await client.invalidateQueries({ queryKey: ['wert'] });
            setEditing(false);
            setSaved(true);
          }}
        />
      )}
      {!canEdit && <p className="px-1 text-muted-foreground text-sm">{text.goalReadOnly}</p>}
    </div>
  );
}

function Controlling({
  contact,
  canEdit,
}: {
  contact: ControllingContact | null;
  canEdit: boolean;
}) {
  const text = useMessages(valueSettingsMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const [name, setName] = useState(contact?.name ?? '');
  const [email, setEmail] = useState(contact?.email ?? '');
  const [status, setStatus] = useState<'saved' | 'failed' | 'invalid' | null>(null);
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const filled = name.trim() !== '' || email.trim() !== '';
    if (filled && (name.trim() === '' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))) {
      setStatus('invalid');
      return;
    }
    setSaving(true);
    setStatus(null);
    try {
      client.setQueryData(
        ['einstellungen', 'wert', 'controlling'],
        await saveControlling(
          accessToken,
          filled ? { name: name.trim(), email: email.trim() } : null,
        ),
      );
      setStatus('saved');
    } catch {
      setStatus('failed');
    } finally {
      setSaving(false);
    }
  };
  return (
    <section aria-label={text.controllingLabel} className="flex flex-col gap-3">
      <h2 className="px-1 font-semibold text-muted-foreground text-sm uppercase tracking-label">
        {text.controllingLabel}
      </h2>
      <p className="px-1 text-base">{text.controllingText}</p>
      {status === 'saved' && (
        <StatusLine message={text.controllingSaved} onHidden={() => setStatus(null)} />
      )}
      {status === 'failed' && <StatusLine tone="warning" message={text.failedSave} />}
      {canEdit ? (
        <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
          <FormField label={text.name}>
            {(field) => (
              <Input
                {...field}
                value={name}
                autoComplete="name"
                maxLength={200}
                onChange={(event) => setName(event.target.value)}
              />
            )}
          </FormField>
          <FormField label={text.email} {...(status === 'invalid' ? { error: text.invalid } : {})}>
            {(field) => (
              <Input
                {...field}
                type="email"
                value={email}
                autoComplete="email"
                maxLength={254}
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </FormField>
          <Button className="self-start" type="submit" loading={saving}>
            {text.save}
          </Button>
        </form>
      ) : (
        <RowGroup>
          <Row
            title={contact ? contact.name : text.controllingMissing}
            detail={contact ? contact.email : text.controllingReadOnly}
            wrap
          />
        </RowGroup>
      )}
    </section>
  );
}
