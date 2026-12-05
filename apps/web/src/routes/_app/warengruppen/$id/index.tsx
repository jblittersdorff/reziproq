import { createFileRoute } from '@tanstack/react-router';
import { CategoryPage } from '@/features/strategy/category-pages';

// ST-01 (K6-f, Vorlage WG-Start): eine Warengruppe mit Supplier Map, Zielen, Wert, Team, Terminen
export const Route = createFileRoute('/_app/warengruppen/$id/')({
  component: function Category() {
    const { id } = Route.useParams();
    return <CategoryPage key={id} groupId={id} />;
  },
});
