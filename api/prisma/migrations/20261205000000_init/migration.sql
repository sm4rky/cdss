-- Keep the initial migration atomic, including the circular model/training FKs.
BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('PUBLIC', 'CLINICIAN');

-- CreateEnum
CREATE TYPE "version_status" AS ENUM ('DRAFT', 'READY');

-- CreateEnum
CREATE TYPE "question_type" AS ENUM ('YES_NO', 'SINGLE_SELECT', 'MULTI_SELECT', 'NUMBER');

-- CreateEnum
CREATE TYPE "model_source" AS ENUM ('MANUAL', 'TRAINING', 'TRAINING_EDITED');

-- CreateEnum
CREATE TYPE "scoring_method" AS ENUM ('YES_NO', 'SINGLE_OPTION', 'SUM_SELECTED', 'ANY_SELECTED');

-- CreateEnum
CREATE TYPE "training_status" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "training_split" AS ENUM ('TRAIN', 'TEST');

-- CreateEnum
CREATE TYPE "push_delivery_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "sub" TEXT NOT NULL,
    "name" TEXT,
    "role" "user_role" NOT NULL DEFAULT 'PUBLIC',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculators" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "public_model_version_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "calculators_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculator_versions" (
    "id" UUID NOT NULL,
    "calculator_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "version_status" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "calculator_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "questions" (
    "id" UUID NOT NULL,
    "calculator_version_id" UUID NOT NULL,
    "prompt" TEXT NOT NULL,
    "type" "question_type" NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "question_options" (
    "id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "question_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "decision_options" (
    "id" UUID NOT NULL,
    "calculator_version_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "decision_options_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_versions" (
    "id" UUID NOT NULL,
    "calculator_version_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "version_status" NOT NULL DEFAULT 'DRAFT',
    "source" "model_source" NOT NULL,
    "parent_model_id" UUID,
    "training_run_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "updated_by" UUID NOT NULL,

    CONSTRAINT "model_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_question_scoring_rules" (
    "id" UUID NOT NULL,
    "model_version_id" UUID NOT NULL,
    "question_id" UUID NOT NULL,
    "weight" DECIMAL(5,2) NOT NULL,
    "scoring_method" "scoring_method" NOT NULL,

    CONSTRAINT "model_question_scoring_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "model_question_option_scoring_rules" (
    "model_question_scoring_rule_id" UUID NOT NULL,
    "question_option_id" UUID NOT NULL,
    "weight" DECIMAL(18,6) NOT NULL,

    CONSTRAINT "model_question_option_scoring_rules_pkey" PRIMARY KEY ("model_question_scoring_rule_id","question_option_id")
);

-- CreateTable
CREATE TABLE "model_decision_scoring_rules" (
    "model_version_id" UUID NOT NULL,
    "decision_option_id" UUID NOT NULL,
    "min_score" DECIMAL(7,4) NOT NULL,

    CONSTRAINT "model_decision_scoring_rules_pkey" PRIMARY KEY ("model_version_id","decision_option_id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "model_version_id" UUID NOT NULL,
    "user_id" UUID,
    "answers" JSONB NOT NULL,
    "score" DECIMAL(7,4) NOT NULL,
    "decision_option_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "feedback" (
    "id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "reviewer_id" UUID NOT NULL,
    "decision_option_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_runs" (
    "id" UUID NOT NULL,
    "base_model_version_id" UUID NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "status" "training_status" NOT NULL DEFAULT 'QUEUED',
    "stage" TEXT,
    "config" JSONB NOT NULL,
    "dataset_frozen_at" TIMESTAMPTZ(3),
    "proposed_formula" JSONB,
    "report" JSONB,
    "error_code" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "cancel_requested_at" TIMESTAMPTZ(3),
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "lease_expires_at" TIMESTAMPTZ(3),

    CONSTRAINT "training_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "training_samples" (
    "training_run_id" UUID NOT NULL,
    "assessment_id" UUID NOT NULL,
    "label_decision_option_id" UUID NOT NULL,
    "split" "training_split" NOT NULL,
    "label_provenance" JSONB NOT NULL,

    CONSTRAINT "training_samples_pkey" PRIMARY KEY ("training_run_id","assessment_id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "data" JSONB,
    "read_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_subscriptions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "push_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "push_subscription_id" UUID NOT NULL,
    "status" "push_delivery_status" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "sent_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "push_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_sub_key" ON "users"("sub");

-- CreateIndex
CREATE INDEX "calculators_public_model_version_id_idx" ON "calculators"("public_model_version_id");

-- CreateIndex
CREATE INDEX "calculators_created_by_idx" ON "calculators"("created_by");

-- CreateIndex
CREATE INDEX "calculators_updated_by_idx" ON "calculators"("updated_by");

-- CreateIndex
CREATE INDEX "calculator_versions_created_by_idx" ON "calculator_versions"("created_by");

-- CreateIndex
CREATE INDEX "calculator_versions_updated_by_idx" ON "calculator_versions"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_versions_calculator_id_version_key" ON "calculator_versions"("calculator_id", "version");

-- CreateIndex
CREATE INDEX "questions_calculator_version_id_position_idx" ON "questions"("calculator_version_id", "position");

-- CreateIndex
CREATE INDEX "question_options_question_id_position_idx" ON "question_options"("question_id", "position");

-- CreateIndex
CREATE INDEX "decision_options_calculator_version_id_position_idx" ON "decision_options"("calculator_version_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "model_versions_training_run_id_key" ON "model_versions"("training_run_id");

-- CreateIndex
CREATE INDEX "model_versions_parent_model_id_calculator_version_id_idx" ON "model_versions"("parent_model_id", "calculator_version_id");

-- CreateIndex
CREATE INDEX "model_versions_created_by_idx" ON "model_versions"("created_by");

-- CreateIndex
CREATE INDEX "model_versions_updated_by_idx" ON "model_versions"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "model_versions_calculator_version_id_version_key" ON "model_versions"("calculator_version_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "model_versions_id_calculator_version_id_key" ON "model_versions"("id", "calculator_version_id");

-- CreateIndex
CREATE INDEX "model_question_scoring_rules_question_id_idx" ON "model_question_scoring_rules"("question_id");

-- CreateIndex
CREATE UNIQUE INDEX "model_question_scoring_rules_model_version_id_question_id_key" ON "model_question_scoring_rules"("model_version_id", "question_id");

-- CreateIndex
CREATE INDEX "model_question_option_scoring_rules_question_option_id_idx" ON "model_question_option_scoring_rules"("question_option_id");

-- CreateIndex
CREATE INDEX "model_decision_scoring_rules_decision_option_id_idx" ON "model_decision_scoring_rules"("decision_option_id");

-- CreateIndex
CREATE INDEX "assessments_model_version_id_created_at_idx" ON "assessments"("model_version_id", "created_at");

-- CreateIndex
CREATE INDEX "assessments_user_id_idx" ON "assessments"("user_id");

-- CreateIndex
CREATE INDEX "assessments_decision_option_id_idx" ON "assessments"("decision_option_id");

-- CreateIndex
CREATE INDEX "feedback_reviewer_id_idx" ON "feedback"("reviewer_id");

-- CreateIndex
CREATE INDEX "feedback_decision_option_id_idx" ON "feedback"("decision_option_id");

-- CreateIndex
CREATE UNIQUE INDEX "feedback_assessment_id_reviewer_id_key" ON "feedback"("assessment_id", "reviewer_id");

-- CreateIndex
CREATE INDEX "training_runs_status_created_at_idx" ON "training_runs"("status", "created_at");

-- CreateIndex
CREATE INDEX "training_runs_status_lease_expires_at_idx" ON "training_runs"("status", "lease_expires_at");

-- CreateIndex
CREATE INDEX "training_runs_base_model_version_id_idx" ON "training_runs"("base_model_version_id");

-- CreateIndex
CREATE INDEX "training_runs_requested_by_id_idx" ON "training_runs"("requested_by_id");

-- CreateIndex
CREATE INDEX "training_samples_assessment_id_idx" ON "training_samples"("assessment_id");

-- CreateIndex
CREATE INDEX "training_samples_label_decision_option_id_idx" ON "training_samples"("label_decision_option_id");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "push_subscriptions_endpoint_key" ON "push_subscriptions"("endpoint");

-- CreateIndex
CREATE INDEX "push_subscriptions_user_id_idx" ON "push_subscriptions"("user_id");

-- CreateIndex
CREATE INDEX "push_deliveries_push_subscription_id_idx" ON "push_deliveries"("push_subscription_id");

-- CreateIndex
CREATE UNIQUE INDEX "push_deliveries_notification_id_push_subscription_id_key" ON "push_deliveries"("notification_id", "push_subscription_id");

-- AddForeignKey
ALTER TABLE "calculators" ADD CONSTRAINT "calculators_public_model_version_id_fkey" FOREIGN KEY ("public_model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "calculators" ADD CONSTRAINT "calculators_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "calculators" ADD CONSTRAINT "calculators_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "calculator_versions" ADD CONSTRAINT "calculator_versions_calculator_id_fkey" FOREIGN KEY ("calculator_id") REFERENCES "calculators"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "calculator_versions" ADD CONSTRAINT "calculator_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "calculator_versions" ADD CONSTRAINT "calculator_versions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "questions" ADD CONSTRAINT "questions_calculator_version_id_fkey" FOREIGN KEY ("calculator_version_id") REFERENCES "calculator_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "question_options" ADD CONSTRAINT "question_options_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "decision_options" ADD CONSTRAINT "decision_options_calculator_version_id_fkey" FOREIGN KEY ("calculator_version_id") REFERENCES "calculator_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_calculator_version_id_fkey" FOREIGN KEY ("calculator_version_id") REFERENCES "calculator_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_parent_model_id_calculator_version_id_fkey" FOREIGN KEY ("parent_model_id", "calculator_version_id") REFERENCES "model_versions"("id", "calculator_version_id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_training_run_id_fkey" FOREIGN KEY ("training_run_id") REFERENCES "training_runs"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_versions" ADD CONSTRAINT "model_versions_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_question_scoring_rules" ADD CONSTRAINT "model_question_scoring_rules_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_question_scoring_rules" ADD CONSTRAINT "model_question_scoring_rules_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_question_option_scoring_rules" ADD CONSTRAINT "model_question_option_scoring_rules_model_question_scoring_fkey" FOREIGN KEY ("model_question_scoring_rule_id") REFERENCES "model_question_scoring_rules"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_question_option_scoring_rules" ADD CONSTRAINT "model_question_option_scoring_rules_question_option_id_fkey" FOREIGN KEY ("question_option_id") REFERENCES "question_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_decision_scoring_rules" ADD CONSTRAINT "model_decision_scoring_rules_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "model_decision_scoring_rules" ADD CONSTRAINT "model_decision_scoring_rules_decision_option_id_fkey" FOREIGN KEY ("decision_option_id") REFERENCES "decision_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_model_version_id_fkey" FOREIGN KEY ("model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_decision_option_id_fkey" FOREIGN KEY ("decision_option_id") REFERENCES "decision_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_reviewer_id_fkey" FOREIGN KEY ("reviewer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_decision_option_id_fkey" FOREIGN KEY ("decision_option_id") REFERENCES "decision_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "training_runs" ADD CONSTRAINT "training_runs_base_model_version_id_fkey" FOREIGN KEY ("base_model_version_id") REFERENCES "model_versions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "training_runs" ADD CONSTRAINT "training_runs_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "training_samples" ADD CONSTRAINT "training_samples_training_run_id_fkey" FOREIGN KEY ("training_run_id") REFERENCES "training_runs"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "training_samples" ADD CONSTRAINT "training_samples_assessment_id_fkey" FOREIGN KEY ("assessment_id") REFERENCES "assessments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "training_samples" ADD CONSTRAINT "training_samples_label_decision_option_id_fkey" FOREIGN KEY ("label_decision_option_id") REFERENCES "decision_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "push_subscriptions" ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "push_deliveries" ADD CONSTRAINT "push_deliveries_push_subscription_id_fkey" FOREIGN KEY ("push_subscription_id") REFERENCES "push_subscriptions"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- Prisma does not represent CHECK constraints in its schema. Keep these in SQL.
ALTER TABLE "calculator_versions"
    ADD CONSTRAINT "calculator_versions_version_positive" CHECK ("version" > 0);

ALTER TABLE "model_versions"
    ADD CONSTRAINT "model_versions_version_positive" CHECK ("version" > 0),
    ADD CONSTRAINT "model_versions_parent_not_self" CHECK ("parent_model_id" <> "id");

ALTER TABLE "model_question_scoring_rules"
    ADD CONSTRAINT "model_question_scoring_rules_weight_range" CHECK ("weight" BETWEEN 0 AND 100);

ALTER TABLE "model_question_option_scoring_rules"
    ADD CONSTRAINT "model_question_option_scoring_rules_weight_nonnegative"
    CHECK ("weight" >= 0 AND "weight" <> 'NaN'::numeric);

ALTER TABLE "model_decision_scoring_rules"
    ADD CONSTRAINT "model_decision_scoring_rules_min_score_range" CHECK ("min_score" BETWEEN 0 AND 100);

ALTER TABLE "assessments"
    ADD CONSTRAINT "assessments_score_range" CHECK ("score" BETWEEN 0 AND 100);

ALTER TABLE "training_runs"
    ADD CONSTRAINT "training_runs_attempt_count_nonnegative" CHECK ("attempt_count" >= 0);

ALTER TABLE "push_deliveries"
    ADD CONSTRAINT "push_deliveries_attempt_count_nonnegative" CHECK ("attempt_count" >= 0);

COMMIT;
