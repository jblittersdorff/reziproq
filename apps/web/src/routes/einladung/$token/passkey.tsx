import { createFileRoute } from '@tanstack/react-router';
import { AcceptRedirect } from '@/features/invitations/accept-pages';

// K2-f.4 (E-K2-49): früherer Schritt, führt auf die eine Seite /einladung/<token>
export const Route = createFileRoute('/einladung/$token/passkey')({ component: AcceptRedirect });
