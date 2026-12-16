ALTER TABLE "push_deliveries"
  ADD COLUMN "next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "push_deliveries_status_next_attempt_at_idx"
  ON "push_deliveries"("status", "next_attempt_at");
