import { Link, useNavigate } from 'react-router-dom';
import { CircleCheck, MoreHorizontal } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateQuestionnaire } from '@/hooks/use-calculator-management';
import type { CalculatorDetail } from '@/schemas/calculator-management.schema';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { DateWithTooltip } from '@/components/shared/date-with-tooltip';

export function QuestionnaireTable({
  calculator,
}: {
  calculator: CalculatorDetail;
}) {
  const create = useCreateQuestionnaire(calculator.id);
  const navigate = useNavigate();
  async function createDraft(sourceVersionId?: string) {
    if (create.isPending) return;
    if (
      sourceVersionId &&
      !calculator.versions.some(
        (version) =>
          version.id === sourceVersionId && version.status === 'READY',
      )
    )
      return;
    try {
      const version = await create.mutateAsync(
        sourceVersionId ? { sourceVersionId } : {},
      );
      toast.success(
        sourceVersionId
          ? 'Questionnaire duplicated as a new draft.'
          : 'Questionnaire created.',
      );
      navigate(
        `/calculators-management/${calculator.id}/versions/${version.id}/edit`,
      );
    } catch (cause) {
      toast.error('Questionnaire could not be created.', {
        description: getCalculatorApiError(cause).messages.join(' '),
      });
    }
  }
  return (
    <section aria-label="Questionnaire versions" className="space-y-4">
      <div className="flex justify-end">
        <Button disabled={create.isPending} onClick={() => void createDraft()}>
          {create.isPending ? 'Creating…' : 'New questionnaire'}
        </Button>
      </div>
      <Table className="min-w-[680px]" aria-label="Questionnaire versions">
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Version</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Publication</TableHead>
            <TableHead>Model</TableHead>
            <TableHead>Created</TableHead>
            <TableHead>Updated</TableHead>
            <TableHead className="w-12">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {calculator.versions.map((version) => (
            <TableRow key={version.id}>
              <TableCell className="py-5">
                <Link
                  className="font-medium text-primary hover:underline"
                  to={`/calculators-management/${calculator.id}/versions/${version.id}`}
                >
                  v{version.version}
                </Link>
              </TableCell>
              <TableCell>
                <Badge variant={version.status === 'READY' ? 'success' : 'secondary'}>
                  {version.status === 'READY' ? 'Ready' : 'Draft'}
                </Badge>
              </TableCell>
              <TableCell>
                {calculator.publication?.calculatorVersionId === version.id && (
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
              <TableCell>
                {calculator.publication?.calculatorVersionId === version.id && (
                  <Link
                    className="font-medium text-primary hover:underline"
                    to={`/calculators-management/${calculator.id}/versions/${version.id}/models/${calculator.publication.modelVersionId}`}
                  >
                    v{calculator.publication.modelVersion}
                  </Link>
                )}
              </TableCell>
              <TableCell>
                <DateWithTooltip value={version.createdAt} />
              </TableCell>
              <TableCell>
                <DateWithTooltip value={version.updatedAt} />
              </TableCell>
              <TableCell>
                <div className="flex justify-end">
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={create.isPending}
                          aria-label={`Actions for questionnaire v${version.version}`}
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
                      {version.status === 'READY' ? (
                        <DropdownMenuItem
                          disabled={create.isPending}
                          onClick={() => void createDraft(version.id)}
                        >
                          Duplicate questionnaire
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem
                          render={
                            <Link
                              to={`/calculators-management/${calculator.id}/versions/${version.id}/edit`}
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
          {!calculator.versions.length && (
            <TableRow>
              <TableCell
                colSpan={7}
                className="h-40 whitespace-normal text-center text-muted-foreground"
              >
                No questionnaires yet. Create one to get started.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
    </section>
  );
}
