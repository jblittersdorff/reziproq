import { randomUUID } from 'node:crypto';
import { sql, type TenantTransaction } from '@reziproq/db';
import type { RoutineReplyContent } from '@reziproq/shared';

// AU-01 (K5-f.4, DM-01 „Autonomie wird verdient“, Vorlage K5-Autonomie): „Annahmequote setzen“.
// Jan-Luka hat in den acht Wochen vor der Demo-Uhr 46 Routineantworten an Rheintal entschieden:
// Empfang bestätigen 24 von 24 unverändert, Termin bestätigen 21 von 22 (eine angepasst). Das
// Angebot entsteht wie im Betrieb, wenn Heute rechnet (AutonomyService). Ein zweites Einspielen
// ersetzt die Entwürfe der Regie, die Zahl bleibt 46.

const day = 86_400_000;
const model = 'regie';

export async function seedAutonomyQuota(
  tx: TenantTransaction,
  input: { orgId: string; userId: string; relationshipId: string; now: Date },
): Promise<number> {
  await tx.execute(sql`
    delete from ai_draft
    where org_id = ${input.orgId} and created_by = ${input.userId} and model = ${model}
      and kind in ('routine_receipt', 'routine_meeting')`);
  const start = input.now.getTime() - 55 * day;
  const step = (54 * day) / 45;
  for (let index = 0; index < 46; index += 1) {
    const kind = index < 24 ? 'routine_receipt' : 'routine_meeting';
    const decidedAt = new Date(start + index * step);
    const createdAt = new Date(decidedAt.getTime() - 20 * 60_000);
    const content: RoutineReplyContent = {
      to: 'kim.kaiser@rheintal.example',
      toName: 'Kim Kaiser',
      subject: kind === 'routine_receipt' ? 'Re: Unterlagen' : 'Re: Termin',
      text:
        kind === 'routine_receipt'
          ? 'Hallo Kim,\n\ndanke, ist angekommen. Wir schauen es uns an und melden uns, falls etwas fehlt.\n\nViele Grüße\nJan-Luka'
          : 'Hallo Kim,\n\ndanke, der Termin passt. Bis dann.\n\nViele Grüße\nJan-Luka',
      mailId: randomUUID(),
    };
    await tx.execute(sql`
      insert into ai_draft (org_id, relationship_id, kind, object_type, object_id, subject, content,
        model, status, edited, author_kind, created_by, created_at, decided_by, decided_at)
      values (${input.orgId}, ${input.relationshipId}, ${kind}, 'filed_mail', ${content.mailId},
        ${content.subject}, ${JSON.stringify(content)}, ${model}, 'accepted', ${index === 45},
        'mit_reziproq', ${input.userId}, ${createdAt.toISOString()}::timestamptz, ${input.userId},
        ${decidedAt.toISOString()}::timestamptz)`);
  }
  return 46;
}
