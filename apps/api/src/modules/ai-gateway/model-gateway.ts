import { ForbiddenException, Inject, Injectable, Logger } from '@nestjs/common';
import { and, currentTime, eq, schema, sql, systemTime } from '@reziproq/db';
import {
  type AiFeature,
  type AiMode,
  aiFeatureClasses,
  type DueItem,
  orgWorkerState,
  workerOfFeature,
} from '@reziproq/shared';
import type { LanguageModel } from 'ai';
import { createLanguageModel } from '../../common/ai-language-model.js';
import { TenantDatabase } from '../../common/database.module.js';
import { env } from '../../config/env.js';
import { readAiSettings } from './ai-settings.js';
import {
  BudgetExhaustedError,
  ContextRejectedError,
  RegionRejectedError,
  WorkerDisabledError,
} from './gateway-errors.js';
import {
  isNoRecording,
  type RecordingStore,
  recordingModel,
  type StoredRecording,
} from './recording.js';
import {
  costMicrocents,
  type GatewayProvider,
  isEuRegion,
  modelIdFor,
  regionFor,
} from './routing.js';

export interface GatewayContext {
  orgId: string;
  /** Wer den Aufruf auslöst; nur für die Mandanten-Session, nicht gespeichert. */
  userId: string;
  feature: AiFeature;
  runId?: string;
  /**
   * LP-01 (K5-a.3): die Beziehung, aus der der Lauf seinen Kontext hat. Beim Lieferanten Pflicht
   * (genau eine, die eigene); beim Käufer, wenn angegeben, ebenfalls eine eigene.
   */
  relationshipId?: string;
}

export interface GatewayUsage {
  inputTokens: number;
  outputTokens: number;
}

/** Anbieter aus der Umgebung: test → fake, bedrock → bedrock_eu. */
export function gatewayProvider(): GatewayProvider {
  if (env.AI_PROVIDER === 'bedrock') return 'bedrock_eu';
  if (env.AI_PROVIDER === 'anthropic') return 'anthropic';
  return 'fake';
}

/** Grobe Schätzung für das Testmodell: etwa vier Zeichen je Token. */
export const estimateTokens = (text: string) => Math.ceil(text.length / 4);

/**
 * KI-01: Jeder Modellaufruf läuft hier durch. Das Gateway wählt das Modell nach Funktion, lehnt
 * Aufrufe außerhalb der EU ab, stoppt bei erreichtem Monatsbudget und schreibt je Aufruf genau eine
 * Zeile in model_call. Ins Protokoll kommen nie Eingaben oder Antworten.
 */
@Injectable()
export class ModelGateway {
  private readonly logger = new Logger('KI-Gateway');
  private readonly models = new Map<string, Promise<LanguageModel | null>>();

  constructor(@Inject(TenantDatabase) private readonly tenant: TenantDatabase) {}

  private modelFor(modelId: string) {
    let model = this.models.get(modelId);
    if (!model) {
      model = createLanguageModel(modelId);
      this.models.set(modelId, model);
    }
    return model;
  }

  /** Verbrauch des laufenden Monats in Mikrocent */
  async monthMicrocents(context: Pick<GatewayContext, 'orgId' | 'userId'>) {
    return this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      async (tx) => {
        const [row] = await tx
          .select({
            total: sql<string>`coalesce(sum(${schema.modelCall.costMicrocents}), 0)`,
          })
          .from(schema.modelCall)
          .where(
            and(
              eq(schema.modelCall.orgId, context.orgId),
              sql`${schema.modelCall.createdAt} >= date_trunc('month', app_now())`,
            ),
          );
        return Number(row?.total ?? 0);
      },
      { readOnly: true },
    );
  }

  private async record(
    context: GatewayContext,
    entry: {
      modelClass: (typeof aiFeatureClasses)[AiFeature];
      provider: GatewayProvider;
      modelId: string;
      region: string;
      outcome: 'ok' | 'failed' | 'rejected_region' | 'rejected_budget' | 'rejected_context';
      usage?: GatewayUsage;
      latencyMs?: number;
    },
  ) {
    const usage = entry.usage ?? { inputTokens: 0, outputTokens: 0 };
    await this.tenant.run({ userId: context.userId, organizationId: context.orgId }, (tx) =>
      tx.insert(schema.modelCall).values({
        orgId: context.orgId,
        runId: context.runId ?? null,
        feature: context.feature,
        modelClass: entry.modelClass,
        provider: entry.provider,
        modelId: entry.modelId,
        region: entry.region,
        outcome: entry.outcome,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        costMicrocents:
          entry.outcome === 'ok' ? costMicrocents(entry.modelId, entry.modelClass, usage) : 0,
        latencyMs: entry.latencyMs ?? 0,
      }),
    );
  }

  /** Prüft die Freigabe vor jedem Modellschritt und liefert dessen Abrechnung. */
  async beginStep(context: GatewayContext) {
    const modelClass = aiFeatureClasses[context.feature];
    const provider = gatewayProvider();
    const modelId = modelIdFor(provider, modelClass);
    const region = regionFor(provider, modelId, env.AWS_REGION);
    const base = { modelClass, provider, modelId, region };

    // E-K3-39: Außerhalb der EU nur Demo-Mandanten (synthetische Daten, G-10) und nie im Betrieb;
    // PLT-12 erlaubt die Anthropic-API nur mit Beispieldaten. Die Region steht im Protokoll.
    if (!isEuRegion(region) && !(await this.demoOutsideEu(context))) {
      this.logger.warn(
        JSON.stringify({ abgelehnt: 'region', region, funktion: context.feature, modelId }),
      );
      await this.record(context, { ...base, outcome: 'rejected_region' });
      throw new RegionRejectedError(region);
    }

    // LP-01 (K5-a.3): technisch, nicht per Anweisung. Zwischen Kundenakten fließt nichts.
    if (!(await this.contextAllowed(context))) {
      this.logger.warn(JSON.stringify({ abgelehnt: 'kontext', funktion: context.feature }));
      await this.record(context, { ...base, outcome: 'rejected_context' });
      throw new ContextRejectedError();
    }

    const settings = await this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      (tx) => readAiSettings(tx, context.orgId),
      { readOnly: true },
    );
    // MA-01 (K1-f): Gehört die Funktion zu einer Aufgabe, die die Organisation ausgeschaltet hat,
    // gibt es keinen Aufruf (T1-MA4).
    const worker = workerOfFeature(context.feature);
    if (worker && !orgWorkerState(settings.workers, worker).enabled) {
      throw new WorkerDisabledError(worker.key);
    }
    if ((await this.monthMicrocents(context)) >= settings.budgetMonthCents * 1_000_000) {
      await this.record(context, { ...base, outcome: 'rejected_budget' });
      throw new BudgetExhaustedError();
    }

    const started = systemTime().getTime();
    return (usage?: GatewayUsage) =>
      this.record(context, {
        ...base,
        outcome: usage ? 'ok' : 'failed',
        ...(usage && { usage }),
        latencyMs: systemTime().getTime() - started,
      });
  }

  /**
   * DM-01 (K1-b.6): Modell für Frag Reziproq nach dem Modus der Organisation; jede Streaming-Stufe
   * meldet sich weiter bei beginStep an. null heißt: Der Aufrufer nimmt sein festes Testmodell
   * (Modus fake, Testanbieter, oder Aufzeichnen ohne Modell). Abspielen ohne Modell antwortet nur
   * aus Aufzeichnungen; fehlt eine, endet der Stream mit NoRecordingError.
   */
  async promptModelFor(context: GatewayContext): Promise<LanguageModel | null> {
    const mode = await this.modeOf(context);
    if (mode === 'fake') return null;
    const live =
      this.testModel ?? (gatewayProvider() === 'bedrock_eu' ? await this.promptModel() : null);
    if (mode === 'live') return live;
    return recordingModel(live, mode, context.feature, this.recordings(context));
  }

  /** Das Modell für Fragen steht fest (Bedrock). */
  private async promptModel(): Promise<LanguageModel> {
    const model = await this.modelFor(modelIdFor('bedrock_eu', aiFeatureClasses.prompt));
    if (!model) throw new Error('Bedrock-Modell fehlt.');
    return model;
  }

  /**
   * Führt einen Modellaufruf aus. work bekommt das Sprachmodell oder null beim Testanbieter (dann
   * nimmt der Aufrufer sein festes Testmodell) und meldet die verbrauchten Tokens.
   */
  async call<T>(
    context: GatewayContext,
    work: (model: LanguageModel | null) => Promise<{ value: T; usage: GatewayUsage }>,
  ): Promise<T> {
    const finish = await this.beginStep(context);
    let result: { value: T; usage: GatewayUsage };
    try {
      const modelId = modelIdFor(gatewayProvider(), aiFeatureClasses[context.feature]);
      const base = this.testModel ?? (await this.modelFor(modelId));
      // DM-01 (K1-b.1): Modus der Organisation; nur Demo-Mandanten weichen von live ab
      const mode = await this.modeOf(context);
      if (mode === 'fake') {
        result = await work(null);
      } else if (mode === 'live') {
        result = await work(base);
      } else {
        const model = recordingModel(base, mode, context.feature, this.recordings(context));
        try {
          result = await work(model);
        } catch (error) {
          // Abspielen ohne Aufzeichnung und ohne Modell: das feste Testmodell des Aufrufers
          if (!isNoRecording(error)) throw error;
          result = await work(null);
        }
      }
    } catch (error) {
      await finish();
      throw error;
    }
    await finish(result.usage);
    return result.value;
  }

  /** Nur für Tests: Modell statt des Anbieters aus der Umgebung (z. B. MockLanguageModelV4) */
  testModel: LanguageModel | null = null;

  /** E-K3-39: Demo-Mandant außerhalb des Betriebs, nur über die Anthropic-API */
  /**
   * Ist die Organisation nur Lieferant, braucht der Aufruf genau eine Beziehung; eine angegebene
   * Beziehung muss die Organisation als Käufer oder Lieferant haben (app_is_own_relationship).
   */
  private async contextAllowed(context: GatewayContext): Promise<boolean> {
    const [row] = await this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      async (tx) =>
        (
          await tx.execute<{ buyer: boolean; party: boolean | null }>(sql`select
              exists (select 1 from organization_feature f
                where f.organization_id = ${context.orgId} and f.feature = 'buyer') as buyer,
              ${
                context.relationshipId
                  ? sql`app_is_own_relationship(${context.relationshipId}::uuid)`
                  : sql`null::boolean`
              } as party`)
        ).rows,
      { readOnly: true },
    );
    if (context.relationshipId) return row?.party === true;
    return row?.buyer === true;
  }

  private async demoOutsideEu(context: Pick<GatewayContext, 'orgId' | 'userId'>) {
    if (env.NODE_ENV === 'production' || gatewayProvider() !== 'anthropic') return false;
    return this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      async (tx) => {
        const [row] = await tx
          .select({ demo: schema.organization.isDemo })
          .from(schema.organization)
          .where(eq(schema.organization.id, context.orgId));
        return row?.demo === true;
      },
      { readOnly: true },
    );
  }

  /** Modus der Organisation (DM-01): fake, record, replay oder live */
  private async modeOf(context: Pick<GatewayContext, 'orgId' | 'userId'>): Promise<AiMode> {
    return this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      async (tx) => {
        const [row] = await tx
          .select({ mode: schema.organization.aiMode, demo: schema.organization.isDemo })
          .from(schema.organization)
          .where(eq(schema.organization.id, context.orgId));
        return row?.demo ? row.mode : 'live';
      },
      { readOnly: true },
    );
  }

  /** Aufzeichnungen der Organisation (model_call_recording, nur im Demo-Mandanten) */
  private recordings(context: Pick<GatewayContext, 'orgId' | 'userId'>): RecordingStore {
    const session = { userId: context.userId, organizationId: context.orgId };
    return {
      find: (feature, inputHash) =>
        this.tenant.run(
          session,
          async (tx) => {
            const [row] = await tx
              .select({ response: schema.modelCallRecording.response })
              .from(schema.modelCallRecording)
              .where(
                and(
                  eq(schema.modelCallRecording.orgId, context.orgId),
                  eq(schema.modelCallRecording.feature, feature),
                  eq(schema.modelCallRecording.inputHash, inputHash),
                ),
              );
            return (row?.response as StoredRecording | undefined) ?? null;
          },
          { readOnly: true },
        ),
      save: async (feature, inputHash, response, modelId) => {
        await this.tenant.run(session, (tx) =>
          tx
            .insert(schema.modelCallRecording)
            .values({ orgId: context.orgId, feature, inputHash, response, modelId })
            .onConflictDoUpdate({
              target: [
                schema.modelCallRecording.orgId,
                schema.modelCallRecording.feature,
                schema.modelCallRecording.inputHash,
              ],
              set: { response, modelId, createdAt: sql`app_now()` },
            }),
        );
      },
    };
  }

  async budgetDue(context: Pick<GatewayContext, 'orgId' | 'userId'>): Promise<DueItem[]> {
    const settings = await this.tenant.run(
      { userId: context.userId, organizationId: context.orgId },
      (tx) => readAiSettings(tx, context.orgId),
      { readOnly: true },
    );
    if (
      settings.budgetMonthCents === 0 ||
      (await this.monthMicrocents(context)) < settings.budgetMonthCents * 800_000
    )
      return [];
    const today = currentTime().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    return [
      {
        id: `ai-budget-${month}`,
        kind: 'ai_budget',
        supplier: '',
        detail: null,
        dueDate: `${month}-01`,
        href: '/einstellungen/ki',
      },
    ];
  }
}

/** Gateway-Kontext aus der Anmeldung; ohne Organisation gibt es keinen Modellaufruf. */
export function gatewayContext(
  auth: { userId: string; organization: { id: string } | null },
  feature: AiFeature,
  relationshipId?: string,
): GatewayContext {
  if (!auth.organization) {
    throw new ForbiddenException({ statusCode: 403, code: 'keine_berechtigung' });
  }
  return {
    orgId: auth.organization.id,
    userId: auth.userId,
    feature,
    ...(relationshipId ? { relationshipId } : {}),
  };
}
