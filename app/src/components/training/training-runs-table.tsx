import { trainingFilterCount } from "@/lib/training-list-query";
import { Link } from "react-router-dom";
import { DateWithTooltip } from "@/components/shared/date-with-tooltip";
import { trainingStatuses } from "@/components/training/training-status";
import { TrainingRunsFilters } from "@/components/training/training-runs-filters";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { useTrainingRuns } from "@/hooks/use-training";
import { useCalculatorFilterOptions } from "@/hooks/use-calculator-management";
import { type TrainingListQuery } from "@/schemas/training.schema";
import { getApiStatus } from "@/api/api-client";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
const timeFormat = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

type Props = {
  query: TrainingListQuery;
  onChange: (query: TrainingListQuery) => void;
};
export function TrainingRunsTable({ query, onChange }: Props) {
  const runs = useTrainingRuns(query);
  const calculators = useCalculatorFilterOptions();
  const names = new Map(
    calculators.data?.pages
      .flatMap((page) => page.items)
      .map((c) => [c.id, c.name]),
  );
  const data = runs.data;
  const error = runs.isError;
  const filtered = trainingFilterCount(query) > 0;
  const outOfRange = !!data && data.page > Math.max(1, data.totalPages);
  const reset = () =>
    onChange({
      page: 1,
      pageSize: query.pageSize,
      sortBy: query.sortBy,
      sortOrder: query.sortOrder,
    });
  const columns = [
    { key: "status", label: "Status" },
    { key: "createdAt", label: "Created" },
  ] as const;
  return (
    <section
      aria-label="Training runs"
      className="min-w-0 max-w-full space-y-0"
    >
      <div className="flex justify-end border-b">
        <div className="flex items-center gap-3">
          {filtered && (
            <Button variant="ghost" className="mb-3" onClick={reset}>
              Clear filters
            </Button>
          )}
          <TrainingRunsFilters query={query} onChange={onChange} />
        </div>
      </div>
      <Table
        className="min-w-[960px]"
        aria-label="Training runs"
        aria-busy={runs.isFetching}
      >
        <TableHeader className="bg-muted/40">
          <TableRow>
            <TableHead>Run</TableHead>
            <TableHead className="w-[25%]">Calculator</TableHead>
            <TableHead>Questionnaire</TableHead>
            <TableHead>Base model</TableHead>
            {columns.map((column) => (
              <TableHead
                key={column.key}
                aria-sort={
                  query.sortBy === column.key
                    ? query.sortOrder === "asc"
                      ? "ascending"
                      : "descending"
                    : "none"
                }
              >
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-sm py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                  onClick={() =>
                    onChange({
                      ...query,
                      page: 1,
                      sortBy: column.key,
                      sortOrder:
                        query.sortBy === column.key && query.sortOrder === "asc"
                          ? "desc"
                          : "asc",
                    })
                  }
                >
                  {column.label}
                  {query.sortBy === column.key &&
                    (query.sortOrder === "asc" ? (
                      <ArrowUp
                        className="size-3.5"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                    ) : (
                      <ArrowDown
                        className="size-3.5"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                    ))}
                </button>
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {!error &&
            data?.items.map((run) => {
              const version = run.baseModelVersion.calculatorVersion;
              const path = `/calculators-management/${version.calculatorId}/versions/${version.id}`;
              const status = trainingStatuses[run.status];
              return (
                <TableRow key={run.id}>
                  <TableCell className="py-5">
                    <Link
                      to={`/training/${run.id}`}
                      title={run.id}
                      aria-label={`View training run ${run.id}`}
                      className="rounded-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      <span className="font-mono text-xs">
                        {run.id.slice(0, 8)}
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="max-w-80 whitespace-normal">
                    <Link
                      className="font-medium hover:underline"
                      to={`/calculators-management/${version.calculatorId}`}
                    >
                      {names.get(version.calculatorId) ??
                        `Calculator ${version.calculatorId.slice(0, 8)}`}
                    </Link>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <Link className="hover:underline" to={path}>
                      Questionnaire v{version.version}
                    </Link>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <Link
                      className="hover:underline"
                      to={`${path}/models/${run.baseModelVersionId}`}
                    >
                      Model v{run.baseModelVersion.version}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-flex rounded-md px-2 py-1 text-xs font-medium ${status.color}`}
                    >
                      {status.label}
                    </span>
                  </TableCell>
                  <TableCell className="tabular-nums">
                    <div className="space-y-1">
                      <DateWithTooltip value={run.createdAt} />
                      <div className="text-xs text-muted-foreground">
                        {timeFormat.format(new Date(run.createdAt))}
                      </div>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          {(error || !data?.items.length) && (
            <TableRow>
              <TableCell
                colSpan={6}
                className="h-48 whitespace-normal text-center text-sm text-muted-foreground"
              >
                {runs.isPending ? (
                  <span role="status">Loading training runs...</span>
                ) : error ? (
                  <div role="alert" className="space-y-3">
                    <p>
                      {getApiStatus(runs.error) === 403
                        ? "Clinician access is required to view training runs."
                        : "Training runs could not be loaded. Please try again."}
                    </p>
                    <Button
                      variant="outline"
                      disabled={runs.isFetching}
                      onClick={() => void runs.refetch()}
                    >
                      Retry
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
                ) : (
                  <div className="space-y-3">
                    <p>
                      {filtered
                        ? "No training runs match these filters."
                        : "No training runs yet."}
                    </p>
                    {filtered && (
                      <Button variant="outline" onClick={reset}>
                        Reset filters
                      </Button>
                    )}
                  </div>
                )}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-xs text-muted-foreground">
        <span aria-live="polite" className="tabular-nums">
          {data && !error
            ? `Showing ${data.items.length ? (data.page - 1) * data.pageSize + 1 : 0}–${data.items.length ? Math.min(data.page * data.pageSize, data.total) : 0} of ${data.total} runs`
            : runs.isPending
              ? "Loading results"
              : "Results unavailable"}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <Label htmlFor="training-page-size" className="text-xs font-normal">
            Rows
          </Label>
          <Select
            value={query.pageSize ?? 10}
            onValueChange={(value) => {
              if (value) onChange({ ...query, page: 1, pageSize: value });
            }}
          >
            <SelectTrigger id="training-page-size" className="w-20">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[...new Set([10, 20, 50, query.pageSize ?? 10])]
                .sort((a, b) => a - b)
                .map((size) => (
                  <SelectItem key={size} value={size}>
                    {size}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
          <span className="tabular-nums">
            Page {query.page ?? 1} of{" "}
            {data && !error ? Math.max(1, data.totalPages) : "—"}
          </span>
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous page"
            disabled={runs.isFetching || (query.page ?? 1) <= 1}
            onClick={() => onChange({ ...query, page: (query.page ?? 1) - 1 })}
          >
            <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next page"
            disabled={
              runs.isFetching || error || !data || data.page >= data.totalPages
            }
            onClick={() => onChange({ ...query, page: (query.page ?? 1) + 1 })}
          >
            <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
      </div>
    </section>
  );
}
