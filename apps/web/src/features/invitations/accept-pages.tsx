import { type PublicInvitation, type SupplierTeamRole, supplierTeamRoles } from '@reziproq/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, Navigate } from '@tanstack/react-router';
import {
  CircleCheckIcon,
  KeyRoundIcon,
  LinkIcon,
  LockIcon,
  SparklesIcon,
  TimerOffIcon,
} from 'lucide-react';
import { createContext, type FormEvent, type ReactNode, useContext, useState } from 'react';
import { BrandMark, Logo } from '@/components/ui/brand-mark';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';
import { LoadingState } from '@/components/ui/loading-state';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { PageHeader } from '@/features/shell/page-header';
import { ApiError, acceptInvitation, publicInvitationQueryOptions } from '@/lib/api';
import { useLocale, useMessages, useT } from '@/lib/i18n';
import { localeTags } from '@/lib/money';
import { invitationMessages } from './invitation-messages';

// LIF-01a, LP-01 (K2-f.4, E-K2-49): Einladung annehmen ohne Login auf einer Seite /einladung/<token>,
// danach der Passkey bei Zitadel. Die früheren Schritte …/name und …/passkey führen hierher.

interface AcceptContext {
  token: string;
  invitation: PublicInvitation;
}

const Context = createContext<AcceptContext | null>(null);

function useAccept(): AcceptContext {
  const value = useContext(Context);
  if (!value) throw new Error('useAccept braucht AcceptLayout');
  return value;
}

/**
 * Schmale Spalte wie vor dem Login (Vorlage L5-Einladung, 720 px), mit dem Namen der App und rechts
 * dem Schritt über dem Titel.
 */
function AcceptFrame({ children, step }: { children: ReactNode; step?: string }) {
  const t = useT();
  return (
    <main id="inhalt" className="mx-auto flex w-full max-w-180 flex-col gap-5 px-4 py-12 sm:py-12">
      <div className="flex items-center gap-2.5">
        <Logo name={t.app.name} />
        {step && <span className="ml-auto text-muted-foreground text-sm">{step}</span>}
      </div>
      {children}
    </main>
  );
}

/**
 * Rahmen der Seite: lädt die Einladung einmal. Ein ungültiger, abgelaufener oder schon genutzter Link
 * zeigt sofort einen klaren Hinweis (T5-LP3).
 */
export function AcceptLayout({ token, children }: { token: string; children: ReactNode }) {
  const t = useT();
  const text = t.acceptInvitation;
  const step = useMessages(invitationMessages).step;
  const query = useQuery(publicInvitationQueryOptions(token));

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <AcceptFrame>
        <PageHeader title={text.title} />
        {notFound ? (
          <EmptyState
            size="lg"
            icon={<LinkIcon aria-hidden />}
            title={text.notFoundTitle}
            description={text.notFoundDescription}
          />
        ) : (
          <ErrorState title={text.failed} />
        )}
      </AcceptFrame>
    );
  }
  if (!query.data) {
    return (
      <AcceptFrame>
        <PageHeader title={text.title} />
        <LoadingState label={text.loading} />
      </AcceptFrame>
    );
  }
  const invitation = query.data;
  if (invitation.status !== 'open') {
    return (
      <AcceptFrame>
        <PageHeader title={text.title} />
        <Unavailable invitation={invitation} />
      </AcceptFrame>
    );
  }
  return (
    <Context.Provider value={{ token, invitation }}>
      <AcceptFrame step={step}>{children}</AcceptFrame>
    </Context.Provider>
  );
}

function Unavailable({ invitation }: { invitation: PublicInvitation }) {
  const text = useT().acceptInvitation;
  if (invitation.status === 'used') {
    return (
      <EmptyState
        size="lg"
        icon={<CircleCheckIcon aria-hidden />}
        title={text.usedTitle}
        description={text.usedDescription}
        action={
          <Button asChild>
            <Link to="/">{text.login}</Link>
          </Button>
        }
      />
    );
  }
  const expired = invitation.status === 'expired';
  return (
    <EmptyState
      size="lg"
      icon={<TimerOffIcon aria-hidden />}
      title={expired ? text.expiredTitle : text.revokedTitle}
      description={
        expired
          ? text.expiredDescription(invitation.customer)
          : text.revokedDescription(invitation.customer)
      }
    />
  );
}

/**
 * Einladung annehmen (LP-01, E-K2-49, nach Vorlage L5-Einladung): ein Schritt, dann der Passkey bei
 * Zitadel (Schritt 2). Name und Rolle; die Rolle ist vom Einladenden vorgeschlagen und änderbar. Dazu,
 * was die Person bekommt und was der Kunde nie sieht, und bis wann der Link gilt.
 */
export function AcceptPage() {
  const text = useMessages(invitationMessages);
  const old = useT().acceptInvitation;
  const { locale } = useLocale();
  const { token, invitation } = useAccept();
  const suggested =
    invitation.teamRole && !(invitation.teamRole === 'sro' && invitation.kamTaken)
      ? invitation.teamRole
      : null;
  const [name, setName] = useState('');
  const [teamRole, setTeamRole] = useState<SupplierTeamRole | null>(suggested);
  const [errors, setErrors] = useState<{ name?: string; role?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inviter = invitation.inviter ?? invitation.sro ?? invitation.customer;
  const until = new Intl.DateTimeFormat(localeTags[locale], {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Europe/Berlin',
  }).format(new Date(invitation.expiresAt));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const next: { name?: string; role?: string } = {};
    if (name.trim().length < 2) next.name = text.nameRequired;
    if (!teamRole) next.role = text.chooseRole;
    setErrors(next);
    if (next.name || next.role || !teamRole) return;
    setBusy(true);
    setFailure(null);
    try {
      const answer = await acceptInvitation(token, { name: name.trim(), teamRole, locale });
      window.location.assign(answer.next);
    } catch (error) {
      const status = error instanceof ApiError ? error.status : 0;
      setFailure(status === 503 ? old.acceptUnavailable : old.acceptFailed);
      setBusy(false);
    }
  };

  return (
    <form noValidate onSubmit={(event) => void submit(event)} className="flex flex-col gap-5">
      <PageTitle
        title={text.title(invitation.customer)}
        where={text.purpose(inviter, invitation.supplier)}
      />
      <Card className="flex flex-col gap-4 p-5">
        <FormField label={text.name} error={errors.name}>
          {(field) => (
            <Input
              {...field}
              name="name"
              autoComplete="name"
              maxLength={120}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          )}
        </FormField>
        <div className="flex flex-col gap-2">
          <p aria-hidden className="font-medium text-base">
            {text.roleAtSupplier(invitation.supplier)}
          </p>
          <SegmentedControl<SupplierTeamRole>
            label={text.roleAtSupplier(invitation.supplier)}
            value={teamRole ?? ('' as SupplierTeamRole)}
            options={supplierTeamRoles.map((role) => ({
              value: role,
              label: text.roles[role],
              ...(role === 'sro' && invitation.kamTaken ? { disabled: true } : {}),
            }))}
            onChange={setTeamRole}
            className="self-start"
          />
          {suggested && teamRole === suggested && (
            <p className="text-muted-foreground text-sm">{text.suggestedBy(inviter)}</p>
          )}
          {invitation.kamTaken && <p className="text-muted-foreground text-sm">{text.kamTaken}</p>}
          {errors.role && (
            <p role="alert" className="text-destructive text-sm">
              {errors.role}
            </p>
          )}
        </div>
      </Card>
      <RowGroup label={text.get}>
        <Row
          lead={<BrandMark className="size-6" />}
          title={text.getShared}
          detail={text.getSharedText}
          wrap
        />
        <Row
          lead={<LockIcon aria-hidden className="size-5 text-muted-strong" />}
          title={text.getOwn}
          detail={text.getOwnText(invitation.customer)}
          wrap
        />
        <Row
          lead={<SparklesIcon aria-hidden className="size-5 text-primary" />}
          title={text.getAgent}
          detail={text.getAgentText(invitation.supplier, invitation.customer)}
          wrap
        />
      </RowGroup>
      <PrivateNote title={text.never(invitation.customer)} chip={text.rule}>
        {text.neverText(invitation.customer)}
      </PrivateNote>
      {failure && (
        <p role="alert" className="text-destructive">
          {failure}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2.5">
        <Button type="submit" size="lg" loading={busy}>
          <KeyRoundIcon aria-hidden />
          {text.continue}
        </Button>
        <span className="text-muted-foreground text-sm">{text.linkValid(until)}</span>
      </div>
    </form>
  );
}

/** Die früheren Schrittseiten …/name und …/passkey führen auf die eine Seite (E-K2-49). */
export function AcceptRedirect() {
  const { token } = useAccept();
  return <Navigate to="/einladung/$token" params={{ token }} replace />;
}
