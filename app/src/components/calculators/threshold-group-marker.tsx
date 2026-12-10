import { useRef, useState } from 'react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  thresholdDirection,
  thresholdText,
} from '@/components/calculators/decision-thresholds';

export function ThresholdGroupMarker({
  value,
  indexes,
  units,
  decisions,
  disabled,
  onSelect,
  focusThumb,
  marker = false,
  hidden = false,
}: {
  value: number;
  indexes: number[];
  units: (number | null)[];
  decisions: { id: string; label: string; position: number }[];
  disabled: boolean;
  onSelect: (id: string) => void;
  focusThumb: (id: string) => void;
  marker?: boolean;
  hidden?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const chosen = useRef<string | null>(null);
  const label = `${thresholdText(value)} · ${indexes.length} decisions`;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        aria-label={label}
        tabIndex={hidden ? -1 : undefined}
        aria-hidden={hidden}
        onPointerDown={(event) => event.stopPropagation()}
        style={
          marker
            ? {
                left: `${value / 10_000}%`,
                opacity: hidden ? 0 : undefined,
                pointerEvents: hidden ? 'none' : undefined,
              }
            : undefined
        }
        className={
          marker
            ? 'absolute flex size-11 -translate-x-1/2 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring'
            : 'min-h-11 rounded-md px-3 text-xs tabular-nums text-foreground underline decoration-border underline-offset-4 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50'
        }
      >
        {marker ? (
          <span className="flex size-6 items-center justify-center rounded-full border-2 border-foreground bg-background text-xs font-medium tabular-nums">
            {indexes.length}
          </span>
        ) : (
          label
        )}
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        finalFocus={() => {
          if (!chosen.current) return true;
          focusThumb(chosen.current);
          chosen.current = null;
          return false;
        }}
      >
        <ul>
          {indexes.map((index) => {
            const direction = thresholdDirection(indexes, index, units);
            const decision = decisions[index];
            return (
              <li key={decision.id}>
                <button
                  type="button"
                  disabled={!direction}
                  className="flex min-h-11 w-full items-center justify-between gap-4 rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
                  onClick={() => {
                    chosen.current = decision.id;
                    onSelect(decision.id);
                    setOpen(false);
                  }}
                >
                  <span className="min-w-0 break-words">{decision.label}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {index === indexes[0]
                      ? 'Drag left'
                      : index === indexes.at(-1)
                        ? 'Drag right'
                        : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
