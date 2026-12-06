-- Z-b (GP-01, Inventar T4-05, Vorlage P-Freigabe): Version des Plans beim Parken eines Themas, damit
-- der Plan „geparkt seit Version x“ zeigt. Schon geparkte Themen bekommen die Version, die ihr Plan
-- heute hat.
ALTER TABLE "jbp_topic" ADD COLUMN "parked_in_version" integer;--> statement-breakpoint
UPDATE "jbp_topic" t SET "parked_in_version" = j."version" FROM "jbp" j
  WHERE j."id" = t."jbp_id" AND t."status" = 'parked';
