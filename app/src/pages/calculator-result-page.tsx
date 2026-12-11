import { resultSummary } from '@/lib/assessment-result';
import {
  Link,
  useNavigate,
  useOutletContext,
  useParams,
} from 'react-router-dom';
import { z } from 'zod';
import { RotateCcw } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { getApiStatus } from '@/api/api-client';
import {
  assessmentKeys,
  useAssessment,
  useAssessmentResult,
} from '@/hooks/use-assessments';
import { assessmentResultSchema } from '@/schemas/assessment.schema';
import { useAssessmentWorkflow } from '@/stores/assessment-workflow';
import type { ApplicationRouteContext } from '@/types/auth';
import { AssessmentResultSummary } from '@/components/assessments/assessment-result-summary';
import { ClinicalFeedbackSection } from '@/components/assessments/clinical-feedback-section';
import { FeedbackSignIn } from '@/components/assessments/feedback-sign-in';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
function UnavailableResult({ message }: { message: string }) {
  return (
    <div className="mx-auto w-full max-w-[720px] space-y-4 px-5 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Result unavailable</h1>
      <p role="alert" className="text-sm leading-6 text-muted-foreground">
        {message}
      </p>
      <Button
        variant="outline"
        nativeButton={false}
        render={<Link to="/calculators" />}
      >
        Return to calculators
      </Button>
    </div>
  );
}
function ResultPage({ id }: { id: string }) {
  const context = useOutletContext<ApplicationRouteContext>();
  const cached = useAssessmentResult(id);
  const detail = useAssessment(id);
  const navigate = useNavigate();
  const client = useQueryClient();
  const parsed = assessmentResultSchema.safeParse(cached.data);
  const receipt =
    parsed.success && parsed.data.id === id ? parsed.data : undefined;
  const result = resultSummary(receipt, detail.data);
  if (!result && context.user?.role === 'CLINICIAN' && detail.isPending)
    return (
      <div
        role="status"
        aria-label="Loading assessment result"
        className="mx-auto w-full max-w-[720px] space-y-6 px-5 py-10"
      >
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  if (!result) {
    const status = getApiStatus(detail.error);
    const message =
      status === 404
        ? 'This assessment could not be found.'
        : status === 403 || status === 401
          ? 'You do not have access to this assessment.'
          : detail.isError
            ? 'The assessment could not be loaded. Please try again.'
            : 'This result is no longer available in this browser session. Public result retrieval after a refresh is not supported.';
    return (
      <>
        <UnavailableResult message={message} />
        {detail.isError &&
          status !== 404 &&
          status !== 403 &&
          status !== 401 && (
            <div className="mx-auto w-full max-w-[720px] px-5">
              <Button variant="outline" onClick={() => void detail.refetch()}>
                Retry result
              </Button>
            </div>
          )}
        {context.user?.role !== 'CLINICIAN' && (
          <div className="mx-auto w-full max-w-[720px] px-5 pb-8">
            <FeedbackSignIn returnTo={`/results/${id}`} />
          </div>
        )}
      </>
    );
  }
  if (
    !Number.isFinite(Number(result.score)) ||
    Number(result.score) < 0 ||
    Number(result.score) > 100 ||
    !result.decision.label
  )
    return (
      <UnavailableResult message="This assessment does not have a complete calculated result." />
    );
  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-[720px] space-y-6 px-5 py-8 sm:px-6 sm:py-10">
        <AssessmentResultSummary result={result} />
        <ClinicalFeedbackSection
          id={id}
          assessment={detail.data}
          loading={detail.isPending}
          error={detail.error}
          retry={() => void detail.refetch()}
        />
        <div className="border-t pt-6">
          <Button
            variant="outline"
            onClick={() => {
              const active = useAssessmentWorkflow.getState().active;
              if (active)
                client.removeQueries({
                  queryKey: assessmentKeys.workflowForm(
                    active.subject,
                    active.calculatorId,
                    active.workflowId,
                  ),
                });
              useAssessmentWorkflow.getState().clear();
              void navigate('/calculators');
            }}
          >
            <RotateCcw aria-hidden />
            Start new assessment
          </Button>
        </div>
      </div>
      <div className="mt-auto px-6">
        <p className="mx-auto max-w-[480px] pb-6 text-center text-xs leading-5 text-muted-foreground">
          For clinical decision support, not a substitute for professional
          judgment.
        </p>
      </div>
    </div>
  );
}
export function CalculatorResultPage() {
  const { id = '' } = useParams();
  if (!z.uuid().safeParse(id).success)
    return <UnavailableResult message="This assessment URL is invalid." />;
  return <ResultPage key={id} id={id} />;
}
