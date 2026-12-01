import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  hollmann,
  hollmannPeople,
  hollmannStart,
  hollmannSuppliers,
  seedHollmann,
  supplierPeople,
} from './hollmann.js';
import { createTempDatabase } from './testing/temp-database.js';

// DM-01, E-K0-04, G-10 (K1-b.3): Der Demo-Mandant Hollmann ist ein eigener Mandant mit
// synthetischen Personen und den Zahlen der Bildvorlagen; der Seed läuft beliebig oft.
describe('demo:hollmann', () => {
  let temp: Awaited<ReturnType<typeof createTempDatabase>>;
  const query = async <T extends Record<string, unknown>>(statement: ReturnType<typeof sql>) =>
    (await temp.db.execute<T>(statement)).rows;

  beforeAll(async () => {
    temp = await createTempDatabase({ from: 'migrated' });
    await seedHollmann(temp.db, { nodeEnv: 'development' });
    // Ein zweiter Lauf ändert nichts und verdoppelt nichts
    await seedHollmann(temp.db, { nodeEnv: 'development' });
  });

  afterAll(async () => {
    await temp.drop();
  });

  it('bricht im Betrieb ab', async () => {
    await expect(seedHollmann(temp.db, { nodeEnv: 'production' })).rejects.toThrow(/Vorführungen/);
  });

  it('Hollmann ist ein Demo-Mandant mit Uhr Mo 23.11., 07:30 und abgespielten Antworten', async () => {
    const [org] = await query<{ is_demo: boolean; demo_now: Date; ai_mode: string }>(
      sql`select is_demo, demo_now, ai_mode from organization where id = ${hollmann.org.id}`,
    );
    expect(org).toMatchObject({ is_demo: true, ai_mode: 'replay' });
    expect(new Date(org?.demo_now ?? 0).toISOString()).toBe(hollmannStart.toISOString());
    // Alle Organisationen der Geschichte sind Demo-Mandanten: Hollmann, Halder, 16 Lieferanten mit
    // Beziehung und 30 importierte im Portfolio (K2-b.2)
    const [demo] = await query<{ count: number }>(
      sql`select count(*)::int as count from organization where is_demo`,
    );
    expect(Number(demo?.count)).toBe(48);
  });

  it('16 Beziehungen mit 30,1 Mio. € Spend 2026, Rheintal 4,2 Mio. € (Vorlage Beziehungen)', async () => {
    // Beziehungen sind die aktiven (E-K2-10); die importierten Lieferanten stehen nur im Portfolio
    const rows = await query<{ name: string; amount: number }>(sql`
      select o.name, s.amount_cents::bigint as amount
      from relationship r
      join organization o on o.id = r.supplier_org_id
      join relationship_spend s on s.relationship_id = r.id and s.year = 2026
      where r.buyer_org_id = ${hollmann.org.id} and r.status = 'active'`);
    expect(rows).toHaveLength(16);
    expect(rows.reduce((total, row) => total + Number(row.amount), 0)).toBe(3_010_000_000);
    expect(Number(rows.find((row) => row.name === 'Rheintal Elektronik')?.amount)).toBe(
      420_000_000,
    );
    expect(Number(rows.find((row) => row.name === 'Pearl River Components')?.amount)).toBe(
      564_000_000,
    );
  });

  it('Jan-Luka ist SRO von sechs Beziehungen, darunter Rheintal; Sara Ost führt Leiterplatten', async () => {
    const sro = await query<{ name: string }>(sql`
      select o.name from relationship_member m
      join relationship r on r.id = m.relationship_id
      join organization o on o.id = r.supplier_org_id
      where m.user_id = ${hollmannPeople.janLuka.id} and m.team_role = 'sro'
      order by o.name`);
    expect(sro).toHaveLength(6);
    expect(sro.map((row) => row.name)).toContain('Rheintal Elektronik');
    const [lp] = await query<{ lead: string; suppliers: number }>(sql`
      select g.lead_user_id as lead,
        (select count(*)::int from relationship_material_group rg where rg.material_group_id = g.id)
          as suppliers
      from material_group g where g.org_id = ${hollmann.org.id} and g.code = 'LP'`);
    expect(lp).toMatchObject({ lead: hollmannPeople.saraOst.id, suppliers: 5 });
  });

  it('Rheintal hat fünf Personen und einen zweiten Kunden, Halder Maschinenbau, ohne Querfluss', async () => {
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
    const people = await query<{ id: string }>(
      sql`select id from app_user where organization_id = ${rheintal?.id ?? ''} order by id`,
    );
    expect(people.map((row) => row.id)).toEqual(
      [
        supplierPeople.kimKaiser.id,
        supplierPeople.leaBrandt.id,
        supplierPeople.miaKuhn.id,
        supplierPeople.nilsOtt.id,
        supplierPeople.tomWeber.id,
      ].sort(),
    );
    const customers = await query<{ buyer: string }>(sql`
      select b.name as buyer from relationship r join organization b on b.id = r.buyer_org_id
      where r.supplier_org_id = ${rheintal?.id ?? ''} order by b.name`);
    expect(customers.map((row) => row.buyer)).toEqual(['Halder Maschinenbau', 'Hollmann Antriebe']);
  });

  it('JBP Rheintal am Fr 04.12., 10:00 bis 12:00', async () => {
    const [jbp] = await query<{ starts_at: Date; duration_minutes: number; type: string }>(sql`
      select starts_at, duration_minutes, type from meeting
      where owner_org_id = ${hollmann.org.id} and type = 'jbp'`);
    expect(new Date(jbp?.starts_at ?? 0).toISOString()).toBe('2026-12-04T09:00:00.000Z');
    expect(jbp?.duration_minutes).toBe(120);
  });

  it('KI-03: jeder Entwurf im Seed hat zu jeder Aussage eine Quelle, wie createBuyerDraft es verlangt', async () => {
    const drafts = await query<{ id: string; claims: number; missing: number }>(sql`
      select d.id, jsonb_array_length(d.claims)::int as claims,
             (select count(*)::int from jsonb_array_elements(d.claims) c
               where not exists (select 1 from ai_source s
                                  where s.draft_id = d.id and s.claim_key = c ->> 'key')) as missing
        from ai_draft d
       where d.org_id = ${hollmann.org.id} and d.status = 'draft'`);
    expect(drafts.length).toBeGreaterThan(0);
    expect(drafts.filter((draft) => draft.claims === 0 || draft.missing > 0)).toEqual([]);
  });

  it('G-10: nur synthetische Personen; die Demo-Sitzung findet sie, andere Mandanten nicht', async () => {
    const emails = await query<{ email: string }>(sql`
      select u.email from app_user u join organization o on o.id = u.organization_id
      where o.is_demo`);
    expect(emails.length).toBeGreaterThanOrEqual(15);
    expect(emails.every((row) => row.email.endsWith('.example'))).toBe(true);
    const listed = await query<{ id: string }>(sql`select id from app_demo_personen()`);
    expect(listed.map((row) => row.id)).toContain(hollmannPeople.janLuka.id);
    expect(listed.map((row) => row.id)).toContain(supplierPeople.kimKaiser.id);
  });

  // ZQ-01, DM-01 K2 (K2-a.5): Zusagen 2026 zwischen Hollmann und Rheintal wie in L-Ueberblick
  const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal');
  const rates = async () => {
    const rows = await query<{ side: string; kept: number; due: number }>(sql`
      select side, kept, due from commitment_rate
      where relationship_id = ${rheintal?.relationshipId} and year = 2026 order by side`);
    return Object.fromEntries(
      rows.map((row) => [
        row.side,
        `${row.kept}/${row.due} ${Math.round((100 * row.kept) / row.due)} %`,
      ]),
    );
  };

  it('Zusagequote 2026: Hollmann 9 von 10 (90 %), Rheintal 7 von 9 (78 %)', async () => {
    expect(await rates()).toEqual({ buyer: '9/10 90 %', supplier: '7/9 78 %' });
    // 16 gehaltene Zusagen; zuletzt gehalten hat Hollmann die Abrufmengen
    const [last] = await query<{ title: string; side: string }>(sql`
      select title, side from commitment
      where relationship_id = ${rheintal?.relationshipId} and status = 'kept'
      order by done_at desc limit 1`);
    expect(last).toEqual({ title: 'Abrufmengen 6 Monate im Voraus', side: 'buyer' });
    const [kept] = await query<{ n: number }>(sql`
      select count(*)::int as n from commitment
      where relationship_id = ${rheintal?.relationshipId} and status = 'kept'`);
    expect(kept?.n).toBe(16);
  });

  it('sechs offene Zusagen wie in der Akte; die Musterteile hat Rheintal noch nicht bestätigt', async () => {
    const open = await query<{
      title: string;
      side: string;
      owner_name: string;
      due_on: string;
      confirm_state: string;
    }>(sql`
      select title, side, owner_name, due_on::text, confirm_state from commitment
      where relationship_id = ${rheintal?.relationshipId} and status = 'open'
      order by due_on, title`);
    expect(open).toEqual([
      {
        title: '8D-Bericht Charge 4711',
        side: 'supplier',
        owner_name: 'Nils Ott',
        due_on: '2026-11-05',
        confirm_state: 'both_confirmed',
      },
      {
        title: 'Beitrag Machbarkeit Lieferzeit',
        side: 'supplier',
        owner_name: 'Tom Weber',
        due_on: '2026-11-27',
        confirm_state: 'both_confirmed',
      },
      {
        title: 'Musterteile Starrflex liefern',
        side: 'supplier',
        owner_name: 'Kim Kaiser',
        due_on: '2026-12-15',
        confirm_state: 'buyer_confirmed',
      },
      {
        title: 'Prognose monatlich teilen',
        side: 'buyer',
        owner_name: 'Ida Roth',
        due_on: '2026-12-15',
        confirm_state: 'both_confirmed',
      },
      {
        title: 'Prognose 2028 teilen',
        side: 'buyer',
        owner_name: 'Ida Roth',
        due_on: '2027-01-31',
        confirm_state: 'both_confirmed',
      },
      {
        title: 'Abnahmeplan SMT-Linie',
        side: 'supplier',
        owner_name: 'Kim Kaiser',
        due_on: '2027-02-28',
        confirm_state: 'both_confirmed',
      },
    ]);
    // Herkunft: Feedback-Lücke und Gemeinsamer Plan 2026
    const origins = await query<{
      title: string;
      source_type: string | null;
      in_plan: boolean;
    }>(sql`
      select title, source_type, jbp_id is not null as in_plan from commitment
      where relationship_id = ${rheintal?.relationshipId}
        and title in ('Prognose monatlich teilen', 'Abnahmeplan SMT-Linie') order by title`);
    expect(origins).toEqual([
      { title: 'Abnahmeplan SMT-Linie', source_type: null, in_plan: true },
      { title: 'Prognose monatlich teilen', source_type: 'feedback', in_plan: false },
    ]);
  });

  it('T2-05: Eine verfehlte Zusage von Rheintal senkt die Quote von 78 auf 70 % (7 von 10); eine nur einseitig bestätigte zählt nicht', async () => {
    const mark = (title: string, status: 'missed' | 'open') =>
      temp.db.execute(sql`
        update commitment set status = ${status}, done_at = ${status === 'missed' ? hollmannStart : null}
        where relationship_id = ${rheintal?.relationshipId} and title = ${title}`);
    try {
      await mark('8D-Bericht Charge 4711', 'missed');
      expect((await rates()).supplier).toBe('7/10 70 %');
      // Nur von Hollmann bestätigt: zählt nicht, auch wenn sie verfehlt ist
      await mark('Musterteile Starrflex liefern', 'missed');
      expect((await rates()).supplier).toBe('7/10 70 %');
    } finally {
      await mark('8D-Bericht Charge 4711', 'open');
      await mark('Musterteile Starrflex liefern', 'open');
    }
    expect(await rates()).toEqual({ buyer: '9/10 90 %', supplier: '7/9 78 %' });
  });

  // BZ-01, DM-01 (K2-b.2): Portfolio für die Seite Lieferanten (Vorlagen Lieferanten, K2-Segmente)
  it('Portfolio: 46 Lieferanten, 16 aktive Beziehungen; Segmentmodell 2 × 2 Versorgungsrisiko × Wertbeitrag', async () => {
    const [counts] = await query<{ total: number; active: number }>(sql`
      select count(*)::int as total, count(*) filter (where status = 'active')::int as active
      from relationship where buyer_org_id = ${hollmann.org.id} and status <> 'ended'`);
    expect(counts).toEqual({ total: 46, active: 16 });
    const [model] = await query<{
      grid_size: number;
      impact_label: string;
      quality_label: string;
    }>(sql`
      select grid_size, impact_label, quality_label from segment_model
      where org_id = ${hollmann.org.id} and status = 'active'`);
    expect(model).toEqual({
      grid_size: 2,
      impact_label: 'Versorgungsrisiko',
      quality_label: 'Wertbeitrag',
    });
  });

  it('Segmente wie K2-Segmente: 8, 9, 9, 12 mit 18,4 / 4,3 / 9,1 / 6,2 Mio. €; 8 ohne Bewertung', async () => {
    const segments = await query<{ name: string; count: number; spend: number }>(sql`
      select t.name, count(*)::int as count, sum(s.amount_cents)::bigint as spend
      from relationship r
      -- Je Beziehung die jüngste Entscheidung (Rheintal: 2026 und 2027, K2-e.1)
      join segment_decision d on d.relationship_id = r.id and d.scope = 'total'
        and d.version = (select max(x.version) from segment_decision x
          where x.relationship_id = r.id and x.scope = 'total')
      join segment_model m on m.org_id = r.buyer_org_id and m.status = 'active'
      join segment_type t on t.model_id = m.id
        and t.impact_level = d.ist_impact_level and t.quality_level = d.ist_quality_level
      join relationship_spend s on s.relationship_id = r.id and s.year = 2026
      where r.buyer_org_id = ${hollmann.org.id}
      group by t.name order by t.name`);
    expect(segments.map((row) => [row.name, row.count, Number(row.spend) / 100_000_000])).toEqual([
      ['Absichern', 12, 6.2],
      ['Entwickeln', 9, 4.3],
      ['Hebeln', 9, 9.1],
      ['Strategisch', 8, 18.4],
    ]);
    const unrated = await query<{ name: string }>(sql`
      select o.name from relationship r join organization o on o.id = r.supplier_org_id
      where r.buyer_org_id = ${hollmann.org.id}
        and not exists (select 1 from segment_decision d where d.relationship_id = r.id)`);
    expect(unrated).toHaveLength(8);
    expect(unrated.map((row) => row.name)).toContain('Pearl River Components');
  });

  it('Kessler ist strittig: drei Bewertungen der Runde 2027, Qualität 25, 75, 100, nach der Entscheidung', async () => {
    const kessler = hollmannSuppliers.find((entry) => entry.key === 'kessler')?.relationshipId;
    const ratings = await query<{ ist: number; submitted_at: Date; status: string }>(sql`
      select r.ist, r.submitted_at, a.status from rating r
      join rating_assignment a on a.id = r.assignment_id
      join segmentation_round ro on ro.id = a.round_id
      where a.relationship_id = ${kessler} and r.criterion_key = 'qualitaet' and ro.status = 'open'
      order by r.ist`);
    expect(ratings.map((row) => row.ist)).toEqual([25, 75, 100]);
    expect(ratings.every((row) => row.status === 'submitted')).toBe(true);
    const [decision] = await query<{ decided_at: Date }>(sql`
      select decided_at from segment_decision where relationship_id = ${kessler}
      order by version desc limit 1`);
    for (const row of ratings) {
      expect(new Date(row.submitted_at) > new Date(decision?.decided_at ?? 0)).toBe(true);
    }
  });

  it('acht Fokuslieferanten; Zusagequoten der Vorlage; offene Zusagen bei 11 Beziehungen', async () => {
    const [focus] = await query<{ n: number }>(sql`
      select count(*)::int as n from relationship_side
      where org_id = ${hollmann.org.id} and is_focus`);
    expect(focus?.n).toBe(8);
    const quotas = await query<{ name: string; side: string; kept: number; due: number }>(sql`
      select o.name, q.side, q.kept, q.due from commitment_rate q
      join relationship r on r.id = q.relationship_id
      join organization o on o.id = r.supplier_org_id
      where r.buyer_org_id = ${hollmann.org.id} and q.year = 2026 and q.due > 0`);
    const percent = (name: string, side: string) => {
      const row = quotas.find((entry) => entry.name === name && entry.side === side);
      return row ? Math.round((100 * row.kept) / row.due) : null;
    };
    expect([
      ['Silesia Guss', percent('Silesia Guss', 'buyer'), percent('Silesia Guss', 'supplier')],
      [
        'Kessler Präzision',
        percent('Kessler Präzision', 'buyer'),
        percent('Kessler Präzision', 'supplier'),
      ],
      [
        'Alpen Kunststofftechnik',
        percent('Alpen Kunststofftechnik', 'buyer'),
        percent('Alpen Kunststofftechnik', 'supplier'),
      ],
      [
        'Lombardia Fonderie',
        percent('Lombardia Fonderie', 'buyer'),
        percent('Lombardia Fonderie', 'supplier'),
      ],
      ['Alpen Sensorik', percent('Alpen Sensorik', 'buyer'), percent('Alpen Sensorik', 'supplier')],
      ['Moravia Plast', percent('Moravia Plast', 'buyer'), percent('Moravia Plast', 'supplier')],
      [
        'Pearl River Components',
        percent('Pearl River Components', 'buyer'),
        percent('Pearl River Components', 'supplier'),
      ],
    ]).toEqual([
      ['Silesia Guss', 100, 60],
      ['Kessler Präzision', 88, 80],
      ['Alpen Kunststofftechnik', 100, 92],
      ['Lombardia Fonderie', 83, 86],
      ['Alpen Sensorik', 100, 100],
      ['Moravia Plast', 75, 67],
      ['Pearl River Components', null, null],
    ]);
    const [open] = await query<{ n: number }>(sql`
      select count(distinct c.relationship_id)::int as n from commitment c
      join relationship r on r.id = c.relationship_id
      where r.buyer_org_id = ${hollmann.org.id} and r.status = 'active' and c.status = 'open'`);
    expect(open?.n).toBe(11);
  });

  it('K2-b.3: Hinweis Silesia „Liefertreue 86 %“ in Arbeit bei Jan-Luka, belegt aus der Scorecard', async () => {
    const silesia = hollmannSuppliers.find((entry) => entry.key === 'silesia');
    const hints = await query<{
      rule_key: string;
      status: string;
      severity: string;
      owner_user_id: string;
      fingerprint: string;
      kpi: string | null;
    }>(sql`
      select h.rule_key, h.status, h.severity, h.owner_user_id, h.fingerprint,
        h.evidence -> 'refs' -> 0 ->> 'objectId' as kpi
      from hint h where h.org_id = ${hollmann.org.id} order by h.rule_key`);
    // Drei Lagen, alle übernommen; offen ist keine, Heute bleibt wie im Drehbuch K1
    expect(hints.map((row) => [row.rule_key, row.status, row.severity])).toEqual([
      ['performance_drop', 'in_progress', 'high'],
      ['supplier_commitment_overdue', 'in_progress', 'medium'],
      ['unexplained_deviation', 'in_progress', 'medium'],
    ]);
    expect(hints.every((row) => row.owner_user_id === hollmannPeople.janLuka.id)).toBe(true);
    const drop = hints.find((row) => row.rule_key === 'performance_drop');
    expect(drop?.fingerprint).toBe(`${drop?.kpi}#high`);
    // Die Regel braucht drei Monate unter Ziel und schlechter werdend (KI-16)
    const values = await query<{ period: string; value: string; target: string; name: string }>(sql`
      select v.period::text, v.value::text, k.target::text, k.name
      from kpi_value v join scorecard_kpi k on k.id = v.kpi_id
      where k.id = ${drop?.kpi}::uuid order by v.period`);
    expect(values.map((row) => [row.period, Number(row.value)])).toEqual([
      ['2026-08-01', 91],
      ['2026-09-01', 89],
      ['2026-10-01', 86],
    ]);
    expect(values.every((row) => row.name === 'Liefertreue' && Number(row.target) === 95)).toBe(
      true,
    );
    const [card] = await query<{ status: string; plan: string; relationship_id: string }>(sql`
      select s.status, j.status as plan, s.relationship_id from scorecard s
      join jbp j on j.id = s.jbp_id
      where s.id = (select scorecard_id from scorecard_kpi where id = ${drop?.kpi}::uuid)`);
    expect(card).toEqual({
      status: 'signed',
      plan: 'approved',
      relationship_id: silesia?.relationshipId,
    });
  });

  it('K2-b.3: Segmente aus der Runde 2026 mit Bewertungen; Fokus mit Begründung (FS-01)', async () => {
    const [round] = await query<{ status: string; assignments: number; ratings: number }>(sql`
      select sr.status,
        (select count(*)::int from rating_assignment a where a.round_id = sr.id) as assignments,
        (select count(*)::int from rating v join rating_assignment a on a.id = v.assignment_id
          where a.round_id = sr.id) as ratings
      from segmentation_round sr
      where sr.org_id = ${hollmann.org.id} and sr.name = 'Bewertungsrunde 2026'`);
    expect(round).toEqual({ status: 'closed', assignments: 15, ratings: 60 });
    // Jede aktive Beziehung mit Segment hat Bewertungen außer Spend (Regel „Segment nur aus Spend“)
    const [unrated] = await query<{ n: number }>(sql`
      select count(*)::int as n from segment_decision d
      join relationship r on r.id = d.relationship_id
      where r.buyer_org_id = ${hollmann.org.id} and r.status = 'active' and d.scope = 'total'
        and not exists (select 1 from rating v join rating_assignment a on a.id = v.assignment_id
          where a.relationship_id = d.relationship_id and v.criterion_key <> 'spend'
            and v.ist is not null)`);
    expect(unrated?.n).toBe(0);
    const reasons = await query<{ reason: string | null }>(sql`
      select focus_reason as reason from relationship_side
      where org_id = ${hollmann.org.id} and is_focus`);
    expect(reasons).toHaveLength(8);
    expect(reasons.every((row) => (row.reason ?? '').trim().length >= 20)).toBe(true);
  });

  // AK-01 (K2-f.1, E-K2-36, Vorlage K2-Feedback): drei Wellen mit Rheintal; Ergebnisse wie
  // app_survey_reveal, Zusage und Thema im Plan aus der Lücke bei der Transparenz
  it('Feedback mit Rheintal: Jahres-Feedback aufgedeckt, Puls Herbst läuft mit 4 von 5 und 1 von 5', async () => {
    const waves = await query<{
      id: string;
      kind: string;
      due_date: string;
      revealed: boolean;
      buyer: string;
      supplier: string;
    }>(sql`
      select w.id, w.kind, w.due_date::text as due_date, w.revealed_at is not null as revealed,
        (select count(*) filter (where p.completed_at is not null) || '/' || count(*)
          from survey_participant p where p.wave_id = w.id and p.side = 'buyer') as buyer,
        (select count(*) filter (where p.completed_at is not null) || '/' || count(*)
          from survey_participant p where p.wave_id = w.id and p.side = 'supplier') as supplier
      from survey_wave w where w.relationship_id = ${rheintal?.relationshipId}
      order by w.created_at`);
    expect(waves.map(({ id: _id, ...wave }) => wave)).toEqual([
      { kind: 'pulse', due_date: '2026-03-27', revealed: true, buyer: '5/5', supplier: '4/4' },
      { kind: 'annual', due_date: '2026-10-09', revealed: true, buyer: '9/9', supplier: '8/8' },
      { kind: 'pulse', due_date: '2026-11-28', revealed: false, buyer: '4/5', supplier: '1/5' },
    ]);
    // Jan-Lukas Antwort fehlt; Antworten gibt es im Herbst 4 und 1, Ergebnisse keine
    const [mine] = await query<{ completed: boolean }>(sql`
      select completed_at is not null as completed from survey_participant
      where wave_id = ${waves[2]?.id} and email = ${hollmannPeople.janLuka.email}`);
    expect(mine).toEqual({ completed: false });
    const [autumn] = await query<{ responses: number; results: number }>(sql`
      select (select count(*)::int from survey_response where wave_id = ${waves[2]?.id}) as responses,
        (select count(*)::int from survey_result where wave_id = ${waves[2]?.id}) as results`);
    expect(autumn).toEqual({ responses: 5, results: 0 });

    // Fragen zur Transparenz wie in der Vorlage: 3,9 zu 2,6; 4,2 zu 3,4; 4,2 zu 3,6
    const annual = waves[1]?.id;
    const questions = await query<{ label_de: string; side: string; ist: string; n: number }>(sql`
      select label_de, side, ist_mean::text as ist, n from survey_result
      where wave_id = ${annual} and dimension = 'transparency' and question_key is not null
      order by question_key, side`);
    expect(questions).toEqual([
      { label_de: 'Änderungen werden rechtzeitig angekündigt.', side: 'buyer', ist: '4.22', n: 9 },
      {
        label_de: 'Änderungen werden rechtzeitig angekündigt.',
        side: 'supplier',
        ist: '3.38',
        n: 8,
      },
      { label_de: 'Wir kennen die Pläne des anderen.', side: 'buyer', ist: '4.22', n: 9 },
      { label_de: 'Wir kennen die Pläne des anderen.', side: 'supplier', ist: '3.63', n: 8 },
      { label_de: 'Prognosen werden früh geteilt.', side: 'buyer', ist: '3.89', n: 9 },
      { label_de: 'Prognosen werden früh geteilt.', side: 'supplier', ist: '2.63', n: 8 },
    ]);

    // Jede Zeile wie app_survey_reveal: Mittel je Seite und Dimension über alle Antworten
    const mismatches = await query<{ wave_id: string; side: string; dimension: string }>(sql`
      with answer as (
        select r.wave_id, r.side, q->>'dimension' as dim,
          (r.answers->(q->>'key')->>'current')::numeric as ist
        from survey_response r
        join survey_wave w on w.id = r.wave_id
        join survey_template t on t.id = w.template_id
        cross join lateral jsonb_array_elements(t.questions) q
        where w.relationship_id = ${rheintal?.relationshipId} and w.revealed_at is not null
      ), expected as (
        select wave_id, side, dim, round(avg(ist), 2) as ist from answer group by wave_id, side, dim
      )
      select e.wave_id, e.side, e.dim as dimension from expected e
      left join survey_result s on s.wave_id = e.wave_id and s.side = e.side
        and s.dimension = e.dim and s.function is null and s.question_key is null
      where s.ist_mean is distinct from e.ist`);
    expect(mismatches).toEqual([]);
    const [transparency] = await query<{ id: string; buyer: string; supplier: string }>(sql`
      select b.id, b.ist_mean::text as buyer, s.ist_mean::text as supplier
      from survey_result b join survey_result s on s.wave_id = b.wave_id
        and s.dimension = b.dimension and s.side = 'supplier' and s.function is null
        and s.question_key is null
      where b.wave_id = ${annual} and b.dimension = 'transparency' and b.side = 'buyer'
        and b.function is null and b.question_key is null`);
    expect(transparency).toMatchObject({ buyer: '4.11', supplier: '3.21' });

    // Daraus geworden: Zusage von Ida Roth und Thema von Rheintal im Gemeinsamen Plan
    const [forecast] = await query<{ source_ref: string }>(sql`
      select source_ref from commitment
      where relationship_id = ${rheintal?.relationshipId} and title = 'Prognose monatlich teilen'`);
    expect(forecast?.source_ref).toBe(transparency?.id);
    const topics = await query<{ title: string; side: string; created_by_name: string }>(sql`
      select title, side, created_by_name from jbp_topic where survey_wave_id = ${annual}`);
    expect(topics).toEqual([
      { title: 'Prognosen früher teilen', side: 'supplier', created_by_name: 'Kim Kaiser' },
    ]);
    // Freitext von Rheintal: 6 von 8 mit Text, als Zusammenfassung übernommen
    const [texts] = await query<{ count: number }>(sql`
      select count(*)::int as count from survey_free_text
      where wave_id = ${annual} and side = 'supplier'`);
    expect(texts?.count).toBe(6);
    const [themes] = await query<{ status: string; content: string }>(sql`
      select status, content from ai_draft
      where kind = 'feedback_themes' and object_id = ${annual}`);
    expect(themes?.status).toBe('accepted');
    expect(themes?.content.split('\n')).toHaveLength(4);
  });

  it('WK-01 (K4-b.1, E-K4-9): 412 von 600 T€ EBIT gesichert, je Quartal der Bestätigung 64/98/141/109 und je Beziehung wie in der Vorlage; Preis Leiterplatten Q3 in Prüfung, 8 % über Plan', async () => {
    const sums = await query<{ value_type: string; state: string; cents: string }>(sql`
      select b.value_type, b.state, sum(b.value_cents)::text as cents
      from value_booking b join relationship r on r.id = b.relationship_id
      where r.buyer_org_id = ${hollmann.org.id}
      group by b.value_type, b.state order by b.value_type, b.state`);
    // Oktober und November offen: gebucht aus Bestellungen (Leiterplatten 11,47, Nordwerk 6, Silesia 7)
    expect(sums).toEqual([
      { value_type: 'cash', state: 'bestaetigt', cents: String(120_000_00) },
      { value_type: 'cost_avoidance', state: 'bestaetigt', cents: String(85_000_00) },
      { value_type: 'ebit', state: 'bestaetigt', cents: String(412_000_00) },
      { value_type: 'ebit', state: 'gebucht', cents: String(24_470_00) },
      { value_type: 'ebit', state: 'in_pruefung', cents: String(23_990_00) },
    ]);
    const [target] = await query<{ cents: string }>(sql`
      select sum(ebit_target_cents)::text as cents from relationship_ebit_target
      where org_id = ${hollmann.org.id} and year = 2026`);
    expect(target?.cents).toBe(String(600_000_00));
    // E-K4-9: gesichert zählt im Quartal der Bestätigung (Vorlage Uebersicht: Q4 bis heute 109)
    const byQuarter = await query<{ quarter: string; cents: string }>(sql`
      select to_char(confirmed_at at time zone 'Europe/Berlin', 'YYYY-"Q"Q') as quarter,
        sum(value_cents)::text as cents
      from value_booking b join relationship r on r.id = b.relationship_id
      where r.buyer_org_id = ${hollmann.org.id} and value_type = 'ebit' and state = 'bestaetigt'
      group by 1 order by 1`);
    expect(byQuarter.map((row) => [row.quarter, Number(row.cents) / 100_000])).toEqual([
      ['2026-Q1', 64],
      ['2026-Q2', 98],
      ['2026-Q3', 141],
      ['2026-Q4', 109],
    ]);
    const byRelationship = await query<{ key: string; cents: string }>(sql`
      select relationship_id::text as key, sum(value_cents)::text as cents from value_booking
      where value_type = 'ebit' and state = 'bestaetigt' group by 1`);
    const secured = (key: string) =>
      Number(
        byRelationship.find(
          (row) => row.key === hollmannSuppliers.find((entry) => entry.key === key)?.relationshipId,
        )?.cents ?? 0,
      ) / 100_000;
    expect(
      ['nordwerk', 'rheintal', 'silesia', 'lombardia', 'baltic', 'kessler', 'pearlRiver'].map(
        secured,
      ),
    ).toEqual([96, 74, 58, 26, 18, 0, 0]);
    expect(
      [
        'saar',
        'alpenSensorik',
        'alpenKunststoff',
        'moravia',
        'weser',
        'moldau',
        'hanse',
        'donau',
        'elbe',
      ].reduce((sum, key) => sum + secured(key), 0),
    ).toBe(140);
    // Rechenweg der Mappe: (12,34 € − Preis neu) × Menge je Monat, Ersparnis je Stück sinkt
    const circuits = await query<{
      month: string;
      cents: string;
      inputs: Record<string, string>;
    }>(sql`
      select to_char(b.month, 'YYYY-MM') as month, b.value_cents::text as cents, b.inputs
      from value_booking b join initiative i on i.id = b.initiative_id
      where i.title = 'Preis Leiterplatten' and b.state = 'in_pruefung' order by b.month`);
    expect(circuits.map((row) => [row.month, Number(row.cents) / 100])).toEqual([
      ['2026-07', 8190],
      ['2026-08', 8050],
      ['2026-09', 7750],
    ]);
    // Vorlage W-Pruefung: 11,95 €, 11,99 €, 12,03 € je Stück, die Ersparnis sinkt von 0,39 auf 0,31 €
    expect(circuits.map((row) => 1234 - Number(row.inputs.price_new))).toEqual([39, 35, 31]);
    // „8 % über Plan“: Januar bis Juni und Juli bis September gegen die Planwerte
    const [plan] = await query<{ first: string; third: string }>(sql`
      select
        (sum(value_cents) filter (where kind = 'actual' and month < '2026-07-01'))::float
          / sum(value_cents) filter (where kind = 'plan' and month < '2026-07-01') as first,
        (sum(value_cents) filter (where kind = 'actual' and month between '2026-07-01' and '2026-09-01'))::float
          / sum(value_cents) filter (where kind = 'plan' and month between '2026-07-01' and '2026-09-01') as third
      from initiative_value v join initiative i on i.id = v.initiative_id
      where i.title = 'Preis Leiterplatten'`);
    expect(Math.round((Number(plan?.first) - 1) * 100)).toBe(8);
    expect(Math.round((Number(plan?.third) - 1) * 100)).toBe(8);
  });

  it('WK-01 (K4-d.1, E-K4-3, E-K4-20): Reibung bei Rheintal, 23 Eilabrufe in 12 Monaten, ≈ 70 bis 100 T€; Kostensätze je Ereignisart als Version 1', async () => {
    const rheintal = hollmannSuppliers.find((entry) => entry.key === 'rheintal')?.relationshipId;
    const [rush] = await query<{ count: number; low: string; high: string; last: string }>(sql`
      select count(*)::int as count, sum(low_cents)::text as low, sum(high_cents)::text as high,
        max(occurred_at at time zone 'Europe/Berlin')::date::text as last
      from friction_event
      where relationship_id = ${rheintal} and kind = 'eilabruf'
        and occurred_at > timestamptz '2026-11-23 08:00+01' - interval '12 months'`);
    expect(rush).toEqual({ count: 23, low: '7001200', high: '10000400', last: '2026-11-19' });
    expect(Math.round(Number(rush?.low) / 100_000)).toBe(70);
    expect(Math.round(Number(rush?.high) / 100_000)).toBe(100);
    // Alle mit weniger als 10 Tagen Vorlauf; der letzte ist Baureihe X mit 6 Tagen
    const [last] = await query<{ lead_days: number; reference: string }>(sql`
      select lead_days, reference from friction_event
      where relationship_id = ${rheintal} and kind = 'eilabruf'
      order by occurred_at desc limit 1`);
    expect(last).toEqual({ lead_days: 6, reference: 'Baureihe X' });
    const rates = await query<{ kind: string; version: number }>(sql`
      select kind, version from friction_rate where org_id = ${hollmann.org.id} order by kind`);
    expect(rates).toEqual([
      { kind: 'abrufaenderung', version: 1 },
      { kind: 'eilabruf', version: 1 },
      { kind: 'reklamation', version: 1 },
      { kind: 'wartezeit', version: 1 },
    ]);
  });
});
