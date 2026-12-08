import {
  VersionStatus,
  ModelSource,
  QuestionType,
  ScoringMethod,
} from '@/generated/prisma/enums';
export interface AuditDto {
  createdAt: Date;
  updatedAt: Date;
  createdBy: string;
  updatedBy: string;
}
export interface VersionSummaryDto extends AuditDto {
  id: string;
  calculatorId: string;
  version: number;
  status: VersionStatus;
}
export interface ModelSummaryDto extends AuditDto {
  id: string;
  calculatorVersionId: string;
  version: number;
  status: VersionStatus;
  source: ModelSource;
  parentModelId: string | null;
  trainingRunId: string | null;
}
export interface PublicationResponseDto {
  modelVersionId: string;
  modelVersion: number;
  calculatorVersionId: string;
  version: number;
}
export interface CalculatorResponseDto extends AuditDto {
  id: string;
  name: string;
  publicModelVersionId: string | null;
  publication: PublicationResponseDto | null;
  versions?: VersionSummaryDto[];
}
export interface OptionResponseDto {
  id: string;
  label: string;
  position: number;
}
export interface QuestionnaireResponseDto extends VersionSummaryDto {
  questions: {
    id: string;
    prompt: string;
    type: QuestionType;
    position: number;
    options: OptionResponseDto[];
  }[];
  decisionOptions: OptionResponseDto[];
  modelVersions: ModelSummaryDto[];
}
export interface ModelResponseDto extends ModelSummaryDto {
  questionRules: {
    questionId: string;
    weight: string;
    scoringMethod: ScoringMethod;
    optionRules: { questionOptionId: string; weight: string }[];
  }[];
  decisionRules: { decisionOptionId: string; minScore: string }[];
}
