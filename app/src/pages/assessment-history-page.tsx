import { Link, useSearchParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import { useAssessments } from '@/hooks/use-assessments';
import type { AssessmentListQuery } from '@/schemas/assessment.schema';
import {
  assessmentFilterCount,
  assessmentHistorySearch,
  parseAssessmentHistoryQuery,
  type HistoryScopeFilters,
} from '@/lib/assessment-history-query';
import { AssessmentHistoryFilters } from '@/components/assessments/assessment-history-filters';
import { DateWithTooltip } from '@/components/shared/date-with-tooltip';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
const scoreFormat = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});
function HistoryTable({
  query,
  onChange,
}: {
  query: AssessmentListQuery;
  onChange: (query: AssessmentListQuery) => void;
}) {
  const history = useAssessments(query);
  const data = history.data;
  const filtered =
    assessmentFilterCount(query) > 0 || query.hasFeedback !== undefined;
  const error = history.isError;
  const outOfRange = !!data && data.page > Math.max(1, data.totalPages);
  function sort(column: 'createdAt' | 'score') {
    onChange({
      ...query,
      page: 1,
      sortBy: column,
      sortDirection:
        query.sortBy === column && query.sortDirection === 'asc'
          ? 'desc'
          : 'asc',
    });
  }
  function sortIcon(column: 'createdAt' | 'score') {
    if (query.sortBy !== column) return null;
    const Icon = query.sortDirection === 'asc' ? ArrowUp : ArrowDown;
    return <Icon className="size-3.5" strokeWidth={1.5} aria-hidden />;
  }
  function apply(filters: HistoryScopeFilters) {
    onChange({
      ...filters,
      page: 1,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortDirection: query.sortDirection,
    });
  }
  return (
    <section aria-label="Assessments">
      <div className="flex justify-end border-b">
        <div className="flex items-center gap-3">
          {filtered && (
            <Button
              variant="ghost"
              className="mb-3"
              onClick={() =>
                onChange({
                  page: 1,
                  pageSize: query.pageSize,
                  sortBy: query.sortBy,
                  sortDirection: query.sortDirection,
                })
              }
            >
              Clear filters
            </Button>
          )}
          <AssessmentHistoryFilters query={query} onApply={apply} />
        </div>
      </div>
      <Table
        className="min-w-[1120px]"
        aria-label="Assessment history"
        aria-busy={history.isFetching}
      >
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>ID</TableHead>
            <TableHead className="w-[24%]">Assessment</TableHead>
            <TableHead>Questionnaire</TableHead>
            <TableHead>Model</TableHead>
            <TableHead>Submitted by</TableHead>
            <TableHead
              aria-sort={
                query.sortBy === 'createdAt'
                  ? query.sortDirection === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
              }
            >
              <button
                className="flex items-center gap-2 py-3"
                onClick={() => sort('createdAt')}
              >
                Submitted{sortIcon('createdAt')}
              </button>
            </TableHead>
            <TableHead
              aria-sort={
                query.sortBy === 'score'
                  ? query.sortDirection === 'asc'
                    ? 'ascending'
                    : 'descending'
                  : 'none'
              }
            >
              <button
                className="flex items-center gap-2 py-3"
                onClick={() => sort('score')}
              >
                Score{sortIcon('score')}
              </button>
            </TableHead>
            <TableHead>Decision</TableHead>
            <TableHead>Feedback</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {!error &&
            data?.items.map((item) => {
              const v = item.modelVersion.calculatorVersion;
              const base = `/calculators-management/${v.calculator.id}/versions/${v.id}`;
              return (
                <TableRow key={item.id}>
                  <TableCell
                    className="py-5 font-mono text-xs text-muted-foreground"
                    title={item.id}
                  >
                    {item.id.slice(0, 8)}
                  </TableCell>
                  <TableCell className="py-5">
                    <Link
                      className="font-medium text-primary hover:underline"
                      to={`/assessments/${item.id}`}
                    >
                      {v.calculator.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link className="hover:underline" to={base}>
                      v{v.version}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link
                      className="hover:underline"
                      to={`${base}/models/${item.modelVersion.id}`}
                    >
                      v{item.modelVersion.version}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {item.user ? (
                      <span title={item.user.id}>
                        {item.user.name?.trim() || 'Unnamed user'}
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell>
                    <DateWithTooltip value={item.createdAt} />
                  </TableCell>
                  <TableCell
                    className="tabular-nums"
                    title={`Score: ${item.score}`}
                  >
                    {scoreFormat.format(Number(item.score))}%
                  </TableCell>
                  <TableCell className="max-w-64 whitespace-normal break-words">
                    {item.decisionOption.label}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {item.feedbackCount > 0 ? item.feedbackCount : null}
                  </TableCell>
                </TableRow>
              );
            })}
          {(error || !data?.items.length) && (
            <TableRow>
              <TableCell
                colSpan={9}
                className="h-40 whitespace-normal text-center text-muted-foreground"
              >
                {history.isPending ? (
                  <span role="status">Loading assessments...</span>
                ) : error ? (
                  <div role="alert" className="space-y-3">
                    <p>Assessments could not be loaded. Please try again.</p>
                    <Button
                      variant="outline"
                      disabled={history.isFetching}
                      onClick={() => void history.refetch()}
                    >
                      Try again
                    </Button>
                  </div>
                ) : outOfRange ? (
                  <div className="space-y-3">
                    <p>This page is no longer available.</p>
                    <Button
                      variant="outline"
                      onClick={() =>
                        onChange({
                          ...query,
                          page: Math.max(1, data!.totalPages),
                        })
                      }
                    >
                      Go to last page
                    </Button>
                  </div>
                ) : filtered ? (
                  'No assessments match these filters.'
                ) : (
                  'No assessments have been submitted yet.'
                )}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-xs text-muted-foreground">
        <span className="tabular-nums">
          {data && !error
            ? `${data.items.length ? (data.page - 1) * data.pageSize + 1 : 0}–${data.items.length ? Math.min(data.page * data.pageSize, data.total) : 0} of ${data.total} ${data.total === 1 ? 'assessment' : 'assessments'}`
            : ' '}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <label htmlFor="assessment-page-size">Rows</label>
          <Select
            value={query.pageSize}
            onValueChange={(value) => {
              if (value) onChange({ ...query, page: 1, pageSize: value });
            }}
          >
            <SelectTrigger id="assessment-page-size" className="w-16">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...new Set([10, 20, 50, 100, query.pageSize ?? 10])]
                .sort((a, b) => a - b)
                .map((size) => (
                  <SelectItem key={size} value={size}>
                    {size}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            Page {data?.page ?? query.page} of{' '}
            {Math.max(1, data?.totalPages ?? 1)}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous page"
            disabled={history.isFetching || (query.page ?? 1) <= 1}
            onClick={() => onChange({ ...query, page: (query.page ?? 1) - 1 })}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next page"
            disabled={
              history.isFetching ||
              error ||
              !data ||
              data.page >= data.totalPages
            }
            onClick={() => onChange({ ...query, page: (query.page ?? 1) + 1 })}
          >
            <ChevronRight className="size-4" aria-hidden />
          </Button>
        </div>
      </div>
    </section>
  );
}
export function AssessmentHistoryPage() {
  const [params, setParams] = useSearchParams();
  const parsed = parseAssessmentHistoryQuery(params);
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">
          Assessment history
        </h1>
        <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
          Review submitted assessments, their original results, and clinical
          feedback status.
        </p>
      </header>
      {parsed.success ? (
        <HistoryTable
          query={parsed.data}
          onChange={(query) => setParams(assessmentHistorySearch(query))}
        />
      ) : (
        <div role="alert" className="space-y-3">
          <p className="text-sm text-muted-foreground">
            These assessment filters are invalid. Check the dates, identifiers
            and pagination.
          </p>
          <Button variant="outline" onClick={() => setParams({})}>
            Reset filters
          </Button>
        </div>
      )}
    </div>
  );
}
