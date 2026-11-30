import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, schema } from '@reziproq/db';
import {
  briefContentSchemas,
  briefDraftKinds,
  contributionFieldSchema,
  hasBindingCommitment,
} from '@reziproq/shared';
import { generateText } from 'ai';
import { z } from 'zod';
import { estimateTokens, ModelGateway } from '../ai-gateway/model-gateway.js';
import type { AuthContext } from '../auth/auth.guard.js';
import { MeetingsService } from './meetings.service.js';

// BE-01 (K3-c.1, E-K3-17): Der Code ordnet die Beiträge zu und legt die Anfragen mit einer Frage als
// Vorlage an. Das Modell formuliert danach nur Frage und Felder jeder Anfrage um. Ohne Modell, bei
// ungültiger Antwort oder einer Frage, die nach einer Zusage klingt, bleibt die Vorlage (G-6).

const system = `Du formulierst Anfragen für Beiträge zu einem Termin zwischen Einkauf und Lieferant.
Je Anfrage: eine kurze, konkrete Frage an die genannte Person und höchstens vier Felder, die genau
abfragen, was im Termin gebraucht wird (Bezeichnung, Einheit, Hinweis). Erfinde keine Zahlen, sage
nichts zu und versprich nichts. Antworte nur mit JSON:
{"requests":[{"key":"…","question":"…","fields":[{"key":"…","label":"…","unit":null,"hint":null}]}]}`;

const outputSchema = z.object({
  requests: z.array(
    z.object({
      key: z.string(),
      question: z.string().trim().min(1).max(600),
      fields: z.array(contributionFieldSchema).min(1).max(4),
    }),
  ),
});

@Injectable()
export class ContributionRequestWriter {
  private readonly logger = new Logger(ContributionRequestWriter.name);

  constructor(
    @Inject(MeetingsService) private readonly meetings: MeetingsService,
    @Inject(ModelGateway) private readonly gateway: ModelGateway,
  ) {}

  /** Anfragen im offenen Entwurf der Agenda dieses Laufs umformulieren */
  async formulate(auth: AuthContext, relationshipId: string, meetingId: string, runId: string) {
    const organization = auth.organization;
    if (!organization) return;
    const draft = await this.meetings.buyer(auth, relationshipId, async (scope) => {
      const [row] = await scope.tx
        .select({ id: schema.aiDraft.id, content: schema.aiDraft.content })
        .from(schema.aiDraft)
        .where(
          and(
            eq(schema.aiDraft.orgId, scope.orgId),
            eq(schema.aiDraft.objectId, meetingId),
            eq(schema.aiDraft.runId, runId),
            eq(schema.aiDraft.kind, briefDraftKinds.agenda),
            eq(schema.aiDraft.status, 'draft'),
          ),
        );
      return row;
    });
    if (!draft) return;
    const agenda = briefContentSchemas.agenda.safeParse(JSON.parse(draft.content)).data;
    if (!agenda) return;
    const requests = agenda.items.flatMap((item) =>
      item.contributions
        .filter((plan) => plan.kind === 'request')
        .map((plan) => ({
          key: `${item.key}-${plan.side}`,
          topic: item.title,
          side: plan.side,
          person: plan.person?.name ?? null,
          title: plan.title,
          question: plan.question,
          fields: plan.fields,
        })),
    );
    if (requests.length === 0) return;
    const prompt = JSON.stringify({ requests });
    let output: z.infer<typeof outputSchema>;
    try {
      const raw = await this.gateway.call(
        { orgId: organization.id, userId: auth.userId, feature: 'contribution_request' },
        async (model) => {
          if (!model) {
            const value = JSON.stringify({
              requests: requests.map(({ key, question, fields }) => ({ key, question, fields })),
            });
            return {
              value,
              usage: {
                inputTokens: estimateTokens(system + prompt),
                outputTokens: estimateTokens(value),
              },
            };
          }
          const result = await generateText({ model, system, prompt, maxOutputTokens: 1500 });
          return {
            value: result.text.trim(),
            usage: {
              inputTokens: result.usage.inputTokens ?? 0,
              outputTokens: result.usage.outputTokens ?? 0,
            },
          };
        },
      );
      const parsed = outputSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) return;
      output = parsed.data;
    } catch (error) {
      this.logger.warn(`Anfragen formulieren: ${(error as Error).name}`);
      return;
    }
    const rewritten = agenda.items.map((item) => ({
      ...item,
      contributions: item.contributions.map((plan) => {
        if (plan.kind !== 'request') return plan;
        const next = output.requests.find((entry) => entry.key === `${item.key}-${plan.side}`);
        if (!next || hasBindingCommitment(next.question)) return plan;
        return { ...plan, question: next.question, fields: next.fields };
      }),
    }));
    await this.meetings.buyer(auth, relationshipId, (scope) =>
      scope.tx
        .update(schema.aiDraft)
        .set({ content: JSON.stringify({ ...agenda, items: rewritten }) })
        .where(and(eq(schema.aiDraft.id, draft.id), eq(schema.aiDraft.status, 'draft'))),
    );
  }
}
