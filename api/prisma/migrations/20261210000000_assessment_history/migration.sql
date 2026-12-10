-- Global chronological history and UTC range statistics. Existing
-- (model_version_id, created_at) continues to support scoped history.
CREATE INDEX "assessments_created_at_id_idx" ON "assessments"("created_at", "id");
-- Numeric score sorting with a stable pagination tie-breaker.
CREATE INDEX "assessments_score_id_idx" ON "assessments"("score", "id");
