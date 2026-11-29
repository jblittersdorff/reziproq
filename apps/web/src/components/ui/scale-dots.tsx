import { cn } from '@/lib/utils';

/**
 * Wert auf einer Skala als Kreise (Vorlage K2-Bewertung, E-K2-19): bis zum Wert in Tinte gefüllt,
 * darüber grauer Rand. Der Wert steht als Text im Namen, z. B. „2 von 5“.
 */
function ScaleDots({
  value,
  max = 5,
  label,
  className,
}: {
  value: number;
  max?: number;
  /** z. B. „2 von 5“ */
  label: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label}
      data-slot="scale-dots"
      className={cn('flex shrink-0 items-center gap-1.5', className)}
    >
      {Array.from({ length: max }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: Stufen haben eine feste Reihenfolge
          key={index}
          aria-hidden
          data-filled={index < value || undefined}
          className={cn(
            'size-3.5 shrink-0 rounded-full',
            index < value ? 'bg-ink' : 'border-2 border-ring-open bg-card',
          )}
        />
      ))}
    </span>
  );
}

export { ScaleDots };
