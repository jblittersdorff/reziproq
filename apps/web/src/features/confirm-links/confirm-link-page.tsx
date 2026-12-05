import {
  type ConfirmLinkCommitment,
  type ConfirmLinkContribution,
  type ConfirmLinkView,
  maxDocumentBytes,
  type RoadmapLinkView,
  type ValueFolder,
} from '@reziproq/shared';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinkIcon } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { Logo } from '@/components/ui/brand-mark';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FileButton } from '@/components/ui/file-button';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { Monogram } from '@/components/ui/monogram';
import { PageTitle } from '@/components/ui/page-title';
import { Row, RowGroup } from '@/components/ui/row-group';
import { StatusLine } from '@/components/ui/status-line';
import { Textarea } from '@/components/ui/textarea';
import { useDocumentTitle } from '@/features/shell/page-header';
import { shortDate } from '@/features/start/next-action';
import { ValueCircuit } from '@/features/value/folder-page';
import { useKilo } from '@/features/value/results-page';
import { valueMessages } from '@/features/value/value-messages';
import {
  ApiError,
  answerRoadmapByLink,
  checkConfirmCode,
  confirmAllCommitments,
  confirmLinkQueryOptions,
  confirmLogin,
  confirmLoginOptions,
  confirmValueLink,
  declineCommitments,
  registerConfirmPasskey,
  requestConfirmCode,
  sendContribution,
} from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { confirmLinkMessages } from './confirm-link-messages';
import { contributionLinkMessages } from './contribution-link-messages';
import { roadmapLinkMessages } from './roadmap-link-messages';
import { valueLinkMessages } from './value-link-messages';

/**
 * BL-01 (K2-d.5b): Bestätigen per Link nach der Vorlage K2-Bestaetigen-Mobil, ohne Seitenleiste und
 * ohne Konto. Erst ein Einmalcode an die Adresse der Person, dann ein Passkey (E-K0-06, E-K2-14);
 * erst mit ihm zeigt die Seite die Zusagen. Die Sitzung liegt nur im Speicher dieses Tabs.
 */

const sessionKey = (token: string) => `reziproq:bestaetigen:${token}`;

function readSession(token: string): string | null {
  try {
    return sessionStorage.getItem(sessionKey(token));
  } catch {
    return null;
  }
}

function writeSession(token: string, session: string | null) {
  try {
    if (session) sessionStorage.setItem(sessionKey(token), session);
    else sessionStorage.removeItem(sessionKey(token));
  } catch {}
}

/**
 * BE-01 (K3-c.3): Bei einem Link für Beiträge gelten die Texte der Anfrage; WK-01 (K4-c.4): beim
 * Controlling die Texte zur Wirkung
 */
function useLinkTexts(view: ConfirmLinkView | null) {
  const base = useMessages(confirmLinkMessages);
  const contribution = useMessages(contributionLinkMessages);
  const value = useMessages(valueLinkMessages);
  const roadmap = useMessages(roadmapLinkMessages);
  // WZ-01 (K8-b.3): Roadmap-Anfrage
  if (view?.purpose === 'roadmap') {
    return {
      ...base,
      documentTitle: roadmap.documentTitle,
      askTitle: roadmap.askTitle,
      codeIntro: roadmap.codeIntro,
      loginIntro: roadmap.loginIntro,
      privacy: roadmap.privacy,
      doneTitle: roadmap.doneTitle,
      doneDetail: roadmap.doneDetail,
      expiredTitle: roadmap.expiredTitle,
      expiredDetail: roadmap.expiredDetail,
    };
  }
  if (view?.purpose === 'value_confirmation') {
    return {
      ...base,
      documentTitle: value.documentTitle,
      askTitle: value.askTitle,
      codeIntro: value.codeIntro,
      loginIntro: value.loginIntro,
      privacy: value.privacy,
      doneTitle: value.doneTitle,
      doneDetail: value.doneDetail,
      declinedTitle: value.declinedTitle,
      declinedDetail: value.declinedDetail,
      expiredTitle: value.expiredTitle,
      expiredDetail: value.expiredDetail,
    };
  }
  if (view?.purpose !== 'contribution') return base;
  return {
    ...base,
    documentTitle: contribution.documentTitle,
    askTitle: contribution.askTitle,
    codeIntro: contribution.codeIntro,
    loginIntro: contribution.loginIntro,
    privacy: contribution.privacy,
    doneTitle: contribution.doneTitle,
    doneDetail: contribution.doneDetail,
    expiredTitle: contribution.expiredTitle,
    expiredDetail: contribution.expiredDetail,
  };
}

const codeOf = (error: unknown) =>
  error instanceof ApiError ? (error.body as { code?: string } | null)?.code : undefined;

function Frame({ supplier, children }: { supplier: string | null; children: ReactNode }) {
  const text = useMessages(confirmLinkMessages);
  return (
    <main id="inhalt" className="mx-auto flex w-full max-w-xl flex-col gap-5 px-4 py-4 shell:py-10">
      <div className="flex min-h-11 items-center gap-2.5">
        <Logo name="Reziproq" />
        {supplier && (
          <span className="ml-auto text-muted-foreground text-sm">
            {text.forSupplier(supplier)}
          </span>
        )}
      </div>
      {children}
    </main>
  );
}

export function ConfirmLinkPage({ token }: { token: string }) {
  const [session, setSession] = useState<string | null>(() => readSession(token));
  const query = useQuery(confirmLinkQueryOptions(token, session));
  const text = useLinkTexts(query.data ?? null);
  useDocumentTitle(text.documentTitle);
  const remember = (value: string | null) => {
    writeSession(token, value);
    setSession(value);
  };

  if (query.isError) {
    const missing = query.error instanceof ApiError && query.error.status === 404;
    return (
      <Frame supplier={null}>
        <PageTitle title={text.documentTitle} />
        {missing ? (
          <EmptyState
            icon={<LinkIcon />}
            title={text.missing}
            description={text.missingDetail}
            size="lg"
          />
        ) : (
          <ErrorState
            title={text.failed}
            action={
              <Button variant="secondary" onClick={() => query.refetch()}>
                {text.retry}
              </Button>
            }
          />
        )}
      </Frame>
    );
  }
  if (!query.data) {
    return (
      <Frame supplier={null}>
        <PageTitle title={text.documentTitle} />
        <LoadingState label={text.loading} />
      </Frame>
    );
  }
  // WK-01 (K4-c.4): Das Controlling handelt für die Käuferseite, nicht für den Lieferanten
  return (
    <Frame
      supplier={
        query.data.purpose === 'value_confirmation' ? query.data.buyer : query.data.supplier
      }
    >
      <LinkState view={query.data} token={token} session={session} remember={remember} />
    </Frame>
  );
}

function LinkState({
  view,
  token,
  session,
  remember,
}: {
  view: ConfirmLinkView;
  token: string;
  session: string | null;
  remember: (value: string | null) => void;
}) {
  const text = useLinkTexts(view);
  const valueText = useMessages(valueLinkMessages);
  const { locale } = useLocale();
  const day = (iso: string) =>
    new Intl.DateTimeFormat(localeTags[locale], {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      timeZone: 'Europe/Berlin',
    }).format(new Date(iso));
  const sender = view.sender ?? view.buyer;

  // Endzustände: die Aussage ist der Titel, darunter was jetzt gilt (BL-01 Regel 3)
  const ended = (title: string, detail: string) => (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{text.greeting(view.name)}</p>}
        title={title}
      />
      <p className="text-base text-muted-foreground">{detail}</p>
    </div>
  );
  if (view.status === 'expired') return ended(text.expiredTitle, text.expiredDetail(sender));
  if (view.status === 'used') {
    const date = view.usedAt ? day(view.usedAt) : '';
    return view.result === 'declined'
      ? ended(text.declinedTitle(date), text.declinedDetail(view.buyer))
      : ended(text.doneTitle(date), text.doneDetail(view.buyer));
  }
  if (view.purpose === 'value_confirmation') {
    if (view.stage !== 'ready' || !view.value || !session) {
      return <SignIn view={view} token={token} remember={remember} />;
    }
    // Inzwischen in der App entschieden oder neu freigegeben: nur noch der Stand
    if (!view.value.can.confirm) {
      const { confirmation } = view.value;
      return confirmation
        ? ended(
            valueText.settledTitle(confirmation.byName, day(confirmation.at)),
            valueText.settledDetail(view.buyer),
          )
        : ended(valueText.staleTitle, valueText.staleDetail);
    }
    return (
      <ValueConfirmation
        view={view}
        value={view.value}
        token={token}
        session={session}
        remember={remember}
      />
    );
  }
  if (view.purpose === 'roadmap') {
    return view.stage === 'ready' && view.roadmap && session ? (
      <RoadmapAnswer
        view={view}
        roadmap={view.roadmap}
        token={token}
        session={session}
        remember={remember}
      />
    ) : (
      <SignIn view={view} token={token} remember={remember} />
    );
  }
  if (view.purpose === 'contribution') {
    return view.stage === 'ready' && view.contributions && session ? (
      <Contributions
        view={view}
        contributions={view.contributions}
        token={token}
        session={session}
        remember={remember}
      />
    ) : (
      <SignIn view={view} token={token} remember={remember} />
    );
  }
  return view.stage === 'ready' && view.commitments && session ? (
    <Commitments
      view={view}
      commitments={view.commitments}
      token={token}
      session={session}
      remember={remember}
    />
  ) : (
    <SignIn view={view} token={token} remember={remember} />
  );
}

/** Einmalcode, dann Passkey anlegen; oder mit dem vorhandenen Passkey anmelden */
function SignIn({
  view,
  token,
  remember,
}: {
  view: ConfirmLinkView;
  token: string;
  remember: (value: string | null) => void;
}) {
  const text = useLinkTexts(view);
  const { locale } = useLocale();
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [registration, setRegistration] = useState<Record<string, unknown> | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const supported = typeof window !== 'undefined' && browserSupportsWebAuthn();

  const codeMessage = (error: unknown) =>
    ({
      code_falsch: text.codeWrong,
      code_abgelaufen: text.codeExpired,
      code_gesperrt: text.codeLocked,
      code_warten: text.codeWait,
    })[codeOf(error) ?? ''] ?? text.actionFailed;

  const send = useMutation({
    mutationFn: () => requestConfirmCode(token),
    onSuccess: (result) => {
      setSentTo(result.emailHint);
      setMessage(null);
    },
    onError: (error) => setMessage(codeMessage(error)),
  });
  const check = useMutation({
    mutationFn: () => checkConfirmCode(token, code.trim()),
    onSuccess: (result) => {
      setRegistration(result.registration);
      setMessage(null);
    },
    onError: (error) => setMessage(codeMessage(error)),
  });
  const create = useMutation({
    mutationFn: async () => {
      const response = await startRegistration({
        optionsJSON: registration as unknown as Parameters<
          typeof startRegistration
        >[0]['optionsJSON'],
      });
      return registerConfirmPasskey(token, response as unknown as Record<string, unknown>);
    },
    onSuccess: (result) => remember(result.session),
    onError: () => setMessage(text.passkeyFailed),
  });
  const login = useMutation({
    mutationFn: async () => {
      const options = await confirmLoginOptions(token);
      const response = await startAuthentication({
        optionsJSON: options.authentication as unknown as Parameters<
          typeof startAuthentication
        >[0]['optionsJSON'],
      });
      return confirmLogin(token, response as unknown as Record<string, unknown>);
    },
    onSuccess: (result) => remember(result.session),
    onError: () => setMessage(text.passkeyFailed),
  });

  const intro = (() => {
    if (!supported) return text.passkeyUnsupported;
    if (view.stage === 'login') return text.loginIntro;
    if (registration) return text.passkeyIntro;
    return sentTo ? text.codeSent(sentTo) : text.codeIntro(view.emailHint);
  })();

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{text.greeting(view.name)}</p>}
        title={text.askTitle(view.buyer)}
      />
      <p className="text-base text-muted-foreground">{intro}</p>
      {message && <StatusLine message={message} tone="warning" />}
      {supported && view.stage === 'login' && (
        <Button size="touch" loading={login.isPending} onClick={() => login.mutate()}>
          {text.login}
        </Button>
      )}
      {supported && view.stage !== 'login' && registration && (
        <Button size="touch" loading={create.isPending} onClick={() => create.mutate()}>
          {text.createPasskey}
        </Button>
      )}
      {supported && view.stage !== 'login' && !registration && !sentTo && (
        <Button size="touch" loading={send.isPending} onClick={() => send.mutate()}>
          {text.sendCode}
        </Button>
      )}
      {supported && view.stage !== 'login' && !registration && sentTo && (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (/^\d{6}$/.test(code.trim())) check.mutate();
          }}
        >
          <FormField label={text.codeLabel}>
            {(field) => (
              <Input
                {...field}
                value={code}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              />
            )}
          </FormField>
          <Button
            type="submit"
            size="touch"
            disabled={!/^\d{6}$/.test(code)}
            loading={check.isPending}
          >
            {text.checkCode}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="touch"
            loading={send.isPending}
            onClick={() => send.mutate()}
          >
            {text.resendCode}
          </Button>
        </form>
      )}
      <p className="text-muted-foreground text-sm">
        {text.privacy(view.buyer, shortDate(locale, view.expiresAt.slice(0, 10)))}
      </p>
    </div>
  );
}

function Commitments({
  view,
  commitments,
  token,
  session,
  remember,
}: {
  view: ConfirmLinkView;
  commitments: ConfirmLinkCommitment[];
  token: string;
  session: string;
  remember: (value: string | null) => void;
}) {
  const text = useMessages(confirmLinkMessages);
  const { locale } = useLocale();
  const client = useQueryClient();
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const finished = (result: ConfirmLinkView) => {
    // Genutzt: Die Sitzung braucht es nicht mehr; die Seite zeigt „bereits bestätigt“
    client.setQueryData(confirmLinkQueryOptions(token, null).queryKey, result);
    remember(null);
  };
  const failed = (error: unknown) => {
    if (codeOf(error) === 'sitzung_abgelaufen') {
      remember(null);
      return;
    }
    setMessage(text.actionFailed);
  };
  const confirm = useMutation({
    mutationFn: () => confirmAllCommitments(token, session),
    onSuccess: finished,
    onError: failed,
  });
  const decline = useMutation({
    mutationFn: () => declineCommitments(token, session, reason.trim()),
    onSuccess: finished,
    onError: failed,
  });
  const date = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(localeTags[locale], {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: 'Europe/Berlin',
        }).format(new Date(iso))
      : null;
  const mailDate = date(view.mailSentAt);
  const sender = view.sender ?? view.buyer;
  // PR-01 (K3-e.4b): Zusagen aus dem Protokoll nennen den Termin statt einer Mail
  const meetingDay = view.meetingStartsAt
    ? new Intl.DateTimeFormat(localeTags[locale], {
        day: '2-digit',
        month: '2-digit',
        timeZone: 'Europe/Berlin',
      }).format(new Date(view.meetingStartsAt))
    : null;

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{text.greeting(view.name)}</p>}
        title={
          meetingDay
            ? text.readyTitleMeeting(view.buyer, commitments.length, meetingDay)
            : text.readyTitle(view.buyer, commitments.length)
        }
      />
      <p className="text-base text-muted-foreground">
        {meetingDay && view.meetingTitle
          ? text.fromMeeting(view.meetingTitle, meetingDay, sender)
          : mailDate
            ? text.fromMail(mailDate, sender)
            : text.fromMailNoDate(sender)}
      </p>
      {message && <StatusLine message={message} tone="warning" />}
      <RowGroup tone="shared" label={text.together(view.buyer)}>
        {commitments.map((entry) => {
          const supplierSide = entry.side === 'supplier';
          return (
            <Row
              key={entry.id}
              lead={
                <Monogram
                  name={supplierSide ? view.supplier : view.buyer}
                  tone={supplierSide ? 'petrol' : 'ink'}
                />
              }
              title={text.commitment(entry.title, shortDate(locale, entry.dueOn))}
              detail={
                supplierSide
                  ? text.yourSide(entry.ownerName)
                  : text.theirSide(view.buyer, entry.ownerName)
              }
              value={entry.confirmed ? text.confirmed : undefined}
              wrap
            />
          );
        })}
      </RowGroup>
      {!declining ? (
        <div className="flex flex-col gap-3">
          <Button size="touch" loading={confirm.isPending} onClick={() => confirm.mutate()}>
            {text.confirmAll(commitments.length)}
          </Button>
          <Button variant="secondary" size="touch" onClick={() => setDeclining(true)}>
            {text.somethingWrong}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim()) decline.mutate();
          }}
        >
          <FormField label={text.reasonLabel}>
            {(field) => (
              <Textarea
                {...field}
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </FormField>
          <Button type="submit" size="touch" disabled={!reason.trim()} loading={decline.isPending}>
            {text.sendReason}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="touch"
            onClick={() => setDeclining(false)}
          >
            {text.cancel}
          </Button>
        </form>
      )}
      <p className="text-muted-foreground text-sm">
        {text.privacy(view.buyer, shortDate(locale, view.expiresAt.slice(0, 10)))}
      </p>
    </div>
  );
}

/**
 * BE-01 (K3-c.3, Vorlage K3-Beitrag-Mobil): die Anfragen dieser Person (T3-05), je mit Frage,
 * Feldern und Vorschau, wie der Beitrag im Termin erscheint. „Beitrag senden“ legt ihn vor; danach
 * ist der Link geschlossen.
 */
/** WZ-01 (K8-b.3, T8-16): nur der freigegebene Text der Anfrage und je Feld eine Antwort */
function RoadmapAnswer({
  view,
  roadmap,
  token,
  session,
  remember,
}: {
  view: ConfirmLinkView;
  roadmap: RoadmapLinkView;
  token: string;
  session: string;
  remember: (value: string | null) => void;
}) {
  const own = useMessages(roadmapLinkMessages);
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>(() => ({
    ...(roadmap.answer ?? {}),
  }));
  const [message, setMessage] = useState<string | null>(null);
  const send = useMutation({
    mutationFn: () => answerRoadmapByLink(token, session, values),
    onSuccess: (result) => {
      client.setQueryData(confirmLinkQueryOptions(token, null).queryKey, result);
      remember(null);
    },
    onError: (error) => {
      if (codeOf(error) === 'sitzung_abgelaufen') {
        remember(null);
        return;
      }
      setMessage(own.failed);
    },
  });
  const filled = Object.values(values).some((value) => value.trim() !== '');
  const due = `${roadmap.dueOn.slice(8, 10)}.${roadmap.dueOn.slice(5, 7)}.${roadmap.dueOn.slice(0, 4)}`;
  return (
    <Frame supplier={view.supplier}>
      <h1 className="text-balance font-bold font-display text-title-phone tracking-title">
        {roadmap.title}
      </h1>
      <Card className="flex flex-col gap-3 p-4">
        <p className="text-muted-foreground text-sm">{own.asks(roadmap.buyer)}</p>
        <p className="text-pretty text-base">{roadmap.question}</p>
        <p className="text-muted-foreground text-sm">{own.due(due)}</p>
      </Card>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (!filled) {
            setMessage(own.needsValue);
            return;
          }
          send.mutate();
        }}
      >
        {roadmap.fields.map((field) => (
          <FormField
            key={field.key}
            label={field.unit ? `${field.label} (${field.unit})` : field.label}
          >
            {(props) => (
              <Textarea
                {...props}
                value={values[field.key] ?? ''}
                maxLength={1000}
                rows={3}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [field.key]: event.target.value }))
                }
              />
            )}
          </FormField>
        ))}
        {message && <StatusLine message={message} tone="warning" />}
        <Button type="submit" size="touch" loading={send.isPending}>
          {own.send}
        </Button>
      </form>
    </Frame>
  );
}

function Contributions({
  view,
  contributions,
  token,
  session,
  remember,
}: {
  view: ConfirmLinkView;
  contributions: ConfirmLinkContribution[];
  token: string;
  session: string;
  remember: (value: string | null) => void;
}) {
  const own = useMessages(contributionLinkMessages);
  const { locale } = useLocale();
  const client = useQueryClient();
  const [values, setValues] = useState<Record<string, Record<string, string>>>(() =>
    Object.fromEntries(contributions.map((entry) => [entry.id, { ...(entry.answer ?? {}) }])),
  );
  const [message, setMessage] = useState<string | null>(null);
  // K3-d.2: je Anfrage eine Datei; sie bleibt im Browser, bis „Beitrag senden“ sie mitschickt
  const [files, setFiles] = useState<Record<string, File>>({});
  const send = useMutation({
    mutationFn: () => sendContribution(token, session, values, files),
    onSuccess: (result) => {
      client.setQueryData(confirmLinkQueryOptions(token, null).queryKey, result);
      remember(null);
    },
    onError: (error) => {
      if (codeOf(error) === 'sitzung_abgelaufen') {
        remember(null);
        return;
      }
      setMessage(codeOf(error) === 'ungueltig' ? own.needsValue : own.failed);
    },
  });
  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(localeTags[locale], { ...options, timeZone: 'Europe/Berlin' }).format(
      new Date(iso),
    );
  const first = contributions[0];
  const day = first ? format(first.meetingStartsAt, { day: '2-digit', month: '2-digit' }) : '';
  // „Fr 27.11., 12:00“ wie in der Vorlage
  const due = first?.dueAt
    ? `${format(first.dueAt, { weekday: 'short' }).replace('.', '')} ${format(first.dueAt, {
        day: '2-digit',
        month: '2-digit',
      })}, ${format(first.dueAt, { hour: '2-digit', minute: '2-digit' })}`
    : null;
  const preview = (entry: ConfirmLinkContribution) =>
    entry.fields
      .flatMap((field) => {
        const value = values[entry.id]?.[field.key]?.trim();
        return value ? [field.unit ? `${value} ${field.unit}` : value] : [];
      })
      .join(', ');
  const filled =
    Object.keys(files).length > 0 ||
    contributions.some((entry) =>
      Object.values(values[entry.id] ?? {}).some((value) => value.trim() !== ''),
    );
  const attach = (id: string, file: File) => {
    if (file.size > maxDocumentBytes) {
      setMessage(own.fileTooLarge);
      return;
    }
    if (!/\.(pdf|pptx)$/i.test(file.name)) {
      setMessage(own.fileFormat);
      return;
    }
    setMessage(null);
    setFiles((current) => ({ ...current, [id]: file }));
  };

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{own.greeting(view.name, due)}</p>}
        title={
          contributions.length === 1 && first
            ? own.title(day, first.title)
            : own.titleMany(day, contributions.length)
        }
      />
      {message && <StatusLine message={message} tone="warning" />}
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!filled) {
            setMessage(own.needsValue);
            return;
          }
          send.mutate();
        }}
      >
        {contributions.map((entry) => (
          <section
            key={entry.id}
            aria-label={entry.title}
            className="flex flex-col gap-4"
            data-slot="contribution-request"
          >
            {contributions.length > 1 && (
              <h2 className="font-display font-semibold text-ink text-section tracking-section">
                {entry.title}
              </h2>
            )}
            <p className="text-muted-foreground text-sm">
              {own.context(entry.agendaPosition, entry.agendaTitle, entry.meetingTitle)}
            </p>
            {entry.question && <p className="text-base">{own.asks(view.buyer, entry.question)}</p>}
            {entry.fields.map((field) => (
              <FormField
                key={field.key}
                label={field.unit ? `${field.label} (${field.unit})` : field.label}
                {...(field.hint ? { hint: field.hint } : {})}
              >
                {(props) => (
                  <Input
                    {...props}
                    value={values[entry.id]?.[field.key] ?? ''}
                    maxLength={1000}
                    onChange={(event) =>
                      setValues((current) => ({
                        ...current,
                        [entry.id]: { ...current[entry.id], [field.key]: event.target.value },
                      }))
                    }
                  />
                )}
              </FormField>
            ))}
            <div className="flex flex-col items-start gap-2">
              {files[entry.id] ? (
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-pretty text-sm">
                    {own.attached(files[entry.id]?.name ?? '')}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setFiles((current) => {
                        const { [entry.id]: _removed, ...rest } = current;
                        return rest;
                      })
                    }
                  >
                    {own.removeFile}
                  </Button>
                </div>
              ) : (
                <FileButton
                  label={own.attach}
                  accept=".pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                  describedBy={`datei-${entry.id}`}
                  onFile={(file) => attach(entry.id, file)}
                />
              )}
              <p id={`datei-${entry.id}`} className="text-muted-foreground text-sm">
                {own.attachHint}
              </p>
            </div>
            <RowGroup tone="shared" label={own.preview}>
              <Row
                lead={<Monogram name={view.supplier} tone="petrol" />}
                title={
                  [preview(entry), files[entry.id]?.name].filter(Boolean).join(' · ') ||
                  own.previewEmpty
                }
                detail={own.previewOf(view.supplier)}
                wrap
              />
            </RowGroup>
          </section>
        ))}
        <Button type="submit" size="touch" loading={send.isPending}>
          {contributions.length === 1 ? own.send : own.sendMany(contributions.length)}
        </Button>
      </form>
      <p className="text-muted-foreground text-sm">
        {own.privacy(view.buyer, shortDate(locale, view.expiresAt.slice(0, 10)))}
      </p>
    </div>
  );
}

/**
 * WK-01 (K4-c.4, E-K4-1, E-K4-14), nach Regeln im Aufbau von K2-Bestaetigen-Mobil: Das Controlling
 * sieht dieselbe Aussage der Engine und denselben Rechenweg wie in der Mappe, bestätigt mit oder
 * ohne R5 oder gibt die Wirkung mit Grund zurück. Danach ist der Link genutzt.
 */
function ValueConfirmation({
  view,
  value,
  token,
  session,
  remember,
}: {
  view: ConfirmLinkView;
  value: ValueFolder;
  token: string;
  session: string;
  remember: (value: string | null) => void;
}) {
  const own = useMessages(valueLinkMessages);
  const folder = useMessages(valueMessages);
  const base = useMessages(confirmLinkMessages);
  const { locale } = useLocale();
  const kilo = useKilo();
  const client = useQueryClient();
  const [realized, setRealized] = useState(false);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const realizedId = useId();
  const decide = useMutation({
    mutationFn: (
      input: { result: 'confirmed'; realized: boolean } | { result: 'declined'; reason: string },
    ) => confirmValueLink(token, session, input),
    onSuccess: (result) => {
      // Genutzt: Die Sitzung braucht es nicht mehr; die Seite zeigt den Endzustand
      client.setQueryData(confirmLinkQueryOptions(token, null).queryKey, result);
      remember(null);
    },
    onError: (error) => {
      if (codeOf(error) === 'sitzung_abgelaufen') {
        remember(null);
        return;
      }
      setMessage(codeOf(error) === 'nicht_offen' ? own.closed : own.failed);
    },
  });
  const from = value.months[0]?.month ?? '';
  const to = value.months.at(-1)?.month ?? '';

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{base.greeting(view.name)}</p>}
        title={folder.confirmTitle(
          value.initiativeTitle,
          folder.quarterOrSpan(from, to),
          kilo(value.cents, value.currency, 1),
        )}
      />
      <p className="text-base text-muted-foreground">
        {own.intro(value.release?.byName ?? null, value.relationshipName)}
      </p>
      {message && <StatusLine message={message} tone="warning" />}
      <ValueCircuit data={value} />
      {!declining ? (
        <div className="flex flex-col gap-3">
          <p className="text-base">{own.confirmText}</p>
          <label htmlFor={realizedId} className="flex min-h-11 items-center gap-2.5 text-base">
            <Checkbox
              id={realizedId}
              checked={realized}
              onCheckedChange={(next) => setRealized(next === true)}
            />
            {folder.realizedLabel}
          </label>
          <Button
            size="touch"
            loading={decide.isPending}
            onClick={() => decide.mutate({ result: 'confirmed', realized })}
          >
            {folder.confirmAction}
          </Button>
          <Button variant="secondary" size="touch" onClick={() => setDeclining(true)}>
            {folder.declineAction}
          </Button>
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (reason.trim()) decide.mutate({ result: 'declined', reason: reason.trim() });
          }}
        >
          <FormField label={own.reasonLabel(value.owner)}>
            {(field) => (
              <Textarea
                {...field}
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            )}
          </FormField>
          <Button type="submit" size="touch" disabled={!reason.trim()} loading={decide.isPending}>
            {folder.declineSend}
          </Button>
          <Button
            type="button"
            variant="secondary"
            size="touch"
            onClick={() => setDeclining(false)}
          >
            {folder.cancel}
          </Button>
        </form>
      )}
      <p className="text-muted-foreground text-sm">
        {own.privacy(view.buyer, shortDate(locale, view.expiresAt.slice(0, 10)))}
      </p>
    </div>
  );
}
