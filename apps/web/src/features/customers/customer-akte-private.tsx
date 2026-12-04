import {
  type CustomerRating,
  type CustomerRatingClass,
  customerRatingClasses,
  displayNameOf,
  type SupplierNotes,
} from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { NativeSelect } from '@/components/ui/native-select';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { Sheet } from '@/components/ui/sheet';
import { SoWhat } from '@/components/ui/so-what';
import { Textarea } from '@/components/ui/textarea';
import { dayMonth } from '@/features/akte/akte-view';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import {
  accountPlanQueryOptions,
  createSupplierNote,
  customerRatingQueryOptions,
  deleteSupplierNote,
  saveCustomerRating,
  supplierFrictionQueryOptions,
  supplierNotesQueryOptions,
} from '@/lib/api';
import { useFormat } from '@/lib/format';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { customerPage, ratingParts } from './customer-akte';
import { customerAkteMessages } from './customer-akte-messages';
import { SupplierFrictionGroup } from './supplier-friction';

type Text = (typeof customerAkteMessages)['de'];

/**
 * Sicht Nur für dich beim Lieferanten (Vorlage L5-Akte-Privat, E-K5-9): private Fläche, Das
 * Wichtigste aus Kundenwert und Notizen, Notizen mit „Neue Notiz“, dazu die eigene Sicht aus LIF-03
 * (Zusammenfassung, Sicht auf den Kunden, Ziele). Reibung und Deal kommen mit K5-e und K5-c, der
 * Agent bei <Kunde> und der Verlauf mit K5-e; die Sicht zeigt, was es gibt.
 */
export function CustomerPrivateView({
  relationshipId,
  name,
}: {
  relationshipId: string;
  name: string;
}) {
  const text = useMessages(customerAkteMessages);
  const { locale } = useLocale();
  const format = useFormat();
  const accessToken = useToken();
  const enabled = accessToken !== '';
  const me = useMe();
  const rating = useQuery({ ...customerRatingQueryOptions(accessToken, relationshipId), enabled });
  const notes = useQuery({ ...supplierNotesQueryOptions(accessToken, relationshipId), enabled });
  // K5-e.2 (LA-01 KN-48): Reibung aus den eigenen Daten; fehlt sie, bleibt die Seite ohne sie
  const friction = useQuery({
    ...supplierFrictionQueryOptions(accessToken, relationshipId),
    enabled,
  });
  const [editing, setEditing] = useState(false);
  const ownName = displayNameOf(me.data?.organization?.name ?? '').name;
  if (rating.isError || notes.isError) return <ErrorState title={text.states.failed} />;
  if (!rating.data || !notes.data) return <LoadingState label={text.states.loading} />;
  const current = rating.data.rating;
  const money = (cents: number, currency: string) =>
    format.money({ amountCents: cents, currency }, { compact: true, fractionDigits: 1 });
  const parts = current ? ratingParts(current, money, locale) : [];
  const latest = notes.data.notes[0];
  const statement = [
    current ? text.private.rated(name, parts.join(', ')) : text.private.unrated(name),
    latest
      ? text.private.notes(
          notes.data.notes.length,
          latest.authorName,
          dayMonth(latest.createdAt, locale),
        )
      : text.private.noNotes,
  ].join(' ');

  return (
    // Vorlage L5-Akte-Privat: Arbeit links, Kontext rechts in einer schmalen Spalte
    <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="flex min-w-0 flex-col gap-5.5">
        <PrivateNote title={text.private.title(ownName)} chip={text.private.chip}>
          <p>{text.private.intro(name)}</p>
        </PrivateNote>
        <section aria-label={text.private.label}>
          <SoWhat
            heading={text.private.heading}
            statement={statement}
            sources={[text.private.sources.rating, text.private.sources.notes]}
            renderLink={routerLink}
          >
            <RowGroup>
              <Row
                title={text.private.rating}
                detail={
                  current
                    ? [
                        parts.join(' · '),
                        text.private.ratingUpdated(
                          current.updatedByName,
                          dayMonth(current.updatedAt, locale),
                        ),
                      ].join(' · ')
                    : text.private.ratingNone
                }
                value={
                  rating.data.canEdit ? (
                    <Button variant="secondary" onClick={() => setEditing(true)}>
                      {current ? text.private.ratingEdit : text.private.ratingAdd}
                    </Button>
                  ) : undefined
                }
                wrap
              />
            </RowGroup>
          </SoWhat>
        </section>
        {friction.data?.friction && (
          <SupplierFrictionGroup friction={friction.data.friction} customer={name} />
        )}
        <Notes relationshipId={relationshipId} notes={notes.data} text={text} />
        <OwnView relationshipId={relationshipId} text={text} />
      </div>
      <aside className="flex min-w-0 flex-col gap-5.5">
        <RowGroup label={text.private.middle}>
          <Row title={text.private.middleTitle} detail={text.private.middleDetail} wrap />
        </RowGroup>
        <p className="px-1 text-muted-foreground text-sm">{text.private.footnote(ownName, name)}</p>
      </aside>
      {editing && (
        <RatingSheet
          relationshipId={relationshipId}
          name={name}
          current={current}
          text={text}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}

/** Notizen des Lieferanten zu diesem Kunden; eigene lassen sich löschen */
function Notes({
  relationshipId,
  notes,
  text,
}: {
  relationshipId: string;
  notes: SupplierNotes;
  text: Text;
}) {
  const { locale } = useLocale();
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const key = supplierNotesQueryOptions(accessToken, relationshipId).queryKey;
  const [draft, setDraft] = useState('');
  const [context, setContext] = useState('');
  const create = useMutation({
    mutationFn: () =>
      createSupplierNote(accessToken, relationshipId, {
        text: draft.trim(),
        context: context.trim() || null,
      }),
    onSuccess: (data) => {
      queryClient.setQueryData(key, data);
      setDraft('');
      setContext('');
    },
  });
  const remove = useMutation({
    mutationFn: (noteId: string) => deleteSupplierNote(accessToken, relationshipId, noteId),
    onSuccess: (data) => queryClient.setQueryData(key, data),
  });
  return (
    <div id="notizen" className="flex scroll-mt-6 flex-col gap-3">
      <RowGroup label={text.private.notesLabel(notes.notes.length)}>
        {notes.notes.length === 0 && <Row title={text.private.notesEmpty} />}
        {notes.notes.map((note) => (
          <Row
            key={note.id}
            lead={<Monogram name={note.authorName} tone="ink" />}
            title={note.text}
            detail={text.private.noteDetail(
              note.authorName,
              dayMonth(note.createdAt, locale),
              note.context,
            )}
            value={
              note.own && notes.canEdit ? (
                <ConfirmButton
                  question={text.private.noteRemoveQuestion}
                  confirmLabel={text.private.noteRemove}
                  cancelLabel={text.private.sheet.cancel}
                  onConfirm={() => remove.mutate(note.id)}
                  variant="destructive"
                >
                  {text.private.noteRemove}
                </ConfirmButton>
              ) : undefined
            }
            wrap
          />
        ))}
      </RowGroup>
      {(create.isError || remove.isError) && (
        <p role="alert" className="px-1 text-destructive text-sm">
          {text.private.noteFailed}
        </p>
      )}
      {notes.canEdit && (
        <form
          className="flex flex-col gap-3 rounded-lg bg-card p-4 shadow-inset-line"
          onSubmit={(event) => {
            event.preventDefault();
            if (draft.trim()) create.mutate();
          }}
        >
          <FormField label={text.private.noteNew}>
            {(field) => (
              <Textarea
                {...field}
                value={draft}
                maxLength={2000}
                rows={2}
                onChange={(event) => setDraft(event.target.value)}
              />
            )}
          </FormField>
          <FormField label={text.private.noteContext} hint={text.private.noteContextHint}>
            {(field) => (
              <Input
                {...field}
                value={context}
                maxLength={200}
                onChange={(event) => setContext(event.target.value)}
              />
            )}
          </FormField>
          <div>
            <Button
              type="submit"
              variant="secondary"
              disabled={draft.trim() === ''}
              loading={create.isPending}
            >
              {text.private.noteSave}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Eigene Sicht aus LIF-03: Zusammenfassung, Sicht auf den Kunden, Ziele; bearbeitet wird dort */
function OwnView({ relationshipId, text }: { relationshipId: string; text: Text }) {
  const t = useT();
  const own = t.ownView;
  const accessToken = useToken();
  const query = useQuery({
    ...accountPlanQueryOptions(accessToken, relationshipId),
    enabled: accessToken !== '',
  });
  const base = customerPage(relationshipId, '/eigene-sicht');
  if (query.isError) return <ErrorState title={own.failed} />;
  if (!query.data) return <LoadingState label={own.loading} />;
  const data = query.data;
  return (
    <div id="eigene-sicht" className="scroll-mt-6">
      <RowGroup label={text.private.ownView}>
        <Row
          {...(data.canEdit ? { href: `${base}/zusammenfassung` } : {})}
          title={own.summary}
          detail={data.plan?.summary ?? own.summaryEmpty}
          wrap
          renderLink={routerLink}
        />
        <Row
          {...(data.canEdit ? { href: `${base}/sicht` } : {})}
          title={own.view}
          detail={[
            data.plan?.ownView ?? own.viewEmpty,
            `${own.importance}: ${
              data.plan?.importance ? own.importanceValue(data.plan.importance) : own.importanceNone
            }`,
          ].join(' · ')}
          wrap
          renderLink={routerLink}
        />
        {data.objectives.map((objective) => (
          <Row
            key={objective.id}
            {...(data.canEdit ? { href: `${base}/ziele/${objective.id}` } : {})}
            title={objective.text}
            detail={own.yearLine(objective.targetYear, objective.ownerName)}
            wrap
            renderLink={routerLink}
          />
        ))}
        {data.canEdit && (
          <Row href={`${base}/ziele/neu`} title={own.addObjective} renderLink={routerLink} />
        )}
      </RowGroup>
    </div>
  );
}

/** Blatt Kundenwert: Einordnung A, B oder C, Produktlinie, Umsatz eines Jahres, Anteil */
function RatingSheet({
  relationshipId,
  name,
  current,
  text,
  onClose,
}: {
  relationshipId: string;
  name: string;
  current: CustomerRating | null;
  text: Text;
  onClose: () => void;
}) {
  const sheet = text.private.sheet;
  const accessToken = useToken();
  const queryClient = useQueryClient();
  const [rating, setRating] = useState<CustomerRatingClass>(current?.rating ?? 'B');
  const [productLine, setProductLine] = useState(current?.productLine ?? '');
  const [year, setYear] = useState(current?.year ? String(current.year) : '');
  const [revenue, setRevenue] = useState(
    current?.revenue ? String(Math.round(current.revenue.amountCents / 100)) : '',
  );
  const [share, setShare] = useState(
    current?.sharePercent !== null && current?.sharePercent !== undefined
      ? String(current.sharePercent)
      : '',
  );
  const [error, setError] = useState<string | null>(null);
  const whole = (value: string) => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : null);
  const save = useMutation({
    mutationFn: () => {
      const yearValue = year.trim() ? whole(year) : null;
      const revenueValue = revenue.trim() ? whole(revenue) : null;
      const shareValue = share.trim() ? whole(share) : null;
      return saveCustomerRating(accessToken, relationshipId, {
        rating,
        productLine: productLine.trim() || null,
        year: yearValue,
        revenue:
          revenueValue === null
            ? null
            : { amountCents: revenueValue * 100, currency: current?.revenue?.currency ?? 'EUR' },
        sharePercent: shareValue,
      });
    },
    onSuccess: (data) => {
      queryClient.setQueryData(
        customerRatingQueryOptions(accessToken, relationshipId).queryKey,
        data,
      );
      onClose();
    },
    onError: () => setError(sheet.failed),
  });
  const submit = () => {
    for (const value of [year, revenue, share]) {
      if (value.trim() && whole(value) === null) return setError(sheet.invalid);
    }
    if (revenue.trim() && !year.trim()) return setError(sheet.yearMissing);
    if (share.trim() && (whole(share) ?? 0) > 100) return setError(sheet.invalid);
    setError(null);
    save.mutate();
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={sheet.title}
      subtitle={sheet.subtitle(name)}
      closeLabel={sheet.close}
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <FormField label={sheet.rating}>
          {(field) => (
            <NativeSelect
              {...field}
              value={rating}
              onChange={(event) => setRating(event.target.value as CustomerRatingClass)}
            >
              {customerRatingClasses.map((option) => (
                <option key={option} value={option}>
                  {sheet.ratingOptions[option] ?? option}
                </option>
              ))}
            </NativeSelect>
          )}
        </FormField>
        <FormField label={sheet.productLine} hint={sheet.productLineHint}>
          {(field) => (
            <Input
              {...field}
              value={productLine}
              maxLength={100}
              onChange={(event) => setProductLine(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={sheet.year}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={year}
              onChange={(event) => setYear(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={sheet.revenue} hint={sheet.revenueHint}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={revenue}
              onChange={(event) => setRevenue(event.target.value)}
            />
          )}
        </FormField>
        <FormField label={sheet.share}>
          {(field) => (
            <Input
              {...field}
              inputMode="numeric"
              value={share}
              onChange={(event) => setShare(event.target.value)}
            />
          )}
        </FormField>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={save.isPending}>
            {sheet.save}
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            {sheet.cancel}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
