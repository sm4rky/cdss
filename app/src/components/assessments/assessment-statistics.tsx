import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  Rectangle,
  XAxis,
  YAxis,
  type BarShapeProps,
} from 'recharts';
import { useAssessmentStats } from '@/hooks/use-assessments';
import type { AssessmentStatsQuery } from '@/schemas/assessment.schema';
import {
  feedbackCoverage,
  fullStatisticsDate,
  mondayOfWeek,
  relativeWeekLabel,
  shiftDate,
  shortStatisticsDay,
  statisticsNumber,
  statisticsWeek,
  weekLabel,
  type AssessmentStatisticsDay,
} from '@/lib/assessment-statistics';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { AssessmentStatisticsHistory } from '@/components/assessments/assessment-statistics-history';
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';

export type AssessmentStatisticsProps = Pick<
  AssessmentStatsQuery,
  'calculatorId' | 'calculatorVersionId' | 'modelVersionId'
>;

const chartConfig = {
  withFeedback: { label: 'With feedback', color: 'var(--primary)' },
  withoutFeedback: {
    label: 'Without feedback',
    theme: {
      light: 'color-mix(in oklab, var(--primary) 32%, var(--background))',
      dark: 'color-mix(in oklab, var(--primary) 44%, var(--background))',
    },
  },
} satisfies ChartConfig;

function WithFeedbackBar(props: BarShapeProps) {
  const day = props.payload as AssessmentStatisticsDay;
  return (
    <Rectangle
      {...props}
      radius={day.withoutFeedback === 0 ? [4, 4, 0, 0] : 0}
    />
  );
}
function DayTick({
  x,
  y,
  payload,
}: {
  x?: number;
  y?: number;
  payload?: { value: string };
}) {
  if (!payload) return null;
  const date = new Date(`${payload.value}T00:00:00Z`);
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      className="fill-muted-foreground text-[11px]"
    >
      <tspan x={x} dy={12}>
        {shortStatisticsDay.format(date)}
      </tspan>
      <tspan x={x} dy={16}>
        {date.getUTCDate()}
      </tspan>
    </text>
  );
}
function StatisticsChart({ days }: { days: AssessmentStatisticsDay[] }) {
  return (
    <>
      <ChartContainer
        config={chartConfig}
        className="h-72 w-full min-w-0 aspect-auto rounded-md focus-within:ring-2 focus-within:ring-ring/50 sm:h-80"
      >
        <BarChart
          accessibilityLayer
          data={days}
          maxBarSize={48}
          margin={{ top: 24, right: 8, bottom: 0, left: 0 }}
        >
          <CartesianGrid vertical={false} />
          <XAxis
            dataKey="date"
            interval={0}
            tick={<DayTick />}
            tickLine={false}
            axisLine={false}
            height={44}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
            domain={[0, days.some((day) => day.total > 0) ? 'auto' : 1]}
            width={40}
            tickFormatter={(value) => statisticsNumber.format(value)}
          />
          <ChartTooltip
            content={
              <ChartTooltipContent
                className="min-w-52 gap-3 p-3 shadow-sm"
                labelFormatter={(_label, payload) => {
                  const day = payload[0]?.payload as
                    AssessmentStatisticsDay | undefined;
                  return day ? (
                    <div className="space-y-3">
                      <div>
                        {fullStatisticsDate.format(
                          new Date(`${day.date}T00:00:00Z`),
                        )}
                      </div>
                      <div className="flex justify-between gap-6 font-normal">
                        <span className="text-muted-foreground">
                          Total assessments
                        </span>
                        <span className="font-mono font-medium tabular-nums">
                          {statisticsNumber.format(day.total)}
                        </span>
                      </div>
                    </div>
                  ) : null;
                }}
              />
            }
          />
          <ChartLegend
            content={
              <ChartLegendContent className="flex-wrap gap-x-5 gap-y-2 pt-4" />
            }
          />
          <Bar
            dataKey="withFeedback"
            stackId="assessments"
            fill="var(--color-withFeedback)"
            shape={WithFeedbackBar}
            isAnimationActive={false}
          />
          <Bar
            dataKey="withoutFeedback"
            stackId="assessments"
            fill="var(--color-withoutFeedback)"
            radius={[4, 4, 0, 0]}
            isAnimationActive={false}
          >
            <LabelList
              dataKey="total"
              position="top"
              className="hidden fill-foreground tabular-nums sm:block"
              formatter={(value) =>
                Number(value) > 0 ? statisticsNumber.format(Number(value)) : ''
              }
            />
          </Bar>
        </BarChart>
      </ChartContainer>
      <div className="sr-only">
        <table>
          <caption>Daily assessment statistics (UTC)</caption>
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">Total assessments</th>
              <th scope="col">With feedback</th>
              <th scope="col">Without feedback</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">
                  {fullStatisticsDate.format(new Date(`${day.date}T00:00:00Z`))}
                </th>
                <td>{statisticsNumber.format(day.total)}</td>
                <td>{statisticsNumber.format(day.withFeedback)}</td>
                <td>{statisticsNumber.format(day.withoutFeedback)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ScopedStatistics(scope: AssessmentStatisticsProps) {
  const currentWeek = mondayOfWeek();
  const [week, setWeek] = useState(currentWeek);
  const selectedWeek = week > currentWeek ? currentWeek : week;
  const stats = useAssessmentStats({
    ...scope,
    from: selectedWeek,
    to: shiftDate(selectedWeek, 6),
  });
  let days: AssessmentStatisticsDay[] | undefined;
  let invalid = false;
  if (stats.data) {
    try {
      days = statisticsWeek(stats.data, selectedWeek);
    } catch {
      invalid = true;
    }
  }
  const failed = stats.isError || invalid;
  const ready = !failed && !!days && !!stats.data;
  const metrics = [
    [
      'Total assessments',
      ready ? statisticsNumber.format(stats.data.totalSubmitted) : '—',
    ],
    [
      'With feedback',
      ready ? statisticsNumber.format(stats.data.totalWithFeedback) : '—',
    ],
    [
      'Feedback coverage',
      ready
        ? feedbackCoverage(
            stats.data.totalSubmitted,
            stats.data.totalWithFeedback,
          )
        : '—',
    ],
  ];
  return (
    <div className="min-w-0 space-y-4">
      <section
        aria-label="Assessment statistics"
        aria-busy={stats.isFetching}
        className="min-w-0 space-y-6"
      >
        <div className="flex items-center justify-between gap-3">
          <Button
            variant="outline"
            size="icon"
            className="size-10 shrink-0"
            aria-label="Previous week"
            onClick={() => setWeek(shiftDate(selectedWeek, -7))}
          >
            <ChevronLeft className="size-4" strokeWidth={1.5} aria-hidden />
          </Button>
          <div className="min-w-0 space-y-1 text-center" aria-live="polite">
            <p className="text-sm font-medium tabular-nums">
              {weekLabel(selectedWeek)}
            </p>
            <p className="text-xs text-muted-foreground">
              {relativeWeekLabel(selectedWeek, currentWeek)}
            </p>
          </div>
          <Button
            variant="outline"
            size="icon"
            className="size-10 shrink-0"
            aria-label="Next week"
            disabled={selectedWeek >= currentWeek}
            onClick={() => setWeek(shiftDate(selectedWeek, 7))}
          >
            <ChevronRight className="size-4" strokeWidth={1.5} aria-hidden />
          </Button>
        </div>
        <dl className="grid grid-cols-3 gap-3 sm:gap-6">
          {metrics.map(([label, value]) => (
            <div key={label} className="min-w-0 space-y-2">
              <dt className="text-xs leading-5 text-muted-foreground sm:text-sm">
                {label}
              </dt>
              <dd className="text-xl font-semibold tabular-nums sm:text-2xl">
                {stats.isPending ? (
                  <Skeleton className="h-8 w-16 max-w-full motion-reduce:animate-none" />
                ) : (
                  value
                )}
              </dd>
            </div>
          ))}
        </dl>
        {failed ? (
          <div
            role="alert"
            className="flex h-72 flex-col items-center justify-center gap-3 text-center sm:h-80"
          >
            <p className="text-sm text-muted-foreground">
              Unable to load assessment statistics.
            </p>
            <Button
              variant="outline"
              disabled={stats.isFetching}
              onClick={() => void stats.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : stats.isPending ? (
          <div role="status">
            <span className="sr-only">Loading assessment statistics</span>
            <Skeleton className="h-72 w-full motion-reduce:animate-none sm:h-80" />
          </div>
        ) : days ? (
          <StatisticsChart days={days} />
        ) : null}
      </section>
      <div className="min-w-0 border-t pt-4">
        <AssessmentStatisticsHistory
          fixed={{ ...scope, from: selectedWeek, to: shiftDate(selectedWeek, 6) }}
        />
      </div>
    </div>
  );
}

export function AssessmentStatistics({
  calculatorId,
  calculatorVersionId,
  modelVersionId,
}: AssessmentStatisticsProps) {
  return (
    <ScopedStatistics
      key={JSON.stringify([calculatorId, calculatorVersionId, modelVersionId])}
      calculatorId={calculatorId}
      calculatorVersionId={calculatorVersionId}
      modelVersionId={modelVersionId}
    />
  );
}
