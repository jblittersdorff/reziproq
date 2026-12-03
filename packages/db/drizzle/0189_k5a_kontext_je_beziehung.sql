-- K5-a.3 (LP-01): Aufrufe ohne oder mit fremdem Kontext einer Beziehung stehen als rejected_context im Protokoll

ALTER TABLE "model_call" DROP CONSTRAINT "model_call_outcome";--> statement-breakpoint
ALTER TABLE "model_call" ADD CONSTRAINT "model_call_outcome" CHECK ("model_call"."outcome" in ('ok', 'failed', 'rejected_region', 'rejected_budget', 'rejected_context'));