import { createFileRoute } from '@tanstack/react-router';
import { CategoryBoardPage } from '@/features/strategy/category-pages';

// ST-01 (K6-f, Vorlage WG-Uebersicht): Warengruppen mit Stand der Strategie und Wert gegen Ziel
export const Route = createFileRoute('/_app/warengruppen/')({
  component: CategoryBoardPage,
});
