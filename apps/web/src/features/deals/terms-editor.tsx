import type { DealTerm } from '@reziproq/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];

/** Bedingung im Formular, mit fester Kennung je Zeile (Schlüssel beim Entfernen einer Zeile) */
export type EditTerm = DealTerm & { id: string };

/** Bedingungen für das Formular, z. B. aus der aktuellen Fassung */
export const editTerms = (terms: DealTerm[]): EditTerm[] =>
  terms.map((term) => ({ ...term, id: crypto.randomUUID() }));

/** Bedingungen zum Senden: ohne leere Zeilen und ohne Kennung */
export const sendTerms = (terms: EditTerm[]): DealTerm[] =>
  terms
    .filter((term) => term.text.trim() !== '')
    .map((term) => ({ side: term.side, text: term.text.trim(), from: term.from }));

/**
 * Bedingungen eines Deals bearbeiten (DL-01): je Zeile wer leistet, die Bedingung und ab wann.
 * Beschriftungen je Feld für Screenreader; auf dem Telefon untereinander.
 */
export function TermsEditor({
  terms,
  onChange,
  text,
  sides,
}: {
  terms: EditTerm[];
  onChange: (terms: EditTerm[]) => void;
  text: Text;
  sides: Record<'buyer' | 'supplier', string>;
}) {
  const update = (index: number, change: Partial<EditTerm>) =>
    onChange(terms.map((term, at) => (at === index ? { ...term, ...change } : term)));
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium text-base">{text.terms.label}</legend>
      {terms.map((term, index) => (
        <div
          key={term.id}
          // Raster statt fester Breiten: Auswahl und „ab“ füllen ihre Zelle, der Pfeil sitzt im Feld
          className="grid gap-2 rounded-md bg-paper p-3 shell:grid-cols-[11rem_minmax(0,1fr)_10rem_auto] shell:items-center"
        >
          <NativeSelect
            aria-label={`${text.terms.side} ${index + 1}`}
            value={term.side}
            onChange={(event) => update(index, { side: event.target.value as DealTerm['side'] })}
          >
            <option value="supplier">{sides.supplier}</option>
            <option value="buyer">{sides.buyer}</option>
          </NativeSelect>
          <Input
            aria-label={`${text.terms.text} ${index + 1}`}
            value={term.text}
            maxLength={200}
            onChange={(event) => update(index, { text: event.target.value })}
          />
          <Input
            aria-label={`${text.terms.from} ${index + 1}`}
            placeholder={text.terms.from}
            value={term.from ?? ''}
            maxLength={60}
            onChange={(event) => update(index, { from: event.target.value || null })}
          />
          <Button
            type="button"
            variant="ghost"
            onClick={() => onChange(terms.filter((_, at) => at !== index))}
          >
            {text.terms.remove}
          </Button>
        </div>
      ))}
      <div>
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            onChange([...terms, ...editTerms([{ side: 'supplier', text: '', from: null }])])
          }
        >
          {text.terms.add}
        </Button>
      </div>
    </fieldset>
  );
}
