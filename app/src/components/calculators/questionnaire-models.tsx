import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CircleCheck, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import type {
  CalculatorDetail,
  Questionnaire,
} from '@/schemas/calculator-management.schema';
import { useCreateModel } from '@/hooks/use-calculator-management';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { DateWithTooltip } from '@/components/shared/date-with-tooltip';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
const modelSources = {
  MANUAL: 'Manual',
  TRAINING: 'Training',
  TRAINING_EDITED: 'Training (edited)',
};

export function QuestionnaireModels({
  calculator,
  questionnaire,
}: {
  calculator: CalculatorDetail;
  questionnaire: Questionnaire;
}) {
  const id = questionnaire.calculatorId;
  const versionId = questionnaire.id;
  const create = useCreateModel(id, versionId);
  const creating = useRef(false);
  const navigate = useNavigate();
  async function createModel(sourceModelVersionId?: string) {
    if (questionnaire.status !== 'READY' || creating.current) return;
    if (
      sourceModelVersionId &&
      !questionnaire.modelVersions.some(
        (model) =>
          model.id === sourceModelVersionId && model.status === 'READY',
      )
    )
      return;
    creating.current = true;
    try {
      const model = await create.mutateAsync(
        sourceModelVersionId ? { sourceModelVersionId } : {},
      );
      toast.success(
        sourceModelVersionId
          ? 'Model duplicated as a new draft.'
          : 'Model draft created.',
      );
      navigate(
        '/calculators-management/' +
          id +
          '/versions/' +
          versionId +
          '/models/' +
          model.id +
          '/edit',
      );
    } catch (cause) {
      toast.error(
        sourceModelVersionId
          ? 'Model could not be duplicated.'
          : 'Model could not be created.',
        { description: getCalculatorApiError(cause).messages.join(' ') },
      );
    } finally {
      creating.current = false;
    }
  }
  return (
    <section aria-label="Model versions" className="space-y-4">
      <div className="flex justify-end">
        <Button
          disabled={create.isPending || questionnaire.status !== 'READY'}
          title={
            questionnaire.status !== 'READY'
              ? 'Confirm this questionnaire before creating models'
              : undefined
          }
          onClick={() => void createModel()}
        >
          {create.isPending && !create.variables?.sourceModelVersionId
            ? 'Creating…'
            : 'New model'}
        </Button>
      </div>
      <Table className="min-w-[880px]" aria-label="Model versions">
        <TableHeader className="bg-muted/40">
          <TableRow>
            {[
              'Version',
              'Status',
              'Publication',
              'Source',
              'Based on',
              'Created',
              'Updated',
            ].map((label) => (
              <TableHead key={label}>{label}</TableHead>
            ))}
          <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {questionnaire.modelVersions.map((model) => (
            <TableRow key={model.id}>
              <TableCell className="py-5">
                <Link
                  className="font-medium text-primary hover:underline"
                  to={`/calculators-management/${id}/versions/${versionId}/models/${model.id}`}
                >
                  v{model.version}
                </Link>
              </TableCell>
              <TableCell>
                <Badge variant={model.status === 'READY' ? 'success' : 'secondary'}>
                  {model.status === 'READY' ? 'Ready' : 'Draft'}
                </Badge>
              </TableCell>
              <TableCell>
                {calculator.publication?.modelVersionId === model.id && (
                  <span className="inline-flex">
                    <CircleCheck
                      className="size-4 text-green-600 dark:text-green-400"
                      strokeWidth={1.5}
                      aria-hidden
                    />
                    <span className="sr-only">Published</span>
                  </span>
                )}
              </TableCell>
              <TableCell>{modelSources[model.source]}</TableCell>
              <TableCell>
                {model.parentModelId
                  ? (() => {
                      const source = questionnaire.modelVersions.find(
                        (item) => item.id === model.parentModelId,
                      );
                      return source ? (
                        <Link
                          className="font-medium text-primary hover:underline"
                          to={`/calculators-management/${id}/versions/${versionId}/models/${source.id}`}
                        >
                          v{source.version}
                        </Link>
                      ) : (
                        <span className="text-muted-foreground">
                          Model unavailable
                        </span>
                      );
                    })()
                  : null}
              </TableCell>
              <TableCell>
                <DateWithTooltip value={model.createdAt} />
              </TableCell>
              <TableCell>
                <DateWithTooltip value={model.updatedAt} />
              </TableCell>
              <TableCell>
                <div className="flex items-center justify-end gap-2">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={create.isPending}
                          aria-label={`Actions for model v${model.version}`}
                        />
                      }
                    >
                      <MoreHorizontal
                        className="size-4"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      {model.status === 'READY' ? (
                        <>
                          <DropdownMenuItem>Train</DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={
                              create.isPending ||
                              questionnaire.status !== 'READY'
                            }
                            onClick={() => void createModel(model.id)}
                          >
                            Duplicate model
                          </DropdownMenuItem>
                        </>
                      ) : (
                        <DropdownMenuItem
                          render={
                            <Link
                              to={`/calculators-management/${id}/versions/${versionId}/models/${model.id}/edit`}
                            />
                          }
                        >
                          Edit
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </TableCell>
            </TableRow>
          ))}
          {!questionnaire.modelVersions.length && (
            <TableRow>
              <TableCell
                colSpan={8}
                className="h-40 whitespace-normal text-center text-muted-foreground"
              >
                No models in this questionnaire version.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
