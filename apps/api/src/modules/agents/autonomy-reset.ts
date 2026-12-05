import { currentTime, sql, type TenantTransaction } from '@reziproq/db';
import { levelRank, type WorkerLevel } from '@reziproq/shared';

/**
 * AU-01 Regel 5 (K5-f.3, E-K5-27): Nimmt die Person eine Antwort zurück, die Reziproq selbst
 * gesendet hat, oder korrigiert sie, gilt wieder die vorige Stufe. Vorige Stufe ist die, von der aus
 * das zuletzt angenommene Angebot gehoben hat; ohne Angebot Vorbereiten. Das Angebot trägt Zeitpunkt,
 * Grund und Lauf des Rücksetzens; ein neues Angebot zählt ab dann (AutonomyService.evaluate). Heute
 * nennt den Grund (Frist autonomy_reset). Läuft in der Session der Person.
 */
export async function resetAutonomy(
  tx: TenantTransaction,
  input: {
    orgId: string;
    userId: string;
    agentKey: string;
    runId: string | null;
    reason: 'zurueckgenommen' | 'korrigiert';
  },
): Promise<WorkerLevel | null> {
  const [offer] = (
    await tx.execute<{ id: string; from_level: WorkerLevel }>(sql`
      select id, from_level from autonomy_offer
      where org_id = ${input.orgId} and user_id = ${input.userId}
        and agent_key = ${input.agentKey} and decision = 'angenommen'
      order by decided_at desc nulls last, offered_at desc limit 1`)
  ).rows;
  const previous: WorkerLevel = offer?.from_level ?? 'prepare';
  const [setting] = (
    await tx.execute<{ level: WorkerLevel }>(sql`
      select level from worker_setting
      where org_id = ${input.orgId} and user_id = ${input.userId}
        and agent_key = ${input.agentKey}`)
  ).rows;
  const now = currentTime();
  // Nur senken, nie heben: wer selbst schon tiefer steht, bleibt dort
  if (!setting || levelRank(setting.level) > levelRank(previous)) {
    await tx.execute(sql`
      insert into worker_setting (org_id, user_id, agent_key, level, updated_at)
      values (${input.orgId}, ${input.userId}, ${input.agentKey}, ${previous},
        ${now.toISOString()}::timestamptz)
      on conflict (org_id, user_id, agent_key)
      do update set level = excluded.level, updated_at = excluded.updated_at`);
  }
  if (offer) {
    await tx.execute(sql`
      update autonomy_offer set reset_at = ${now.toISOString()}::timestamptz,
        reset_reason = ${input.reason}, reset_run_id = ${input.runId}
      where id = ${offer.id}`);
  } else {
    // Ohne Angebot (selbst auf Erledigen gestellt): ein Eintrag trägt den Grund für Heute und den
    // Beginn der neuen Zählung
    await tx.execute(sql`
      insert into autonomy_offer (org_id, user_id, agent_key, from_level, to_level, total_n,
        accepted_n, goldset_passed, goldset_total, goldset_at, since, offered_at, decision,
        decided_at, reset_at, reset_reason, reset_run_id)
      values (${input.orgId}, ${input.userId}, ${input.agentKey}, 'prepare', 'do', 0, 0, 0, 0,
        ${now.toISOString()}::timestamptz, ${now.toISOString().slice(0, 10)}::date,
        ${now.toISOString()}::timestamptz, 'angenommen', ${now.toISOString()}::timestamptz,
        ${now.toISOString()}::timestamptz, ${input.reason}, ${input.runId})`);
  }
  return previous;
}
