import type { SelfAssessmentPreview } from '@reziproq/shared';
import { Badge } from '@/components/ui/badge';
import { Collapsible } from '@/components/ui/collapsible';
import { shortDate } from '@/features/start/next-action';
import { useLocale, useMessages } from '@/lib/i18n';
import { reviewMessages } from './review-messages';

type Question = SelfAssessmentPreview['questions'][number];

/**
 * Vorausgefüllte Selbstauskunft in Kurz prüfen (LA-01 KN-50, K5-e.5, T5-LA4): oben, wie viel
 * Reziproq aus den eigenen Unterlagen beantwortet hat und wer bis wann fragt; dann die offenen
 * Fragen, als „offen“ markiert; je Abschnitt eingeklappt die Antworten mit Fundstelle.
 */
export function SelfAssessmentDetails({ assessment }: { assessment: SelfAssessmentPreview }) {
  const text = useMessages(reviewMessages).selfAssessment;
  const { locale } = useLocale();
  const open = assessment.questions.filter((question) => question.answer === null);
  const sections = new Map<string, Question[]>();
  for (const question of assessment.questions) {
    sections.set(question.section, [...(sections.get(question.section) ?? []), question]);
  }
  const block = 'flex flex-col gap-1 rounded-md bg-paper px-4.5 py-3.5';
  return (
    <div data-slot="self-assessment" className="flex flex-col gap-2.5 text-base leading-relaxed">
      <div className={block}>
        <p>{text.summary(assessment.answered, assessment.total)}</p>
        <p className="text-detail text-muted-foreground">
          {text.requested(
            assessment.requestedByName,
            assessment.dueOn ? shortDate(locale, assessment.dueOn) : null,
          )}
        </p>
      </div>
      {open.length > 0 && (
        <div className={block}>
          <p className="font-semibold text-muted-strong text-sm">{text.openLabel(open.length)}</p>
          <ul className="flex flex-col gap-1.5">
            {open.map((question) => (
              <li key={question.key} className="flex items-baseline gap-2">
                <Badge variant="warning">{text.open}</Badge>
                <span>{question.text}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {[...sections.entries()].map(([section, questions]) => (
        <Collapsible
          key={section}
          className="bg-paper"
          title={text.section(
            section,
            questions.filter((question) => question.answer !== null).length,
            questions.length,
          )}
        >
          <ul className="flex flex-col gap-3">
            {questions.map((question) => (
              <li key={question.key} className="flex flex-col items-start gap-0.5">
                <span className="font-semibold text-muted-strong text-sm">{question.text}</span>
                {question.answer === null ? (
                  <Badge variant="warning">{text.open}</Badge>
                ) : (
                  <>
                    <span>{question.answer}</span>
                    {question.source && (
                      <span className="text-detail text-muted-foreground">
                        {text.source(question.source)}
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        </Collapsible>
      ))}
    </div>
  );
}
