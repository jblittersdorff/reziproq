import type { ChannelKey, ChannelPolicyUpdate, ChannelSettings } from '@reziproq/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { BackLink } from '@/components/ui/back-link';
import { Badge } from '@/components/ui/badge';
import { ErrorState } from '@/components/ui/error-state';
import { LoadingState } from '@/components/ui/loading-state';
import { PageTitle } from '@/components/ui/page-title';
import { PrivateNote } from '@/components/ui/private-note';
import { Row, RowGroup } from '@/components/ui/row-group';
import { SoWhat } from '@/components/ui/so-what';
import { StatusLine } from '@/components/ui/status-line';
import { Switch } from '@/components/ui/switch';
import { useMe } from '@/features/auth/use-me';
import { useToken } from '@/features/ratings/use-rating';
import { routerLink } from '@/features/shell/navigation';
import { useDocumentTitle } from '@/features/shell/page-header';
import { channelSettingsQueryOptions, updateChannelPolicy, updateMyChannel } from '@/lib/api';
import { useMessages } from '@/lib/i18n';
import { channelsMessages } from './channels-messages';

// KA-01 (K7-f), nach Vorlage K7-Kanaele: was Reziproq in Mail, Kalender, Chat und per Sprache darf.
// Bewusst abweichend: die Spalten „Was ankommt · dort tun · nur in Reziproq“ stehen als Zeilen
// untereinander, damit die Seite auf dem Telefon nie seitwärts scrollt (Designsprache, Regel 5); die
// Rechte Spalte hat für Admins Schalter statt der Chips „an“ (E-K7-2: Freigaben im Chat abschaltbar)
// und für jede Person die eigenen Schalter (T7-13). Noch nicht gebaut und darum nicht genannt:
// „Plan intern freigeben“ im Chat und „erinnern lassen“ per Sprache.

type Text = (typeof channelsMessages)['de'];
type Channel = ChannelSettings['channels'][number];
const queryKey = ['kanaele', 'einstellungen'];

function StateSwitch({
  label,
  checked,
  disabled,
  text,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  text: Text;
  onChange: (checked: boolean) => void;
}) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="text-muted-foreground text-sm">{checked ? text.on : text.off}</span>
      <Switch
        aria-label={label}
        checked={checked}
        disabled={disabled ?? false}
        onCheckedChange={onChange}
      />
    </span>
  );
}

const state = (on: boolean, text: Text) => (
  <Badge variant={on ? 'success' : 'neutral'}>{on ? text.on : text.off}</Badge>
);

export function ChannelsSettingsPage() {
  const text = useMessages(channelsMessages);
  const accessToken = useToken();
  const client = useQueryClient();
  const me = useMe();
  useDocumentTitle(text.title);
  const query = useQuery({
    ...channelSettingsQueryOptions(accessToken),
    enabled: accessToken !== '',
  });
  const [status, setStatus] = useState<'saved' | 'failed' | null>(null);
  const done = {
    onSuccess: (settings: ChannelSettings) => {
      client.setQueryData(queryKey, settings);
      setStatus('saved');
    },
    onError: () => setStatus('failed'),
  };
  const policy = useMutation({
    mutationFn: async (changes: { channel: ChannelKey; body: ChannelPolicyUpdate }[]) => {
      let last: ChannelSettings | null = null;
      for (const change of changes) {
        last = await updateChannelPolicy(accessToken, change.channel, change.body);
      }
      if (!last) throw new Error('keine Änderung');
      return last;
    },
    ...done,
  });
  const mine = useMutation({
    mutationFn: ({ channel, enabled }: { channel: ChannelKey; enabled: boolean }) =>
      updateMyChannel(accessToken, channel, enabled),
    ...done,
  });
  const settings = query.data;
  const busy = policy.isPending || mine.isPending;
  const org = me.data?.organization?.name ?? null;

  return (
    <div className="flex flex-col gap-5.5">
      <PageTitle
        title={text.title}
        where={text.where}
        back={
          <BackLink label={text.back} href="/einstellungen/anbindungen" renderLink={routerLink} />
        }
      />
      {status && (
        <StatusLine
          message={status === 'saved' ? text.saved : text.saveFailed}
          tone={status === 'saved' ? 'success' : 'warning'}
          onHidden={() => setStatus(null)}
        />
      )}
      {query.isError ? (
        <ErrorState title={text.failed} />
      ) : !settings ? (
        <LoadingState label={text.loading} />
      ) : (
        <div className="grid gap-5.5 wide:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="flex min-w-0 flex-col gap-5.5">
            <SoWhat heading={text.summaryHeading} statement={text.summary} />
            <RowGroup label={text.tableLabel}>
              {settings.channels.map((channel) => {
                const row = text.rows[channel.channel];
                return (
                  <Row
                    key={channel.channel}
                    title={row.name}
                    wrap
                    detail={
                      <span className="flex flex-col gap-0.5">
                        <span>{text.arrives(row.arrives)}</span>
                        <span>{text.can(row.can)}</span>
                        <span>
                          {text.only(
                            channel.channel === 'chat' && org ? text.onlyChat(org) : row.only,
                          )}
                        </span>
                      </span>
                    }
                  />
                );
              })}
            </RowGroup>
            <PrivateNote title={text.guardrail} chip={text.rule}>
              {text.guardrailText}
            </PrivateNote>
          </div>
          <aside className="flex min-w-0 flex-col gap-5.5">
            <Switched
              settings={settings}
              text={text}
              busy={busy}
              onChange={(changes) => policy.mutate(changes)}
            />
            <RowGroup label={text.mine}>
              {(['chat', 'sprache'] as const).map((key) => {
                const channel = settings.channels.find((entry) => entry.channel === key);
                if (!channel) return null;
                const label = key === 'chat' ? text.mineChat : text.mineVoice;
                return (
                  <Row
                    key={key}
                    title={label}
                    {...(channel.enabled ? {} : { detail: text.mineDetail })}
                    control={
                      <StateSwitch
                        label={text.mineLabel(label)}
                        checked={channel.enabled && channel.mine}
                        disabled={busy || !channel.enabled}
                        text={text}
                        onChange={(enabled) => mine.mutate({ channel: key, enabled })}
                      />
                    }
                  />
                );
              })}
            </RowGroup>
            <RowGroup label={text.setup}>
              <Row
                title={text.integrations}
                detail={text.integrationsDetail}
                href="/einstellungen/anbindungen"
                renderLink={routerLink}
              />
              <Row
                title={text.agent}
                detail={text.agentDetail}
                href="/mein-agent"
                renderLink={routerLink}
              />
            </RowGroup>
            <p className="px-1 text-muted-foreground text-sm">{text.suppliers}</p>
          </aside>
        </div>
      )}
    </div>
  );
}

/** „Eingeschaltet“: für Admins Schalter, für alle anderen der Stand als Text */
function Switched({
  settings,
  text,
  busy,
  onChange,
}: {
  settings: ChannelSettings;
  text: Text;
  busy: boolean;
  onChange: (changes: { channel: ChannelKey; body: ChannelPolicyUpdate }[]) => void;
}) {
  const of = (key: ChannelKey): Channel | undefined =>
    settings.channels.find((entry) => entry.channel === key);
  const mail = of('mail');
  const calendar = of('kalender');
  const chat = of('chat');
  const voice = of('sprache');
  if (!mail || !calendar || !chat || !voice) return null;
  const body = (channel: Channel, enabled: boolean, allowedTools = channel.allowedTools) => ({
    channel: channel.channel,
    body: { enabled, allowedTools },
  });
  // E-K7-2: Freigaben im Chat sind die internen Werkzeuge des Chats (Wert, Plan)
  const internal = chat.catalog.filter((tool) => tool.bindingScope === 'intern').map((t) => t.key);
  const releases = internal.some((key) => chat.allowedTools.includes(key));
  const addins = mail.enabled && calendar.enabled;
  const rows: {
    key: string;
    title: string;
    detail: string;
    on: boolean;
    disabled?: boolean;
    change: (on: boolean) => void;
  }[] = [
    {
      key: 'addins',
      title: text.addins,
      detail: text.addinsDetail(settings.members),
      on: addins,
      change: (on) => onChange([body(mail, on), body(calendar, on)]),
    },
    {
      key: 'chat',
      title: text.chatApp,
      detail: text.chatDetail,
      on: chat.enabled,
      change: (on) => onChange([body(chat, on)]),
    },
    {
      key: 'releases',
      title: text.releases,
      detail: text.releasesDetail,
      on: chat.enabled && releases,
      disabled: !chat.enabled,
      change: (on) =>
        onChange([
          body(
            chat,
            chat.enabled,
            on
              ? [...new Set([...chat.allowedTools, ...internal])]
              : chat.allowedTools.filter((key) => !internal.includes(key)),
          ),
        ]),
    },
    {
      key: 'voice',
      title: text.voice,
      detail: text.voiceDetail,
      on: voice.enabled,
      change: (on) => onChange([body(voice, on)]),
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <RowGroup label={text.switched}>
        {rows.map((row) => (
          <Row
            key={row.key}
            title={row.title}
            detail={row.detail}
            control={
              settings.canManage ? (
                <StateSwitch
                  label={row.title}
                  checked={row.on}
                  disabled={busy || (row.disabled ?? false)}
                  text={text}
                  onChange={row.change}
                />
              ) : (
                state(row.on, text)
              )
            }
          />
        ))}
      </RowGroup>
      {!settings.canManage && (
        <p className="px-1 text-muted-foreground text-sm">{text.onlyAdmins}</p>
      )}
    </div>
  );
}
