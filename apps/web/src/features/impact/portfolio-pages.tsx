import type { ImpactView } from '@reziproq/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { DownloadIcon } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { useAuth } from 'react-oidc-context';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { LoadingState } from '@/components/ui/loading-state';
import { NativeSelect } from '@/components/ui/native-select';
import { StatusLine } from '@/components/ui/status-line';
import { useMe } from '@/features/auth/use-me';
import { useCan } from '@/features/auth/use-permissions';
import { PageHeader } from '@/features/shell/page-header';
import { PagePath } from '@/features/shell/page-path';
import { downloadImpactExport, fiscalYearQueryOptions, saveFiscalYear } from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useT } from '@/lib/i18n';

// PNL-11 Excel-Export und Einstellungen › Geschäftsjahr (PNL-10). Brücke und Portfolio sind mit
// K4-b.5 Wertkonto und Ergebnisse (WK-01, E-K4-11).

function useToken() {
  const auth = useAuth();
  return auth.user?.access_token ?? '';
}

/** PNL-11: Excel-Export, auch im Kopf von Ergebnisse (K4-b.3) */
export function ExportButton({
  view,
  fiscalYear,
  relationshipId,
}: {
  view: ImpactView;
  fiscalYear: number | undefined;
  relationshipId?: string;
}) {
  const text = useT().impact.portfolio;
  const accessToken = useToken();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setFailed(false);
            downloadImpactExport(accessToken, view, fiscalYear, relationshipId)
              .catch(() => setFailed(true))
              .finally(() => setBusy(false));
          }}
        >
          <DownloadIcon />
          {busy ? text.exporting : text.export}
        </Button>
      </div>
      {failed && (
        <p role="alert" className="text-destructive text-sm">
          {text.exportFailed}
        </p>
      )}
    </div>
  );
}

/** Einstellungen › Geschäftsjahr: Beginn je Kunde, Standard Januar. */
export function FiscalYearSettingsPage() {
  const t = useT();
  const text = t.impact.portfolio;
  const me = useMe();
  const canManage = useCan('einstellungen.verwalten');
  const accessToken = useToken();
  const query = useQuery({
    ...fiscalYearQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  return (
    <>
      <PagePath
        trail={[
          { label: t.profile.title, href: '/profil' },
          { label: t.settings.title, href: '/einstellungen' },
        ]}
        current={text.settingTitle}
      />
      <PageHeader title={text.settingTitle} purpose={text.settingPurpose} />
      {me.isError || query.isError ? (
        <ErrorState title={text.failed} />
      ) : !me.data || !query.data ? (
        <LoadingState label={text.loading} />
      ) : !canManage ? (
        <p role="status" className="rounded-lg bg-card px-4 py-3 text-muted-foreground">
          {t.settings.adminOnly}
        </p>
      ) : (
        <FiscalYearForm startMonth={query.data.startMonth} accessToken={accessToken} />
      )}
    </>
  );
}

function FiscalYearForm({ startMonth, accessToken }: { startMonth: number; accessToken: string }) {
  const t = useT();
  const text = t.impact.portfolio;
  const format = useFormat();
  const queryClient = useQueryClient();
  const [month, setMonth] = useState(startMonth);
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);
  const [saving, setSaving] = useState(false);
  const monthName = (m: number) =>
    new Intl.DateTimeFormat(format.locale, { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2000, m - 1, 1)),
    );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      queryClient.setQueryData(
        ['geschaeftsjahr'],
        await saveFiscalYear(accessToken, { startMonth: month }),
      );
      void queryClient.invalidateQueries({ queryKey: ['wirkung-portfolio'] });
      void queryClient.invalidateQueries({ queryKey: ['bruecke'] });
      setStatus('saved');
    } catch {
      setStatus('failed');
    } finally {
      setSaving(false);
    }
  };
  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex max-w-md flex-col gap-6"
    >
      {status === 'saved' && <StatusLine message={text.saved} />}
      {status === 'failed' && <StatusLine message={text.saveFailed} tone="warning" />}
      <FormField label={text.startMonth}>
        {(field) => (
          <NativeSelect
            {...field}
            value={String(month)}
            onChange={(event) => setMonth(Number(event.target.value))}
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((m) => (
              <option key={m} value={m}>
                {monthName(m)}
              </option>
            ))}
          </NativeSelect>
        )}
      </FormField>
      <Button className="self-start" type="submit" disabled={saving}>
        {t.settings.save}
      </Button>
    </form>
  );
}
