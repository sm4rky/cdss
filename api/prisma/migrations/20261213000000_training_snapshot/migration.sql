-- Nullable for historical runs; only runs with a frozen snapshot can be claimed.
ALTER TYPE "training_split" ADD VALUE 'VALIDATION';
ALTER TABLE "training_runs" ADD COLUMN "dataset_snapshot" JSONB;
