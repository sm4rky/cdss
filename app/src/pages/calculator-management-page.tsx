import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Search,
} from 'lucide-react';
import { useManagedCalculators } from '@/hooks/use-calculator-management';
import type { CalculatorListQuery } from '@/schemas/calculator-management.schema';
import { NewCalculatorDialog } from '@/components/calculators/new-calculator-dialog';
import { getCalculatorApiError } from '@/lib/calculator-api-error';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const timestampFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});
const filters = [
  ['all', 'All'],
  ['published', 'Published'],
  ['unpublished', 'Not published'],
] as const;

export function CalculatorManagementPage() {
  const [search, setSearch] = useState('');
  const [params, setParams] = useState<CalculatorListQuery>({
    page: 1,
    pageSize: 10,
    publication: 'all',
    search: '',
    sortBy: 'updatedAt',
    sortOrder: 'desc',
  });
  const query = useManagedCalculators(params);
  useEffect(() => {
    const timer = setTimeout(
      () =>
        setParams((p) =>
          p.search === search.trim()
            ? p
            : { ...p, search: search.trim(), page: 1 },
        ),
      300,
    );
    return () => clearTimeout(timer);
  }, [search]);
  const data = query.data;
  const error = query.error ? getCalculatorApiError(query.error) : null;
  function sort(sortBy: 'name' | 'updatedAt') {
    setParams((p) => ({
      ...p,
      page: 1,
      sortBy,
      sortOrder: p.sortBy === sortBy && p.sortOrder === 'asc' ? 'desc' : 'asc',
    }));
  }
  function sortIcon(column: 'name' | 'updatedAt') {
    if (params.sortBy !== column) return null;
    const Icon = params.sortOrder === 'asc' ? ArrowUp : ArrowDown;
    return <Icon className="size-3.5" strokeWidth={1.5} aria-hidden />;
  }
  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-8 px-4 py-6 sm:px-8 sm:py-8">
      <div className="flex flex-col items-start gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            Calculators management
          </h1>
          <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
            Create calculators with questionnaires and scoring models, then
            publish them for users.
          </p>
        </div>
        <NewCalculatorDialog />
      </div>
      <section aria-label="Calculators">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4 border-b">
          <div className="flex gap-5" aria-label="Publication filters">
            {filters.map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={params.publication === value}
                onClick={() =>
                  setParams((p) => ({ ...p, publication: value, page: 1 }))
                }
                className={`flex items-center gap-2 border-b-2 py-3 text-sm transition-colors focus-visible:outline-primary ${params.publication === value ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
              >
                {label}
                <span className="text-xs tabular-nums text-muted-foreground">
                  {data?.counts[value] ?? ''}
                </span>
              </button>
            ))}
          </div>
          <div className="relative mb-3 w-full sm:w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              strokeWidth={1.5}
            />
            <Input
              aria-label="Search calculators"
              placeholder="Search calculators"
              value={search}
              maxLength={200}
              onChange={(event) => setSearch(event.target.value)}
              className="pl-9"
            />
          </div>
        </div>
        <Table
          className="min-w-[680px]"
          aria-label="Calculators"
          aria-busy={query.isFetching}
        >
          <TableHeader className="bg-muted/40">
            <TableRow>
              <TableHead
                className="w-[36%]"
                aria-sort={
                  params.sortBy === 'name'
                    ? params.sortOrder === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
              >
                <button
                  className="flex items-center gap-2 py-3"
                  onClick={() => sort('name')}
                >
                  Calculator{sortIcon('name')}
                </button>
              </TableHead>
              <TableHead>Publication</TableHead>
              <TableHead>Questionnaire</TableHead>
              <TableHead>Model</TableHead>
              <TableHead
                aria-sort={
                  params.sortBy === 'updatedAt'
                    ? params.sortOrder === 'asc'
                      ? 'ascending'
                      : 'descending'
                    : 'none'
                }
              >
                <button
                  className="flex items-center gap-2 py-3"
                  onClick={() => sort('updatedAt')}
                >
                  Updated{sortIcon('updatedAt')}
                </button>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data?.items.map((calculator) => (
              <TableRow key={calculator.id}>
                <TableCell className="py-5">
                  <Link
                    className="font-medium text-primary hover:underline"
                    to={`/calculators-management/${calculator.id}`}
                  >
                    {calculator.name}
                  </Link>
                </TableCell>
                <TableCell>
                  {calculator.publication && (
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
                  {calculator.publication && (
                    <Link
                      className="hover:underline"
                      to={`/calculators-management/${calculator.id}/versions/${calculator.publication.calculatorVersionId}`}
                    >
                      v{calculator.publication.version}
                    </Link>
                  )}
                </TableCell>
                <TableCell>
                  {calculator.publication && (
                    <Link
                      className="hover:underline"
                      to={`/calculators-management/${calculator.id}/versions/${calculator.publication.calculatorVersionId}/models/${calculator.publication.modelVersionId}`}
                    >
                      v{calculator.publication.modelVersion}
                    </Link>
                  )}
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <time dateTime={calculator.updatedAt} tabIndex={0} />
                      }
                      className="cursor-default"
                    >
                      {dateFormat.format(new Date(calculator.updatedAt))}
                    </TooltipTrigger>
                    <TooltipContent>
                      {timestampFormat.format(new Date(calculator.updatedAt))}
                    </TooltipContent>
                  </Tooltip>
                </TableCell>
              </TableRow>
            ))}
            {!data?.items.length && (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="h-40 whitespace-normal text-center text-muted-foreground"
                >
                  {query.isPending ? (
                    <span role="status">Loading calculators…</span>
                  ) : error ? (
                    <div role="alert" className="space-y-3">
                      <p>
                        {error.status === 403
                          ? 'Forbidden. Clinician access is required.'
                          : error.messages.join(' ')}
                      </p>
                      <Button
                        variant="outline"
                        onClick={() => void query.refetch()}
                        disabled={query.isFetching}
                      >
                        Try again
                      </Button>
                    </div>
                  ) : params.search || params.publication !== 'all' ? (
                    'No calculators found.'
                  ) : (
                    'No calculators yet. Create your first calculator to get started.'
                  )}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t pt-4 text-xs text-muted-foreground">
          <span className="tabular-nums">
            {data
              ? `${data.total === 0 ? 0 : (data.page - 1) * data.pageSize + 1}–${Math.min(data.page * data.pageSize, data.total)} of ${data.total} ${data.total === 1 ? 'calculator' : 'calculators'}`
              : ' '}
          </span>
          <div className="flex items-center gap-3">
            <label htmlFor="calculator-page-size">Rows</label>
            <Select
              value={params.pageSize}
              onValueChange={(value) => {
                if (value)
                  setParams((p) => ({ ...p, pageSize: value, page: 1 }));
              }}
            >
              <SelectTrigger id="calculator-page-size" className="w-16">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[10, 20, 50].map((size) => (
                  <SelectItem key={size} value={size}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="tabular-nums">
              Page {data?.page ?? params.page} of{' '}
              {Math.max(1, data?.totalPages ?? 1)}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="Previous page"
              disabled={query.isFetching || (params.page ?? 1) <= 1}
              onClick={() =>
                setParams((p) => ({ ...p, page: (p.page ?? 1) - 1 }))
              }
            >
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="Next page"
              disabled={
                query.isFetching || !data || data.page >= data.totalPages
              }
              onClick={() =>
                setParams((p) => ({ ...p, page: (p.page ?? 1) + 1 }))
              }
            >
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      </section>
    </div>
  );
}
