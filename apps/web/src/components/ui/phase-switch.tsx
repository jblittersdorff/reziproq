import { cn } from '@/lib/utils';
import { defaultRenderLink, type RenderLink } from './nav-link';

export interface PhaseItem {
  key: string;
  label: string;
  href: string;
  /** Erledigt, z. B. ein bestätigter Teil der Strategie (ST-01): Haken in Petrol statt Nummer */
  done?: boolean;
}

/**
 * Phasen-Umschalter eines Objekts mit Schrittkreisen (TE-01, Vorlage Termin-Briefing): Links auf
 * der Fläche `track`, die gezeigte Phase weiß mit Schatten. Der Kreis der Phase, die nach der Uhr
 * dran ist, steht in Tinte mit Mint und trägt aria-current="step"; die übrigen Kreise haben einen
 * grauen Ring, erledigte (ST-01, Vorlage K6-Strategie: bestätigte Teile) einen Haken in Petrol. Auf
 * Telefonbreite bleiben Kreis und Text, die Segmente teilen sich die Breite.
 */
function PhaseSwitch({
  label,
  items,
  shown,
  current,
  currentLabel,
  doneLabel,
  renderLink = defaultRenderLink,
  className,
}: {
  label: string;
  items: PhaseItem[];
  /** Die gezeigte Phase (weißes Segment) */
  shown: string;
  /** Die Phase nach der Uhr (gefüllter Kreis) */
  current: string;
  /** Für Screenreader am Kreis der Phase nach der Uhr, z. B. „jetzt“ */
  currentLabel: string;
  /** Für Screenreader an erledigten Einträgen, z. B. „bestätigt“ */
  doneLabel?: string;
  renderLink?: RenderLink;
  className?: string;
}) {
  return (
    <nav
      aria-label={label}
      data-slot="phase-switch"
      className={cn('flex w-full max-w-140 gap-0.5 rounded-segment bg-track p-0.75', className)}
    >
      {items.map((item, index) => {
        const isShown = item.key === shown;
        const isCurrent = item.key === current;
        return (
          <span key={item.key} className="contents">
            {renderLink({
              href: item.href,
              'aria-current': isCurrent ? 'step' : undefined,
              className: cn(
                'inline-flex min-h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-segment-item px-2 text-center font-semibold text-detail leading-tight no-underline shell:px-3',
                isShown ? 'bg-card text-ink shadow-segment' : 'text-muted-strong hover:text-ink',
              ),
              children: (
                <>
                  <span
                    data-current={isCurrent || undefined}
                    className={cn(
                      'inline-flex size-5.5 shrink-0 items-center justify-center rounded-full font-display font-semibold text-micro',
                      isCurrent
                        ? 'bg-ink text-mint'
                        : item.done
                          ? 'bg-petrol text-primary-foreground'
                          : 'text-muted-strong ring-2 ring-ring-open ring-inset',
                    )}
                  >
                    <span aria-hidden>{item.done && !isCurrent ? '✓' : index + 1}</span>
                  </span>
                  <span className="min-w-0 text-balance">{item.label}</span>
                  {isCurrent && <span className="sr-only">({currentLabel})</span>}
                  {item.done && doneLabel && !isCurrent && (
                    <span className="sr-only">({doneLabel})</span>
                  )}
                </>
              ),
            })}
          </span>
        );
      })}
    </nav>
  );
}

export { PhaseSwitch };
