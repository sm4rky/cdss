import { FieldError } from '@/components/shared/field-error';
import { DiscardChangesDialog } from '@/components/shared/discard-changes-dialog';
import { QuestionEditor } from '@/components/calculators/question-editor';
import { DecisionEditor } from '@/components/calculators/decision-editor';
import { SortableEditorRow } from '@/components/calculators/sortable-editor-row';
import {
  hasOptions,
  newOption,
  type Option,
  type Question,
} from '@/components/calculators/questionnaire-editor-data';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react';
import { isSortable } from '@dnd-kit/react/sortable';
import { arrayMove } from '@dnd-kit/helpers';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import {
  useConfirmQuestionnaire,
  useSaveQuestionnaire,
} from '@/hooks/use-calculator-management';
import {
  questionnaireRequestSchema,
  type Questionnaire,
  type QuestionnaireRequest,
} from '@/schemas/calculator-management.schema';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';

function initialValues(questionnaire: Questionnaire) {
  const ordered = <T extends { position: number }>(items: T[]) =>
    [...items].sort((a, b) => a.position - b.position);
  return {
    questions: ordered(questionnaire.questions).map((question) => ({
      ...question,
      key: question.id,
      options: ordered(question.options).map((option) => ({
        ...option,
        key: option.id,
      })),
    })),
    decisions: ordered(questionnaire.decisionOptions).map((option) => ({
      ...option,
      key: option.id,
    })),
  };
}
function requestBody(
  questions: Question[],
  decisions: Option[],
): QuestionnaireRequest {
  const options = (items: Option[]) =>
    items.map((item, index) => ({
      ...(item.id ? { id: item.id } : {}),
      label: item.label,
      position: index + 1,
    }));
  return {
    questions: questions.map((question, index) => ({
      ...(question.id ? { id: question.id } : {}),
      prompt: question.prompt,
      type: question.type,
      position: index + 1,
      options: hasOptions(question.type) ? options(question.options) : [],
    })),
    decisionOptions: options(decisions),
  };
}

export function QuestionnaireEditor({
  questionnaire,
}: {
  questionnaire: Questionnaire;
}) {
  const initial = initialValues(questionnaire);
  const [questions, setQuestions] = useState<Question[]>(initial.questions);
  const [decisions, setDecisions] = useState<Option[]>(initial.decisions);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [submitting, setSubmitting] = useState<'draft' | 'confirm' | null>(
    null,
  );
  const [baseline, setBaseline] = useState(
    JSON.stringify(requestBody(initial.questions, initial.decisions)),
  );
  const save = useSaveQuestionnaire(
    questionnaire.calculatorId,
    questionnaire.id,
  );
  const confirm = useConfirmQuestionnaire(
    questionnaire.calculatorId,
    questionnaire.id,
  );
  const navigate = useNavigate();
  const detailsPath = `/calculators-management/${questionnaire.calculatorId}/versions/${questionnaire.id}`;
  const busy = submitting !== null;
  const dirty = JSON.stringify(requestBody(questions, decisions)) !== baseline;

  useEffect(() => {
    if (!dirty) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  function updateQuestion(key: string, patch: Partial<Question>) {
    setQuestions((items) =>
      items.map((item) => (item.key === key ? { ...item, ...patch } : item)),
    );
  }
  function reorder<T>(
    event: DragEndEvent,
    update: (transform: (items: T[]) => T[]) => void,
  ) {
    if (event.canceled || busy || !isSortable(event.operation.source)) return;
    const { initialIndex, index } = event.operation.source;
    if (initialIndex !== index)
      update((items) => arrayMove(items, initialIndex, index));
  }
  async function submit(mode: 'draft' | 'confirm') {
    if (busy) return;
    setFailure(null);
    const body = requestBody(questions, decisions);
    const parsed = questionnaireRequestSchema.safeParse(body);
    const nextErrors: Record<string, string> = {};
    if (!parsed.success)
      for (const issue of parsed.error.issues)
        nextErrors[issue.path.join('.')] = 'Enter a value.';
    if (mode === 'confirm') {
      if (!questions.length)
        nextErrors.questions = 'Add at least one question before confirming.';
      if (!decisions.length)
        nextErrors.decisionOptions =
          'Add at least one decision before confirming.';
      questions.forEach((question, index) => {
        if (hasOptions(question.type) && question.options.length < 2)
          nextErrors[`questions.${index}.options`] =
            'Add at least two options.';
      });
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length || !parsed.success) {
      setFailure('Review the highlighted fields before continuing.');
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }
    setSubmitting(mode);
    try {
      const saved = await save.mutateAsync(parsed.data);
      // Retain server IDs if confirmation fails, so a retry updates rather than recreates rows.
      const next = initialValues(saved);
      setQuestions(next.questions);
      setDecisions(next.decisions);
      setBaseline(JSON.stringify(requestBody(next.questions, next.decisions)));
      if (mode === 'confirm') await confirm.mutateAsync();
      toast.success(
        mode === 'confirm'
          ? 'Questionnaire confirmed.'
          : 'Questionnaire draft saved.',
      );
      navigate(detailsPath);
    } catch (cause) {
      const error = getCalculatorApiError(cause);
      setFailure(error.messages.join(' '));
      if (error.field)
        setErrors({
          [error.field.replace(/\[(\d+)\]/g, '.$1')]: error.messages.join(' '),
        });
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void submit('draft');
      }}
      className="space-y-8"
      aria-busy={busy}
    >
      <header className="flex flex-col justify-between gap-6 lg:flex-row lg:items-start">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Edit questionnaire v{questionnaire.version}
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
            Edit questions and decisions. Confirm to mark Ready and lock this version.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={() =>
              dirty ? setDiscardOpen(true) : navigate(detailsPath)
            }
          >
            Cancel
          </Button>
          <Button type="submit" variant="outline" disabled={busy}>
            {submitting === 'draft' ? 'Saving…' : 'Save as draft'}
          </Button>
          <Button
            type="button"
            disabled={busy}
            onClick={() => void submit('confirm')}
          >
            {submitting === 'confirm' ? 'Confirming…' : 'Confirm'}
          </Button>
        </div>
      </header>
      {failure && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <fieldset disabled={busy} className="min-w-0 space-y-10">
        <section aria-labelledby="editor-questions-heading">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div className="space-y-1">
              <h2
                id="editor-questions-heading"
                className="text-base font-semibold"
              >
                Questions{' '}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {questions.length}
                </span>
              </h2>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setQuestions((items) => [
                  ...items,
                  {
                    key: crypto.randomUUID(),
                    prompt: '',
                    type: 'YES_NO',
                    position: items.length + 1,
                    options: [],
                  },
                ])
              }
            >
              <Plus className="size-4" strokeWidth={1.5} aria-hidden />
              Add question
            </Button>
          </div>
          <FieldError id="questions-error" message={errors.questions} />
          <DragDropProvider
            onDragEnd={(event) => reorder<Question>(event, setQuestions)}
          >
            <ol aria-label="Questions">
              {questions.map((question, index) => (
                <SortableEditorRow
                  key={question.key}
                  id={question.key}
                  index={index}
                  label={`question ${index + 1}`}
                  disabled={busy}
                >
                  <QuestionEditor
                    question={question}
                    index={index}
                    errors={errors}
                    disabled={busy}
                    onChange={(patch) => updateQuestion(question.key, patch)}
                    onRemove={() =>
                      setQuestions((items) =>
                        items.filter((item) => item.key !== question.key),
                      )
                    }
                  />
                </SortableEditorRow>
              ))}
            </ol>
          </DragDropProvider>
        </section>
        <section aria-labelledby="editor-decisions-heading">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b pb-4">
            <div className="space-y-1">
              <h2
                id="editor-decisions-heading"
                className="text-base font-semibold"
              >
                Decisions{' '}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {decisions.length}
                </span>
              </h2>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDecisions((items) => [...items, newOption()])}
            >
              <Plus className="size-4" strokeWidth={1.5} aria-hidden />
              Add decision
            </Button>
          </div>
          <FieldError id="decisions-error" message={errors.decisionOptions} />
          <DragDropProvider
            onDragEnd={(event) => reorder<Option>(event, setDecisions)}
          >
            <ol aria-label="Decisions">
              {decisions.map((decision, index) => (
                <SortableEditorRow
                  key={decision.key}
                  id={decision.key}
                  index={index}
                  label={`decision ${index + 1}`}
                  disabled={busy}
                >
                  <DecisionEditor
                    decision={decision}
                    index={index}
                    error={errors[`decisionOptions.${index}.label`]}
                    onChange={(label) =>
                      setDecisions((items) =>
                        items.map((item) =>
                          item.key === decision.key ? { ...item, label } : item,
                        ),
                      )
                    }
                    onRemove={() =>
                      setDecisions((items) =>
                        items.filter((item) => item.key !== decision.key),
                      )
                    }
                  />
                </SortableEditorRow>
              ))}
            </ol>
          </DragDropProvider>
        </section>
      </fieldset>
      <DiscardChangesDialog
        open={discardOpen}
        onOpenChange={setDiscardOpen}
        onDiscard={() => navigate(detailsPath)}
      />
    </form>
  );
}
