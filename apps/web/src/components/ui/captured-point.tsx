import { LockIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Festgehaltener Punkt im Termin (PR-01, Vorlage J-Moderation): oben die Art in Versalien, darunter
 * der Punkt, dann Person, Uhrzeit und Seite. Offene Fragen tragen Bernstein, alles andere Petrol;
 * der Status steht immer als Text. Die private Notiz steht grau gestrichelt mit Schloss darunter.
 * `stage` ist die Fassung für die dunkle Moderatoransicht (Bühne).
 */
function CapturedPoint({
  kind,
  tone = 'default',
  title,
  detail,
  note,
  noteLabel,
  action,
  surface = 'card',
  className,
}: {
  /** z. B. „Entscheidung“ oder „Zusage · Entwurf“ */
  kind: string;
  /** question: offene Frage (Bernstein) */
  tone?: 'default' | 'question';
  title: React.ReactNode;
  /** z. B. „Sara Ost · 10:36 · beide Seiten“ */
  detail?: React.ReactNode;
  /** Private Notiz zum Punkt */
  note?: React.ReactNode;
  /** z. B. „Notiz, nur für euch“ */
  noteLabel?: string;
  /** Zweitknopf rechts, z. B. „Zurücknehmen“ */
  action?: React.ReactNode;
  surface?: 'card' | 'stage';
  className?: string;
}) {
  const stage = surface === 'stage';
  return (
    <article
      data-slot="captured-point"
      className={cn(
        'flex flex-col gap-2 rounded-md p-3.5',
        stage ? 'bg-stage-raised text-stage-foreground' : 'bg-card text-text',
        className,
      )}
    >
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex min-w-0 flex-[1_1_14rem] flex-col gap-0.5">
          <p
            className={`font-semibold text-xs uppercase tracking-label ${
              tone === 'question'
                ? stage
                  ? 'text-signal-amber'
                  : 'text-warning-soft-foreground'
                : stage
                  ? 'text-stage-accent'
                  : 'text-petrol-dark'
            }`}
          >
            {kind}
          </p>
          {/* Ohne cn: tailwind-merge kennt text-row und text-detail nicht als Größe und würde eine
              der beiden text-Klassen verwerfen */}
          <p
            className={`text-pretty font-semibold text-row ${stage ? 'text-stage-foreground' : 'text-ink'}`}
          >
            {title}
          </p>
          {detail && (
            <p
              className={`text-pretty text-detail ${stage ? 'text-stage-muted' : 'text-muted-foreground'}`}
            >
              {detail}
            </p>
          )}
        </div>
        {/* K3-f.3b: höchstens so breit wie die Karte, damit Feld und Knöpfe innen umbrechen */}
        {action && <div className="max-w-full flex-none">{action}</div>}
      </div>
      {note && (
        <div
          data-slot="captured-point-note"
          className={`flex items-start gap-2 rounded-sm border border-dashed px-2.5 py-1.5 text-detail ${
            stage
              ? 'border-stage-border text-stage-muted'
              : 'border-ring-open bg-line-soft text-muted-strong'
          }`}
        >
          <LockIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" strokeWidth={2.2} />
          <span className="min-w-0">
            {noteLabel && <span className="sr-only">{noteLabel}: </span>}
            {note}
          </span>
        </div>
      )}
    </article>
  );
}

export { CapturedPoint };
