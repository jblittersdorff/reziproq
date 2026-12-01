import { LockIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { BrandMark } from './brand-mark';

/**
 * Präsentationsmodus (PR-01, Vorlage J-Moderation): dunkle Bühne im Vollbild ohne Seitenleiste.
 * `PresenterFrame` ist die Fläche mit Kopf (Marke, Titel, Unterzeile, rechts Uhr und Aktionen),
 * `PresenterChip` ein Hinweis als Text in einer Pille (z. B. „Transkript: an“), `PresenterPrivate`
 * die Fläche „Nur auf deinem Bildschirm“: gestrichelt mit Schloss wie Privates überall.
 */
function PresenterFrame({
  title,
  sub,
  aside,
  children,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  /** rechts im Kopf: Uhr, Hinweise, Beenden */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div data-slot="presenter" className="min-h-dvh bg-stage text-stage-foreground">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-stage-border border-b px-4 py-4 shell:px-8">
        <div className="flex min-w-0 flex-[1_1_18rem] items-center gap-3">
          <BrandMark className="h-6 w-9 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-balance font-display font-semibold text-lg tracking-section">
              {title}
            </h1>
            {sub && <p className="text-detail text-stage-muted">{sub}</p>}
          </div>
        </div>
        {aside && <div className="flex flex-wrap items-center gap-3">{aside}</div>}
      </header>
      <main id="inhalt" className="px-4 py-6 shell:px-8">
        {children}
      </main>
    </div>
  );
}

function PresenterChip({
  tone = 'default',
  children,
}: {
  /** accent: Mint, z. B. „Transkript: an“ */
  tone?: 'default' | 'accent';
  children: React.ReactNode;
}) {
  return (
    <span
      data-slot="presenter-chip"
      className={cn(
        'inline-flex min-h-8 items-center rounded-full border px-3 font-semibold text-detail',
        tone === 'accent'
          ? 'border-stage-accent text-stage-accent'
          : 'border-stage-border bg-stage-raised text-stage-foreground',
      )}
    >
      {children}
    </span>
  );
}

function PresenterPrivate({
  title,
  label,
  children,
}: {
  /** z. B. „Nur auf deinem Bildschirm · aus der Vorbereitung“ */
  title: React.ReactNode;
  label?: string;
  children: React.ReactNode;
}) {
  return (
    <section
      data-slot="presenter-private"
      aria-label={label}
      className="flex flex-col gap-3 rounded-lg border-2 border-stage-input border-dashed bg-stage-raised p-4 shell:p-5"
    >
      <p className="flex items-center gap-2 font-semibold text-detail text-stage-muted">
        <LockIcon aria-hidden className="size-3.5 shrink-0" strokeWidth={2.2} />
        {title}
      </p>
      {children}
    </section>
  );
}

export { PresenterChip, PresenterFrame, PresenterPrivate };
