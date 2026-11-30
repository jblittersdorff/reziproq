import { XIcon } from 'lucide-react';
import * as React from 'react';
import { cn } from '@/lib/utils';
import { closeOnBackdrop, useModalDialog } from './modal-dialog';

/**
 * Dialog „Agenda freigeben“ (BE-01, erlaubt nach E-K0-01): eine Freigabe, die etwas an das Gegenüber
 * gibt, mit allem, was rausgeht, auf einen Blick. Mittig über der Seite, höchstens 560 px breit,
 * Fläche Papier, Hintergrund Tinte 25 %; Titel in Outfit mit grauer Unterzeile, runder
 * Schließen-Knopf 44 px, unten die Knöpfe. Esc schließt, der Fokus bleibt im Dialog. Bis 760 px
 * eine volle Seite. Ohne `open` ist nichts eingehängt.
 */
function ReleaseDialog({
  open,
  onClose,
  title,
  subtitle,
  closeLabel,
  actions,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string | undefined;
  closeLabel: string;
  /** Hauptknopf und Abbrechen */
  actions: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <ReleasePanel
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      closeLabel={closeLabel}
      actions={actions}
      className={className}
    >
      {children}
    </ReleasePanel>
  );
}

function ReleasePanel({
  onClose,
  title,
  subtitle,
  closeLabel,
  actions,
  className,
  children,
}: {
  onClose: () => void;
  title: string;
  subtitle?: string | undefined;
  closeLabel: string;
  actions: React.ReactNode;
  className?: string | undefined;
  children: React.ReactNode;
}) {
  const ref = useModalDialog(onClose);
  const titleId = React.useId();
  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Der Klick auf die Abdunklung ist nur eine Abkürzung; mit der Tastatur schließen Esc und der runde Knopf.
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      data-slot="release-dialog"
      onClick={closeOnBackdrop(onClose)}
      className={cn(
        'm-0 h-svh max-h-none w-full max-w-none overflow-y-auto border-0 bg-background p-0 text-foreground backdrop:bg-scrim',
        'shell:m-auto shell:h-auto shell:max-h-[90svh] shell:w-140 shell:rounded-xl shell:shadow-sheet',
        className,
      )}
    >
      <div className="flex min-h-full flex-col gap-5 px-4 py-5 sm:px-7 shell:min-h-0 shell:py-6">
        <header className="flex items-start justify-between gap-4">
          <span className="flex min-w-0 flex-col gap-1 pt-1.5">
            <h2 id={titleId} className="font-display font-bold text-figure tracking-section">
              {title}
            </h2>
            {subtitle && <p className="text-detail text-muted-foreground">{subtitle}</p>}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={closeLabel}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-control text-ink outline-none hover:bg-line-soft focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-5"
          >
            <XIcon aria-hidden />
          </button>
        </header>
        <div className="flex flex-col gap-5">{children}</div>
        <footer className="mt-auto flex flex-col gap-2.5 shell:mt-0 shell:flex-row-reverse shell:flex-wrap shell:items-center">
          {actions}
        </footer>
      </div>
    </dialog>
  );
}

export { ReleaseDialog };
