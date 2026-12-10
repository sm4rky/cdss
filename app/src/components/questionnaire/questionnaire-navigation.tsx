import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
export function QuestionnaireProgress({
  name,
  version,
  index,
  total,
}: {
  name: string;
  version: number;
  index: number;
  total: number;
}) {
  return (
    <header className="space-y-3 py-6">
      <div className="flex items-baseline justify-between gap-4">
        <p className="min-w-0 font-medium break-words">
          {name} v{version}
        </p>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
          {index + 1} of {total}
        </span>
      </div>
      <Progress
        aria-label="Questionnaire progress"
        value={((index + 1) / total) * 100}
      />
    </header>
  );
}
export function QuestionnaireNavigation({
  first,
  last,
  busy,
  disabled,
  onPrevious,
  onNext,
}: {
  first: boolean;
  last: boolean;
  busy: boolean;
  disabled: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <footer className="sticky bottom-0 mt-auto border-t bg-background pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="grid grid-cols-2 gap-3">
        <Button
          variant="outline"
          className="h-11"
          disabled={first || busy}
          onClick={onPrevious}
        >
          <ArrowLeft aria-hidden />
          Previous
        </Button>
        <Button className="h-11" disabled={busy || disabled} onClick={onNext}>
          {busy ? 'Submitting...' : last ? 'Submit' : 'Next'}
          {!busy && !last && <ArrowRight aria-hidden />}
        </Button>
      </div>
    </footer>
  );
}
