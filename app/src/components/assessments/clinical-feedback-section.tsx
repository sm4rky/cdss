import { useRef, useState } from 'react';
import { CircleCheck } from 'lucide-react';
import { useAuth } from 'react-oidc-context';
import { useOutletContext } from 'react-router-dom';
import { useLogin } from '@/hooks/use-login';
import { usePutMyFeedback } from '@/hooks/use-assessments';
import type { AssessmentDetail } from '@/schemas/assessment.schema';
import type { ApplicationRouteContext } from '@/types/auth';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
export function FeedbackSignIn({ returnTo }: { returnTo: string }) {
  const auth = useAuth();
  const { login } = useLogin();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  async function signIn() {
    if (pending) return;
    setPending(true);
    setFailed(false);
    try {
      await login(returnTo, { switchAccount: auth.isAuthenticated });
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="space-y-4">
      <p className="text-sm leading-6 text-muted-foreground">
        {auth.isAuthenticated
          ? 'Clinical feedback requires a clinician account. Sign in with an authorized account to continue.'
          : 'Sign in with a clinician account to review this assessment and provide clinical feedback.'}
      </p>
      {failed && (
        <p role="alert" className="text-sm text-destructive">
          Sign-in could not be started. Please try again.
        </p>
      )}
      <Button
        variant="outline"
        disabled={pending || auth.isLoading}
        onClick={() => void signIn()}
      >
        {pending
          ? 'Redirecting...'
          : auth.isAuthenticated
            ? 'Sign in with another account'
            : 'Sign in'}
      </Button>
    </div>
  );
}
function ClinicalFeedbackForm({
  assessment,
  onCancel,
}: {
  assessment: AssessmentDetail;
  onCancel: () => void;
}) {
  const saved = assessment.myFeedback;
  const options = [
    ...assessment.modelVersion.calculatorVersion.decisionOptions,
  ].sort((a, b) => a.position - b.position);
  const [selected, setSelected] = useState<string | null>(
    saved?.decisionOptionId ?? null,
  );
  const feedback = usePutMyFeedback(assessment.id);
  const lock = useRef(false);
  async function save() {
    if (lock.current || !selected || !options.some((o) => o.id === selected))
      return;
    lock.current = true;
    try {
      await feedback.mutateAsync({ decisionOptionId: selected });
      onCancel();
    } catch {
      /* Keep selection and display a safe mutation error. */
    } finally {
      lock.current = false;
    }
  }
  return (
    <form
      className="space-y-4"
      aria-busy={feedback.isPending}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p
        id="feedback-description"
        className="text-sm leading-6 text-muted-foreground"
      >
        Review the calculated result and select the decision that best reflects
        your clinical judgment.
      </p>
      <RadioGroup
        aria-label="Clinical decision"
        aria-describedby="feedback-description"
        value={selected}
        onValueChange={(value) => {
          if (typeof value === 'string') setSelected(value);
        }}
        disabled={feedback.isPending}
        className="gap-3"
      >
        {options.map((option) => (
          <label
            key={option.id}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border px-4 py-3 text-sm leading-6 has-focus-visible:ring-2 has-focus-visible:ring-ring has-[[data-checked]]:border-primary has-[[data-checked]]:bg-primary/5"
          >
            <RadioGroupItem value={option.id} />
            <span className="min-w-0 break-words">{option.label}</span>
          </label>
        ))}
      </RadioGroup>
      {feedback.isError && (
        <p role="alert" className="text-sm text-destructive">
          Your feedback could not be saved. Your selection has been kept. Please
          try again.
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {saved && (
          <Button
            type="button"
            variant="outline"
            disabled={feedback.isPending}
            onClick={onCancel}
          >
            Cancel
          </Button>
        )}
        <Button
          type="submit"
          disabled={
            !selected ||
            feedback.isPending ||
            !options.some((o) => o.id === selected) ||
            selected === saved?.decisionOptionId
          }
        >
          {feedback.isPending
            ? 'Saving...'
            : saved
              ? 'Save changes'
              : 'Submit feedback'}
        </Button>
      </div>
    </form>
  );
}
function ClinicianFeedback({ assessment }: { assessment: AssessmentDetail }) {
  const [editing, setEditing] = useState(false);
  const saved = assessment.myFeedback;
  if (!saved || editing)
    return (
      <ClinicalFeedbackForm
        key={`${assessment.id}:${saved?.updatedAt ?? 'new'}`}
        assessment={assessment}
        onCancel={() => setEditing(false)}
      />
    );
  const label = assessment.modelVersion.calculatorVersion.decisionOptions.find(
    (o) => o.id === saved.decisionOptionId,
  )?.label;
  return (
    <div className="space-y-4">
      <p
        role="status"
        className="flex items-center gap-2 text-sm text-muted-foreground"
      >
        <CircleCheck className="size-4 text-primary" aria-hidden />
        Feedback submitted
      </p>
      <p className="font-medium break-words">
        {label ?? 'Saved clinical decision'}
      </p>
      <Button variant="outline" onClick={() => setEditing(true)}>
        Edit feedback
      </Button>
    </div>
  );
}
export function ClinicalFeedbackSection({
  id,
  assessment,
  loading,
  error,
  retry,
}: {
  id: string;
  assessment?: AssessmentDetail;
  loading: boolean;
  error: unknown;
  retry: () => void;
}) {
  const context = useOutletContext<ApplicationRouteContext>();
  const auth = useAuth();
  const clinician = context.user?.role === 'CLINICIAN';
  return (
    <section
      aria-labelledby="clinical-feedback-heading"
      className="space-y-4 border-t pt-6"
    >
      <h2 id="clinical-feedback-heading" className="text-lg font-semibold">
        Clinical feedback
      </h2>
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
        <ClinicianFeedback
          key={`${context.user?.id}:${id}`}
          assessment={assessment}
        />
      )}
    </section>
  );
}
