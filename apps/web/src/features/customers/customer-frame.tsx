import type { CustomerArea } from '@reziproq/shared';
import type { ReactNode } from 'react';
import { PagePath } from '@/features/shell/page-path';
import { useMessages, useT } from '@/lib/i18n';
import { customerAkteMessages } from './customer-akte-messages';
import { customerPath } from './customer-areas';
import { useCustomerWorkspace } from './customer-workspace';

type Trail = { label: string; href: string }[];

/** Pfad der Lieferantenseite: Kunden › Kunde › Bereich › weitere Ebenen (LIF-02, LP-01). */
export function CustomerFrame({
  relationshipId,
  area = 'relationship',
  trail = [],
  current,
  children,
}: {
  relationshipId: string;
  area?: CustomerArea;
  trail?: Trail;
  current: string;
  children: ReactNode;
}) {
  const t = useT();
  const akte = useMessages(customerAkteMessages);
  const workspace = useCustomerWorkspace(relationshipId);
  return (
    <>
      <PagePath
        trail={[
          { label: t.customers.title, href: '/kunden' },
          ...(workspace.data
            ? [{ label: workspace.data.name, href: customerPath(relationshipId) }]
            : []),
          // Ist der Bereich selbst die Seite, steht er nur einmal, als aktuelle Seite. LP-01
          // (K5-b.2): Beziehung und Umsetzung haben keine eigene Seite mehr, sie stehen in der Akte;
          // die eigene Sicht steht dort unter Nur für dich.
          ...(area === 'relationship' || area === 'execution'
            ? []
            : area === 'own'
              ? [
                  {
                    label: akte.views.private,
                    href: `${customerPath(relationshipId)}?sicht=privat`,
                  },
                ]
              : current === t.customers.areas[area] && trail.length === 0
                ? []
                : [{ label: t.customers.areas[area], href: customerPath(relationshipId, area) }]),
          ...trail,
        ]}
        current={current}
      />
      {children}
    </>
  );
}
