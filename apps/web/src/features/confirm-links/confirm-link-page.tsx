import type { ConfirmLinkCommitment, ConfirmLinkView } from '@reziproq/shared';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { LinkIcon } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Logo } from '@/components/ui/brand-mark';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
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
import {
  ApiError,
  checkConfirmCode,
  confirmAllCommitments,
  confirmLinkQueryOptions,
  confirmLogin,
  confirmLoginOptions,
  declineCommitments,
  registerConfirmPasskey,
  requestConfirmCode,
} from '@/lib/api';
import { useLocale, useMessages } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { confirmLinkMessages } from './confirm-link-messages';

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
  const text = useMessages(confirmLinkMessages);
  useDocumentTitle(text.documentTitle);
  const [session, setSession] = useState<string | null>(() => readSession(token));
  const query = useQuery(confirmLinkQueryOptions(token, session));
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
  return (
    <Frame supplier={query.data.supplier}>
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
  const text = useMessages(confirmLinkMessages);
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
  const text = useMessages(confirmLinkMessages);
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

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={<p className="text-muted-foreground text-sm">{text.greeting(view.name)}</p>}
        title={text.readyTitle(view.buyer, commitments.length)}
      />
      <p className="text-base text-muted-foreground">
        {mailDate ? text.fromMail(mailDate, sender) : text.fromMailNoDate(sender)}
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
