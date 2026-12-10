import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import type {
  Model,
  Questionnaire,
} from '@/schemas/calculator-management.schema';
import {
  useConfirmModel,
  useSaveModelScoring,
} from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import {
  initialScoringValues,
  scoringSubmission,
  type ScoringValues,
} from '@/components/calculators/model-scoring-form';
import { QuestionScoringSection } from '@/components/calculators/question-scoring-section';
import { DecisionScoringEditor } from '@/components/calculators/decision-scoring-editor';
import { DiscardChangesDialog } from '@/components/shared/discard-changes-dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export function ModelScoringEditor({
  questionnaire,
  model,
}: {
  questionnaire: Questionnaire;
  model: Model;
}) {
  const [values, setValues] = useState(() =>
    initialScoringValues(questionnaire, model),
  );
  const [baseline, setBaseline] = useState(() =>
    initialScoringValues(questionnaire, model),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('questions');
  const [discardOpen, setDiscardOpen] = useState(false);
  const [submitting, setSubmitting] = useState<'draft' | 'confirm' | null>(
    null,
  );
  const save = useSaveModelScoring(
    questionnaire.calculatorId,
    questionnaire.id,
    model.id,
  );
  const confirm = useConfirmModel(
    questionnaire.calculatorId,
    questionnaire.id,
    model.id,
  );
  const navigate = useNavigate();
  const path = `/calculators-management/${questionnaire.calculatorId}/versions/${questionnaire.id}/models/${model.id}`;
  const busy = submitting !== null;
  const dirty = JSON.stringify(values) !== JSON.stringify(baseline);
  const visibleErrors = {
    ...errors,
    ...scoringSubmission(values, questionnaire, false).errors,
  };
  const groupMessages = [
    ...(visibleErrors.questions
      ? [`Question weights: ${visibleErrors.questions}`]
      : []),
    ...questionnaire.questions.flatMap((question) => {
      const error = visibleErrors[`options.${question.id}`];
      return error ? [`Question ${question.position} options: ${error}`] : [];
    }),
  ];
  const notice =
    failure ?? (activeTab === 'questions' ? groupMessages.join(' ') : '');
  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);
  function update(next: ScoringValues) {
    setValues(next);
    setErrors({});
    setFailure(null);
  }
  async function submit(mode: 'draft' | 'confirm') {
    if (busy) return;
    setFailure(null);
    const result = scoringSubmission(values, questionnaire, mode === 'confirm');
    setErrors(result.errors);
    if (Object.keys(result.errors).length) {
      setActiveTab(
        Object.keys(result.errors).some(
          (field) => !field.startsWith('decisions.'),
        )
          ? 'questions'
          : 'decisions',
      );
      requestAnimationFrame(() =>
        document
          .querySelector<HTMLElement>(
            '[role="tabpanel"]:not([hidden]) [aria-invalid="true"]',
          )
          ?.focus(),
      );
      return;
    }
    setSubmitting(mode);
    try {
      await save.mutateAsync(result.body);
      setBaseline(values);
      if (mode === 'confirm') await confirm.mutateAsync();
      toast.success(
        mode === 'confirm' ? 'Model confirmed.' : 'Model draft saved.',
      );
      navigate(path);
    } catch (cause) {
      setFailure(getCalculatorApiError(cause).messages.join(' '));
    } finally {
      setSubmitting(null);
    }
  }
  return (
    <form
      noValidate
      aria-busy={busy}
      className="space-y-8"
      onSubmit={(event) => {
        event.preventDefault();
        void submit('draft');
      }}
    >
      <header className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Edit model v{model.version}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Set weights and thresholds. Confirm to mark Ready and lock this
            model.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            className="h-auto min-h-10 px-4 py-2"
            disabled={busy}
            onClick={() => (dirty ? setDiscardOpen(true) : navigate(path))}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="outline"
            className="h-auto min-h-10 px-4 py-2"
            disabled={busy}
          >
            {submitting === 'draft' ? 'Saving…' : 'Save as draft'}
          </Button>
          <Button
            type="button"
            className="h-auto min-h-10 px-4 py-2"
            disabled={busy}
            onClick={() => void submit('confirm')}
          >
            {submitting === 'confirm' ? 'Confirming…' : 'Confirm'}
          </Button>
        </div>
      </header>
      <fieldset disabled={busy} className="min-w-0">
        <Tabs
          value={activeTab}
          onValueChange={(tab) => {
            setActiveTab(tab);
            setFailure(null);
          }}
          className="gap-0"
        >
          <div className="border-b">
            <TabsList
              variant="line"
              className="gap-2 p-0 group-data-horizontal/tabs:h-12"
            >
              {['Questions', 'Decisions'].map((label) => (
                <TabsTrigger
                  key={label}
                  value={label.toLowerCase()}
                  className="h-12 flex-none rounded-none px-3 after:bg-primary group-data-horizontal/tabs:after:bottom-0"
                >
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <div
            id="model-editor-notice"
            className="min-h-10 py-2 text-sm leading-6 text-destructive"
            role="alert"
            aria-atomic="true"
          >
            {notice}
          </div>
          <TabsContent value="questions" keepMounted>
            <QuestionScoringSection
              questionnaire={questionnaire}
              values={values}
              baseline={baseline}
              errors={visibleErrors}
              busy={busy}
              onChange={update}
              onError={setFailure}
            />
          </TabsContent>
          <TabsContent value="decisions" keepMounted>
            <DecisionScoringEditor
              decisions={questionnaire.decisionOptions}
              values={values.decisions}
              baseline={baseline.decisions}
              busy={busy}
              errors={visibleErrors}
              onChange={(decisions) => update({ ...values, decisions })}
            />
          </TabsContent>
        </Tabs>
      </fieldset>
      <DiscardChangesDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        onDiscard={() => navigate(path)}
      />
    </form>
  );
}
