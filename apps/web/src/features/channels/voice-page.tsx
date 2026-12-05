import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useRef, useState } from 'react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { PageTitle } from '@/components/ui/page-title';
import { StatusLine } from '@/components/ui/status-line';
import { dayMonth } from '@/features/akte/akte-view';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { ApiError, askVoice, streamPrompt } from '@/lib/api';
import { appNow } from '@/lib/clock';
import { type Locale, useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { voiceMessages } from './voice-messages';

// KA-01 Sprache (K7-e, DM-01 Drehbuch K7 Schritt 1), nach Vorlage K7-Sprache-Mobil: Halten zum
// Sprechen (Spracherkennung des Browsers, wo es sie gibt), sonst tippen. Fragen wie Frag, „Was steht
// heute an?“ aus Heute, keine Freigaben: Reziproq lehnt ab und legt die Mappe nach oben. Antworten
// liest der Browser vor. Die Abschrift lebt nur bis zur Antwort (T7-11): nichts wird gespeichert,
// auch nicht im Browser.

type Entry = {
  id: number;
  question: string;
  answer: string | null;
  action: { label: string; href: string } | null;
  tone?: 'warning';
};

type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
};

function recognition(): Recognition | null {
  const scope = window as unknown as {
    SpeechRecognition?: new () => Recognition;
    webkitSpeechRecognition?: new () => Recognition;
  };
  const Speech = scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
  return Speech ? new Speech() : null;
}

function speak(text: string, locale: Locale) {
  if (!('speechSynthesis' in window)) return;
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = localeTags[locale];
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

/** „Mo 23.11., 07:41“ */
function now(locale: Locale) {
  const at = appNow().toISOString();
  const weekday = new Intl.DateTimeFormat(localeTags[locale], {
    weekday: 'short',
    timeZone: 'Europe/Berlin',
  })
    .format(new Date(at))
    .replace('.', '');
  const time = new Intl.DateTimeFormat(localeTags[locale], {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(at));
  return `${weekday} ${dayMonth(at, locale)}, ${time}`;
}

export function VoicePage() {
  const text = useMessages(voiceMessages);
  const { locale } = useLocale();
  const accessToken = useToken();
  useDocumentTitle(text.title);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [typed, setTyped] = useState('');
  const [listening, setListening] = useState(false);
  const speech = useRef<Recognition | null>(null);
  const counter = useRef(0);
  const canListen = typeof window !== 'undefined' && recognition() !== null;

  const update = (id: number, patch: Partial<Entry>) =>
    setEntries((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );

  const ask = useMutation({
    mutationFn: async ({ id, question }: { id: number; question: string }) => {
      const reply = await askVoice(accessToken, question);
      if (reply.kind === 'heute') {
        const answer = text.today(reply.topics.map((topic) => topic.title));
        update(id, { answer, action: { label: text.openToday, href: '/heute' } });
        speak(answer, locale);
        return;
      }
      if (reply.kind === 'freigabe') {
        const answer = text.refused(reply.folder !== null);
        update(id, {
          answer,
          action: reply.folder?.href ? { label: text.openFolder, href: reply.folder.href } : null,
        });
        speak(answer, locale);
        return;
      }
      // Wie Frag: dieselbe Antwort, gestreamt und dann vorgelesen
      let answer = '';
      await streamPrompt(
        accessToken,
        [{ role: 'user', content: question }],
        (event) => {
          if (event.type === 'text') {
            answer += event.delta;
            update(id, { answer });
          }
        },
        new AbortController().signal,
      );
      update(id, { answer: answer || text.failed });
      if (answer) speak(answer, locale);
    },
    onError: (error, { id }) =>
      update(id, {
        answer: error instanceof ApiError && error.status === 403 ? text.off : text.failed,
        tone: 'warning',
      }),
  });

  const send = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;
    counter.current += 1;
    const id = counter.current;
    setEntries((current) => [...current, { id, question: trimmed, answer: null, action: null }]);
    ask.mutate({ id, question: trimmed });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    send(typed);
    setTyped('');
  };
  const startListening = () => {
    const next = recognition();
    if (!next) return;
    next.lang = localeTags[locale];
    next.interimResults = false;
    next.onresult = (event) => {
      const transcript = Array.from(event.results)
        .map((result) => result[0]?.transcript ?? '')
        .join(' ');
      send(transcript);
    };
    next.onend = () => setListening(false);
    speech.current = next;
    setListening(true);
    next.start();
  };
  const stopListening = () => speech.current?.stop();

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle title={text.title} where={text.where(now(locale))} />
      <p className="text-muted-foreground text-sm">{text.mobile}</p>
      <ol className="flex flex-col gap-3.5" aria-label={text.title}>
        {entries.map((entry) => (
          <li key={entry.id} className="flex flex-col gap-2">
            <p className="self-end rounded-xl bg-ink px-4 py-2.5 text-on-dark">
              <span className="sr-only">{text.question}: </span>
              {entry.question}
            </p>
            <Card className="flex flex-col gap-2 p-4">
              <p className="text-muted-foreground text-sm">{text.answer}</p>
              {entry.answer === null ? (
                <p className="text-muted-foreground">{text.thinking}</p>
              ) : entry.tone ? (
                <StatusLine message={entry.answer} tone="warning" />
              ) : (
                <p className="text-pretty">{entry.answer}</p>
              )}
              {entry.action &&
                routerLink({
                  href: entry.action.href,
                  className: buttonVariants({
                    variant: 'secondary',
                    size: 'sm',
                    className: 'self-start',
                  }),
                  children: entry.action.label,
                })}
            </Card>
          </li>
        ))}
      </ol>
      <form className="flex flex-col gap-3" onSubmit={submit}>
        {canListen && (
          <Button
            type="button"
            size="touch"
            onPointerDown={startListening}
            onPointerUp={stopListening}
            onPointerLeave={stopListening}
            aria-pressed={listening}
          >
            {listening ? text.listening : text.hold}
          </Button>
        )}
        <FormField label={text.or}>
          {(field) => (
            <Input {...field} value={typed} onChange={(event) => setTyped(event.target.value)} />
          )}
        </FormField>
        <Button type="submit" variant="secondary" className="self-start" disabled={!typed.trim()}>
          {text.ask}
        </Button>
      </form>
    </div>
  );
}
