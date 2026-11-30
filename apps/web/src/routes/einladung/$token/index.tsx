import { createFileRoute } from '@tanstack/react-router';
import { AcceptPage } from '@/features/invitations/accept-pages';

export const Route = createFileRoute('/einladung/$token/')({ component: AcceptPage });
