import { createFileRoute } from '@tanstack/react-router';
import { ChannelsSettingsPage } from '@/features/channels/channels-settings-page';

export const Route = createFileRoute('/_app/einstellungen/kanaele')({
  component: ChannelsSettingsPage,
});
