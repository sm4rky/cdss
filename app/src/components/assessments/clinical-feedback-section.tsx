import { useAuth } from 'react-oidc-context';
import { useOutletContext } from 'react-router-dom';
import type { AssessmentDetail } from '@/schemas/assessment.schema';
import type { ApplicationRouteContext } from '@/types/auth';
import { FeedbackSignIn } from '@/components/assessments/feedback-sign-in';
import { ClinicalFeedbackForm } from '@/components/assessments/clinical-feedback-form';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

export function ClinicalFeedbackSection({
  id,
  assessment,
  loading,
  error,
  retry,
  separated = true,
}: {
  id: string;
  assessment?: AssessmentDetail;
  loading: boolean;
  error: unknown;
  retry: () => void;
  separated?: boolean;
}) {
  const context = useOutletContext<ApplicationRouteContext>();
  const auth = useAuth();
  const clinician = context.user?.role === 'CLINICIAN';
  return (
    <section
      aria-labelledby="clinical-feedback-heading"
      className={separated ? 'space-y-4 border-t pt-6' : 'space-y-4'}
    >
      <h2 id="clinical-feedback-heading" className="text-base font-medium">
        Your feedback
      </h2>
      <p className="text-sm leading-6 text-muted-foreground">
        Your selection provides feedback data that can help improve future
        calculation models.
      </p>
      {auth.isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : !context.isAuthenticated || context.user?.role === 'PUBLIC' ? (
        <FeedbackSignIn returnTo={`/results/${id}`} />
      ) : !clinician ? (
        <p role="alert" className="text-sm text-muted-foreground">
          Your account could not be loaded. Please reload the page to try again.
        </p>
      ) : error ? (
        <div className="space-y-3">
          <p role="alert" className="text-sm text-destructive">
            Clinical feedback could not be loaded. Your saved feedback has not
            been changed.
          </p>
          <Button variant="outline" onClick={retry}>
            Retry feedback
          </Button>
        </div>
      ) : loading || !assessment ? (
        <div role="status" aria-label="Loading clinical feedback">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="mt-3 h-12 w-full" />
        </div>
      ) : (
        <ClinicalFeedbackForm
          key={`${context.user?.id}:${id}:${assessment.myFeedback?.updatedAt ?? 'new'}:${assessment.myFeedback?.decisionOptionId ?? ''}`}
          assessment={assessment}
        />
      )}
    </section>
  );
}
