import type { DemoScript, DemoScriptKey } from '@reziproq/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { Steps } from '@/components/ui/steps';
import { Switch } from '@/components/ui/switch';
import { useToken } from '@/features/ratings/use-rating';
import { useDocumentTitle } from '@/features/shell/page-header';
import { demoScriptQueryOptions, playSimulatorStep } from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { demoRegieMessages } from './demo-regie-messages';

/** „Fr 11.12., 14:05“ in Berlin, nach der Uhr des Demo-Mandanten */
function clockText(locale: 'de' | 'en', iso: string) {
  const parts = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return locale === 'de'
    ? `${part('weekday').replace('.', '')} ${part('day')}.${part('month')}., ${part('hour')}:${part('minute')}`
    : `${part('weekday')} ${part('month')}/${part('day')}, ${part('hour')}:${part('minute')}`;
}

/** Ein Fenster der App mit eigener Demo-Sitzung (Fenstername trennt die Sitzungen, E-K5-28) */
function Pane({
  name,
  person,
  path,
  label,
  who,
}: {
  name: 'reziproq-links' | 'reziproq-rechts';
  person: string;
  /** Seite, auf der das Fenster nach der Anmeldung beginnt */
  path: string;
  label: string;
  who: string;
}) {
  return (
    <section aria-label={label} className="flex min-h-0 min-w-0 flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <p className="font-semibold text-muted-strong text-sm uppercase tracking-label">{label}</p>
        <p className="text-detail text-muted-foreground">{who}</p>
      </div>
      <iframe
        name={name}
        title={`${label} · ${who}`}
        src={`/demo/als/${person}?zurueck=${encodeURIComponent(path)}`}
        className="min-h-0 w-full flex-1 rounded-lg border border-line bg-paper"
      />
    </section>
  );
}

/**
 * Zwei Fenster (SI-01 KN-59, K5-g.2, nach Vorlage K5-Zwei-Fenster): Regie-Leiste mit Drehbuch,
 * Schritt und Uhr des Demo-Mandanten, links das Käuferfenster (Jan-Luka), rechts das
 * Lieferantenfenster (Kim Kaiser), je mit eigener Sitzung und den Rechten der Rolle. Beide fragen
 * jede Sekunde nach (T5-23). Spielt der Simulator Kim Kaiser, antwortet er, sobald sie am Zug ist;
 * vorschlagen löst die Regie aus. Darunter die Prüfpunkte des Drehbuchs mit Haken.
 *
 * DM-01 Drehbuch K8 Schritt 6 (`?drehbuch=k8`): links Jonas Feld in der Vergabe, rechts Lena
 * Schuster in der Anfrage von Saar; der Simulator spielt Lena Schuster und bestätigt mit Token,
 * sobald die Agenten etwas ausgehandelt haben. Welche Seite ein Fenster zeigt, sagt die API.
 *
 * Bewusst anders als die Vorlage: kein Knopf „Abspielen“ in der Leiste; die Antworten der KI stellt
 * die Regie ein (Karte „Antworten der KI“), der Simulator spielt immer aus festen Bausteinen.
 */
export function TwoWindowsPage({ script: key }: { script: DemoScriptKey }) {
  const common = useMessages(demoRegieMessages).two;
  const text = key === 'k8_verhandlung' ? { ...common, ...common.k8 } : common;
  const { locale } = useLocale();
  useDocumentTitle(text.title);
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const script = useQuery({ ...demoScriptQueryOptions(accessToken, key), enabled });
  // Die Fenster beginnen auf der Seite der ersten Antwort und bleiben dort, wohin man sie führt
  const [panes, setPanes] = useState<DemoScript['panes'] | null>(null);
  const loadedPanes = script.data?.panes;
  useEffect(() => {
    if (!panes && loadedPanes) setPanes(loadedPanes);
  }, [panes, loadedPanes]);
  const [simulated, setSimulated] = useState(true);
  const switchId = useId();
  const respond = useMutation({ mutationFn: () => playSimulatorStep(accessToken, true, key) });
  const { mutate: playStep, isPending } = respond;
  // Simulator spielt die rechte Rolle: alle zwei Sekunden prüfen, ob sie am Zug ist
  useEffect(() => {
    if (!simulated || !enabled) return;
    const timer = window.setInterval(() => {
      if (!isPending) playStep();
    }, 2000);
    return () => window.clearInterval(timer);
  }, [simulated, enabled, isPending, playStep]);

  if (script.isError) {
    return (
      <main className="flex w-full flex-col gap-5 p-5">
        <ErrorState title={text.notDemo} />
      </main>
    );
  }
  const data = script.data;
  return (
    <main id="inhalt" className="flex w-full flex-col gap-5 p-5">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-ink px-5 py-3 text-on-dark">
        <BackLink label={text.back} href="/demo" />
        <h1 className="font-display font-semibold text-section tracking-section">{text.regie}</h1>
        <p className="text-sm">
          {data
            ? text.script(data.current, data.steps.length, clockText(locale, data.demoNow))
            : '…'}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Badge variant="onShared">{text.mode}</Badge>
          <div className="flex items-center gap-2">
            <Switch id={switchId} checked={simulated} onCheckedChange={setSimulated} />
            <label htmlFor={switchId} className="text-sm">
              {text.simulator}
            </label>
          </div>
        </div>
      </header>
      {/* Je Fenster höchstens eine Bildschirmhöhe; die Prüfpunkte folgen darunter */}
      <div className="grid h-dvh gap-5 wide:grid-cols-2">
        {panes ? (
          <>
            <Pane
              name="reziproq-links"
              person={panes.buyer.person}
              path={panes.buyer.path}
              label={text.buyer}
              who={text.buyerWho}
            />
            <Pane
              name="reziproq-rechts"
              person={panes.supplier.person}
              path={panes.supplier.path}
              label={text.supplier}
              who={text.supplierWho}
            />
          </>
        ) : (
          <LoadingState label="…" />
        )}
      </div>
      <section aria-label={text.checks} className="flex flex-col gap-3 rounded-lg bg-card p-5">
        <h2 className="font-semibold text-muted-strong text-sm uppercase tracking-label">
          {text.checks}
        </h2>
        {data ? (
          <Steps
            label={text.checks}
            doneLabel={text.done}
            items={data.steps.map((entry) => {
              const [title, detail] = text.steps[entry.step - 1] ?? ['', ''];
              return {
                key: String(entry.step),
                title: `${entry.step} · ${title}`,
                detail,
                state: entry.done ? 'done' : entry.step === data.current ? 'current' : 'open',
              };
            })}
          />
        ) : (
          <LoadingState label="…" />
        )}
        <p className="text-detail text-muted-foreground">{text.note}</p>
      </section>
    </main>
  );
}
