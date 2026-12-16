import { matrixSummary } from '@/components/training/training-details-data';

export function ConfusionMatrix({
  labels,
  matrix,
  total,
}: {
  labels: { id: string; label: string }[];
  matrix: number[][];
  total: number;
}) {
  const summary = matrixSummary(matrix, labels.length, total);
  if (total === 0 || !summary)
    return (
      <p role="status" className="py-8 text-sm text-muted-foreground">
        {total === 0
          ? 'No assessments in this dataset'
          : 'The evaluation is unavailable'}
      </p>
    );
  return (
    <figure aria-label="Training result confusion matrix" className="min-w-0">
      <div className="overflow-x-auto pb-2">
        <div
          role="table"
          aria-label="Training result confusion matrix"
          className="mx-auto grid w-full gap-1.5 sm:gap-2"
          style={{
            gridTemplateColumns: `minmax(88px, 1.25fr) repeat(${labels.length}, minmax(56px, 1fr))`,
            minWidth: 88 + labels.length * 60,
            maxWidth: 128 + labels.length * 112,
          }}
        >
          <div role="row" className="contents">
            <span role="columnheader" className="sr-only">
              Feedback / Model
            </span>
            <span aria-hidden />
            {labels.map((d) => (
              <span
                key={d.id}
                role="columnheader"
                className="flex min-w-0 items-end justify-center px-1 pb-2 text-center text-xs leading-5 break-words sm:text-sm"
              >
                {d.label}
              </span>
            ))}
          </div>
          {matrix.map((row, i) => (
            <div key={labels[i].id} role="row" className="contents">
              <span
                role="rowheader"
                className="flex min-w-0 items-center justify-end pr-2 text-right text-xs leading-5 break-words sm:pr-4 sm:text-sm"
              >
                {labels[i].label}
              </span>
              {row.map((count, j) => {
                const intensity =
                  count === 0 ? 0 : Math.round(12 + (count / summary.max) * 32);
                return (
                  <span
                    key={labels[j].id}
                    role="cell"
                    className={`flex aspect-square items-center justify-center rounded-md text-sm font-medium tabular-nums ${count === 0 ? 'bg-muted/50 text-muted-foreground' : 'text-foreground'}`}
                    style={
                      count
                        ? {
                            backgroundColor: `color-mix(in oklab, var(--primary) ${intensity}%, var(--background))`,
                          }
                        : undefined
                    }
                  >
                    {count}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}
