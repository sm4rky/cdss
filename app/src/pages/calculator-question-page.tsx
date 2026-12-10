import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from 'react-oidc-context';
import { useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  assessmentKeys,
  useAssessmentForm,
  useSubmitAssessment,
} from '@/hooks/use-assessments';
import { useAssessmentWorkflow } from '@/stores/assessment-workflow';
import {
  buildAssessmentRequest,
  getQuestionnaireError,
  orderedQuestions,
  questionPath,
} from '@/lib/assessment-workflow';
import { QuestionRenderer } from '@/components/questionnaire/question-renderer';
import {
  QuestionnaireProgress,
  QuestionnaireNavigation,
} from '@/components/questionnaire/questionnaire-navigation';
function QuestionnaireUnavailable({ message }: { message: string }) {
  return (
    <section className="mx-auto w-full max-w-[640px] space-y-4 py-12">
      <h1 className="text-xl font-semibold">Questionnaire unavailable</h1>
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
    </section>
  );
}
export function CalculatorQuestionPage() {
  const { id = '', versionId = '', position = '' } = useParams();
  const auth = useAuth();
  const subject = auth.isAuthenticated
    ? (auth.user?.profile.sub ?? 'pending')
    : 'anonymous';
  const active = useAssessmentWorkflow((s) => s.active);
  const matches =
    active?.subject === subject &&
    active.calculatorId === id &&
    active.calculatorVersionId === versionId;
  const query = useAssessmentForm(matches ? id : '', {
    workflowId: matches ? active.workflowId : undefined,
  });
  const submit = useSubmitAssessment(id);
  const client = useQueryClient();
  const navigate = useNavigate();
  const lock = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView?.({ block: 'nearest' });
  }, [position]);
  if (
    !z.uuid().safeParse(id).success ||
    !z.uuid().safeParse(versionId).success ||
    !/^[1-9]\d*$/.test(position) ||
    !Number.isSafeInteger(Number(position))
  )
    return <QuestionnaireUnavailable message="This question URL is invalid." />;
  if (submit.isSuccess && !active) return null;
  if (!active || active.subject !== subject)
    return <Navigate to="/calculators" replace />;
  if (!matches)
    return (
      <QuestionnaireUnavailable message="This question does not belong to your active assessment. Return to calculators to start a new assessment." />
    );
  if (query.isError)
    return (
      <QuestionnaireUnavailable message="The active questionnaire is no longer in memory. Return to calculators to start again." />
    );
  if (!query.data)
    return (
      <div
        role="status"
        aria-label="Loading questionnaire"
        className="mx-auto w-full max-w-[640px] space-y-8 py-6"
      >
        <Skeleton className="h-8 w-full" />
        <Skeleton className="h-16 w-3/4" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  const form = query.data;
  if (
    form.calculatorId !== id ||
    form.calculatorVersionId !== versionId ||
    form.modelVersionId !== active.modelVersionId
  )
    return (
      <QuestionnaireUnavailable message="The questionnaire version does not match your assessment." />
    );
  const questions = orderedQuestions(form);
  const index = questions.findIndex((q) => q.position === Number(position));
  const question = questions[index];
  if (!question)
    return (
      <QuestionnaireUnavailable
        message={
          questions.length
            ? 'There is no question at this position.'
            : 'This questionnaire has no questions.'
        }
      />
    );
  const error = submit.error ? getQuestionnaireError(submit.error) : null;
  const unsupported = questions.some((q) => q.type === 'NUMBER');
  const busy = active.submitting || submit.isPending;
  async function calculate() {
    const workflow = useAssessmentWorkflow.getState().active;
    if (
      !workflow ||
      workflow.workflowId !== active!.workflowId ||
      lock.current ||
      workflow.submitting
    )
      return;
    lock.current = true;
    setValidationError(null);
    try {
      const body = buildAssessmentRequest(form, workflow);
      useAssessmentWorkflow.getState().setSubmitting(workflow.workflowId, true);
      const result = await submit.mutateAsync(body);
      // Only the account/workflow that submitted may consume this result.
      if (
        useAssessmentWorkflow.getState().active?.workflowId !==
        workflow.workflowId
      )
        return;
      client.setQueryData(assessmentKeys.result(workflow.subject, result.id), {
        ...result,
        context: {
          calculatorName: form.calculatorName,
          questionnaireVersion: workflow.version,
          answeredQuestions: body.answers.length,
          totalQuestions: form.questions.length,
        },
      });
      useAssessmentWorkflow.getState().clear(workflow.workflowId);
      client.removeQueries({
        queryKey: assessmentKeys.workflowForm(
          workflow.subject,
          workflow.calculatorId,
          workflow.workflowId,
        ),
      });
      void navigate(`/results/${result.id}`, { replace: true });
    } catch {
      // Transport failures are rendered from the mutation; this also covers
      // local request validation without displaying internal error details.
      setValidationError('Please check your answers and try again.');
    } finally {
      lock.current = false;
      useAssessmentWorkflow
        .getState()
        .setSubmitting(workflow.workflowId, false);
    }
  }
  return (
    <section
      className="mx-auto flex w-full max-w-[640px] flex-1 flex-col"
      aria-busy={busy}
    >
      <QuestionnaireProgress
        name={form.calculatorName}
        version={active.version}
        index={index}
        total={questions.length}
      />
      <div className="space-y-5 pt-4 pb-10 sm:pt-8">
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">QUESTION {index + 1}</p>
          <h1
            ref={heading}
            tabIndex={-1}
            id="question-heading"
            className="scroll-mt-24 text-xl leading-7 font-semibold break-words outline-none sm:text-2xl sm:leading-8"
          >
            {question.prompt}
          </h1>
        </div>
        <QuestionRenderer
          key={question.id}
          question={question}
          value={active.answers[question.id]}
          disabled={busy || !!error?.restart}
          onChange={(value) => {
            useAssessmentWorkflow
              .getState()
              .answer(active.workflowId, question.id, value);
            setValidationError(null);
            if (!error?.restart) submit.reset();
          }}
        />
        {Object.hasOwn(active.answers, question.id) && (
          <Button
            variant="link"
            className="h-auto px-0 text-muted-foreground"
            disabled={busy}
            onClick={() => {
              useAssessmentWorkflow
                .getState()
                .answer(active.workflowId, question.id, undefined);
              submit.reset();
              setValidationError(null);
            }}
          >
            Clear answer
          </Button>
        )}
        {(error || validationError) && (
          <div role="alert" className="space-y-3 rounded-lg border p-4 text-sm">
            <p>{error?.message ?? validationError}</p>
            {error?.restart && (
              <Button
                variant="outline"
                nativeButton={false}
                render={<Link to="/calculators" />}
              >
                Return to calculators
              </Button>
            )}
          </div>
        )}
        {unsupported && question.type !== 'NUMBER' && (
          <p role="alert" className="text-sm text-muted-foreground">
            This questionnaire contains an unsupported numeric question and
            cannot be submitted.
          </p>
        )}
      </div>
      <QuestionnaireNavigation
        first={index === 0}
        last={index === questions.length - 1}
        busy={busy}
        disabled={!!error?.restart || unsupported}
        onPrevious={() => {
          if (index > 0) {
            setValidationError(null);
            void navigate(questionPath(active, questions[index - 1].position));
          }
        }}
        onNext={() => {
          if (index < questions.length - 1) {
            setValidationError(null);
            void navigate(questionPath(active, questions[index + 1].position));
          } else void calculate();
        }}
      />
    </section>
  );
}
