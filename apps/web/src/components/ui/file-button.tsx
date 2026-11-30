import { LoaderCircleIcon, UploadIcon } from 'lucide-react';
import type * as React from 'react';
import { cn } from '@/lib/utils';
import { buttonVariants } from './button';

/**
 * Datei wählen als Pille (Designsprache: Klickbares ist eine Pille; K3-d.1 Unterlagen). Das Eingabe-
 * feld bleibt für Tastatur und Vorleser erreichbar, sichtbar ist nur die Pille mit Fokusring. Nach
 * der Wahl leert sie sich, damit dieselbe Datei noch einmal gewählt werden kann.
 */
function FileButton({
  label,
  accept,
  onFile,
  disabled = false,
  loading = false,
  variant = 'secondary',
  size = 'default',
  describedBy,
  className,
}: {
  label: string;
  /** z. B. „.pdf,.pptx“ */
  accept?: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  loading?: boolean;
  variant?: 'secondary' | 'outline';
  size?: 'default' | 'sm';
  describedBy?: string;
  className?: string;
}) {
  const onChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  };
  return (
    <label data-slot="file-button" className={cn('relative inline-flex', className)}>
      <input
        type="file"
        accept={accept}
        className="peer sr-only"
        aria-describedby={describedBy}
        onChange={onChange}
        disabled={disabled || loading}
      />
      <span
        className={cn(
          buttonVariants({ variant, size }),
          'cursor-pointer peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50 peer-disabled:pointer-events-none peer-disabled:opacity-50',
        )}
      >
        {loading ? (
          <LoaderCircleIcon aria-hidden className="animate-spin" />
        ) : (
          <UploadIcon aria-hidden />
        )}
        {label}
      </span>
    </label>
  );
}

export { FileButton };
