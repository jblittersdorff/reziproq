import type * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Folie (DK-01, Vorlage J-Deck): weiße Fläche 16:10 mit feinem Innenrand, oben der Punkt der Agenda,
 * die Aussage als Titel, darunter der Inhalt, unten die Quelle in kleiner Schrift. Eine Lücke ist
 * gestrichelt mit „Beitrag fehlt · <Person>“. Auf schmalen Bildschirmen wächst die Folie mit ihrem
 * Inhalt statt ihn abzuschneiden.
 */
function Slide({
  label,
  kicker,
  title,
  source,
  gap = false,
  dark = false,
  className,
  children,
}: {
  /** Name für Screenreader, z. B. „Folie 4“ */
  label: string;
  /** z. B. „2 · Liefertreue und Qualität“ */
  kicker?: React.ReactNode;
  title: React.ReactNode;
  source?: React.ReactNode;
  /** Lücke: fehlender Beitrag, gestrichelt */
  gap?: boolean;
  /** Einstieg auf Tinte */
  dark?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section
      aria-label={label}
      data-slot="slide"
      data-gap={gap || undefined}
      className={cn(
        'flex min-w-0 flex-col gap-3.5 rounded-lg p-5 shell:aspect-[16/10] shell:p-7',
        dark
          ? 'bg-ink text-on-dark'
          : gap
            ? 'border-2 border-line border-dashed bg-paper'
            : 'bg-card shadow-inset-line',
        className,
      )}
    >
      {kicker && (
        <p
          className={cn('font-semibold text-detail', dark ? 'text-mint' : 'text-muted-foreground')}
        >
          {kicker}
        </p>
      )}
      <h2
        className={cn(
          'text-balance font-display font-semibold text-section tracking-section',
          dark ? 'text-on-dark' : 'text-ink',
        )}
      >
        {title}
      </h2>
      {children && <div className="flex min-h-0 flex-1 flex-col gap-2.5">{children}</div>}
      {source && (
        <p
          className={cn('mt-auto text-chip', dark ? 'text-on-dark-muted' : 'text-muted-foreground')}
        >
          {source}
        </p>
      )}
    </section>
  );
}

export { Slide };
