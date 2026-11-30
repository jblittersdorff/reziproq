import type { FeedbackWavePreview } from '@reziproq/shared';
import { shortDate } from '@/features/start/next-action';
import { useLocale, useMessages } from '@/lib/i18n';
import { wavePreviewMessages } from './wave-preview-messages';

// AK-01 (K2-f.2, T2-I28): vorbereitete Welle mit Art, Fragen, Personen beider Seiten, Frist,
// Mail-Vorschau und Anonymität; in der Karte von Kurz prüfen und auf der Feedback-Seite.

export function WavePreviewDetails({
  wave,
  counterpart,
}: {
  wave: FeedbackWavePreview;
  counterpart: string;
}) {
  const text = useMessages(wavePreviewMessages);
  const { locale } = useLocale();
  const label = (question: { labelDe: string; labelEn: string }) =>
    locale === 'de' ? question.labelDe : question.labelEn;
  const block = 'flex flex-col gap-1 rounded-md bg-paper px-4.5 py-3.5';
  const heading = 'font-semibold text-muted-strong text-sm';
  return (
    <div data-slot="wave-preview" className="flex flex-col gap-2.5 text-base leading-relaxed">
      <div className={block}>
        <p className={heading}>{text.questions(wave.questions.length)}</p>
        <ul className="flex list-disc flex-col gap-0.5 pl-5">
          {wave.questions.map((question) => (
            <li key={question.key}>{label(question)}</li>
          ))}
        </ul>
      </div>
      <div className="grid gap-2.5 wide:grid-cols-2">
        <div className={block}>
          <p className={heading}>{text.own(wave.participants.buyer.length)}</p>
          <p>
            {wave.participants.buyer.length > 0 ? wave.participants.buyer.join(', ') : text.nobody}
          </p>
        </div>
        <div className={block}>
          <p className={heading}>
            {text.counterpart(counterpart, wave.participants.supplier.length)}
          </p>
          <p>
            {wave.participants.supplier.length > 0
              ? wave.participants.supplier.join(', ')
              : text.nobody}
          </p>
        </div>
      </div>
      <div className={block}>
        <p className={heading}>{text.due}</p>
        <p>
          {text.dueText(shortDate(locale, wave.dueDate), shortDate(locale, wave.sendBy))}
          {wave.occasion &&
            ` · ${text.occasion(wave.occasion.title, shortDate(locale, wave.occasion.startsAt.slice(0, 10)))}`}
        </p>
      </div>
      <div className={block}>
        <p className={heading}>{text.mail}</p>
        <p className="font-semibold text-ink">{wave.mail.subject}</p>
        <p className="whitespace-pre-line break-words text-muted-strong">{wave.mail.text}</p>
      </div>
      <p className="text-muted-foreground text-sm">{text.anonymous}</p>
    </div>
  );
}
