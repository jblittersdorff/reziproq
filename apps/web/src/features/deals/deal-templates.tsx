import {
  applyTemplate,
  type DealTerm,
  type SupplierTemplateDraft,
  type TemplateDraft,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form-field';
import { NativeSelect } from '@/components/ui/native-select';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { useToken } from '@/features/ratings/use-rating';
import {
  draftSupplierTemplate,
  saveSupplierTemplate,
  supplierTemplatesQueryOptions,
} from '@/lib/api';
import type { dealMessages } from './deal-messages';

type Text = (typeof dealMessages)['de'];

/** Stehen noch Platzhalter im Vorschlag, die vor dem Senden auszufüllen sind? */
export const hasPlaceholders = (texts: string[]) =>
  texts.some((text) => text.includes('[Wert]') || text.includes('[Datum]'));

/**
 * Vorlage einsetzen (LA-01 Vorlagen, K5-e.4, E-K5-5): füllt Titel, Bedingungen und Grund mit Aufbau
 * und Text der Vorlage; aus der geöffneten Akte nur den Namen des Kunden. Werte bleiben als
 * [Wert] stehen, bis der Mensch sie ausfüllt.
 */
export function UseTemplate({
  customer,
  text,
  onApply,
}: {
  customer: string;
  text: Text;
  onApply: (draft: TemplateDraft) => void;
}) {
  const accessToken = useToken();
  const templates = useQuery({
    ...supplierTemplatesQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const list = templates.data?.templates ?? [];
  if (list.length === 0) return null;
  return (
    <FormField label={text.templates.use}>
      {(field) => (
        <NativeSelect
          {...field}
          defaultValue=""
          onChange={(event) => {
            const chosen = list.find((entry) => entry.id === event.target.value);
            if (chosen) onApply(applyTemplate(chosen, customer));
          }}
        >
          <option value="">{text.templates.none}</option>
          {list.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.title}
            </option>
          ))}
        </NativeSelect>
      )}
    </FormField>
  );
}

/**
 * Als Vorlage speichern (K5-e.4): Der Server bereitet die Vorlage mit den Namen aller eigenen
 * Kunden vor; das Blatt zeigt, was bleibt und was entfernt wird, erst dann wird gespeichert (T5-LA2).
 */
export function SaveTemplate({
  proposal,
  text,
}: {
  proposal: { title: string; terms: DealTerm[]; reason: string | null };
  text: Text;
}) {
  const accessToken = useToken();
  const client = useQueryClient();
  const [draft, setDraft] = useState<SupplierTemplateDraft | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const prepare = useMutation({
    mutationFn: () => draftSupplierTemplate(accessToken, proposal),
    onSuccess: (next) => {
      setMessage(null);
      setDraft(next);
    },
  });
  const save = useMutation({
    mutationFn: (template: SupplierTemplateDraft['template']) =>
      saveSupplierTemplate(accessToken, template),
    onSuccess: (next) => {
      client.setQueryData(supplierTemplatesQueryOptions(accessToken).queryKey, next);
      setDraft(null);
      setMessage(text.templates.saved);
    },
    onError: () => setMessage(text.templates.failed),
  });
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          type="button"
          variant="secondary"
          loading={prepare.isPending}
          disabled={proposal.title.trim() === '' || proposal.terms.length === 0}
          onClick={() => prepare.mutate()}
        >
          {text.templates.save}
        </Button>
      </div>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
      <Sheet
        open={draft !== null}
        onClose={() => setDraft(null)}
        title={text.templates.sheetTitle}
        subtitle={text.templates.sheetSubtitle}
        closeLabel={text.templates.close}
      >
        {draft && (
          <div className="flex flex-col gap-5">
            <RowGroup label={text.templates.keep}>
              <Row title={draft.template.title} wrap />
              {draft.template.terms.map((term) => (
                <Row key={`${term.side}-${term.text}`} title={term.text} wrap />
              ))}
              {draft.template.reason && <Row title={draft.template.reason} wrap />}
            </RowGroup>
            <RowGroup label={text.templates.removed}>
              {draft.removed.length === 0 ? (
                <Row title={text.templates.nothingRemoved} />
              ) : (
                draft.removed.map((entry) => <Row key={entry} title={entry} />)
              )}
            </RowGroup>
            <div>
              <Button loading={save.isPending} onClick={() => save.mutate(draft.template)}>
                {text.templates.confirm}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
