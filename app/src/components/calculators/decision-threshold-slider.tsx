import { useRef, useState } from 'react';
import { Slider } from '@base-ui/react/slider';
import { cn } from 'cn';
import {
  decisionColor,
  SCORE_MAX,
  thresholdGroups,
  thresholdText,
} from '@/components/calculators/decision-thresholds';
import { ThresholdGroupMarker } from '@/components/calculators/threshold-group-marker';

export function DecisionThresholdSlider({
  decisions,
  units,
  disabled,
  onChange,
}: {
  decisions: { id: string; label: string; position: number }[];
  units: (number | null)[];
  disabled: boolean;
  onChange: (id: string, units: number) => void;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const draggingId = useRef<string | null>(null);
  const inputs = useRef(new Map<string, HTMLInputElement>());
  const configured = units.flatMap((value, index) =>
    value === null ? [] : [{ value, index, id: decisions[index].id }],
  );
  const groups = thresholdGroups(units);
  const duplicates = groups.filter((group) => group.indexes.length > 1);
  function focusThumb(id: string) {
    inputs.current.get(id)?.focus();
  }
  return (
    <div className="px-6 pt-6 pb-4 sm:px-8">
      <Slider.Root
        aria-label="Decision thresholds"
        value={configured.map((entry) => entry.value / 10_000)}
        min={0}
        max={100}
        step={0.0001}
        largeStep={1}
        disabled={disabled}
        thumbCollisionBehavior="none"
        onPointerUpCapture={() => {
          draggingId.current = null;
          setSelected(null);
        }}
        onPointerCancelCapture={() => {
          draggingId.current = null;
          setSelected(null);
        }}
        onValueChange={(next, details) => {
          if (details.reason === 'track-press') {
            details.cancel();
            return;
          }
          const id =
            draggingId.current ?? configured[details.activeThumbIndex]?.id;
          const activeIndex = configured.findIndex((entry) => entry.id === id);
          const entry = configured[activeIndex];
          if (!entry || entry.index === 0) {
            details.cancel();
            return;
          }
          const lower = configured[activeIndex - 1]?.value ?? 0;
          const upper = configured[activeIndex + 1]?.value ?? SCORE_MAX;
          const value = Math.min(
            upper,
            Math.max(lower, Math.round(next[activeIndex] * 10_000)),
          );
          onChange(entry.id, value);
        }}
        onValueCommitted={(_, details) => {
          draggingId.current = null;
          if (details.reason === 'drag') setSelected(null);
        }}
      >
        <Slider.Control className="relative flex h-12 w-full touch-none items-center select-none">
          <Slider.Track className="relative h-3 w-full overflow-hidden rounded-sm bg-muted">
            {units.map((start, index) => {
              const end =
                index === units.length - 1 ? SCORE_MAX : units[index + 1];
              if (start === null || end === null) return null;
              return (
                <span
                  key={decisions[index].id}
                  data-decision-segment={decisions[index].id}
                  className="absolute inset-y-0"
                  style={{
                    left: `${start / 10_000}%`,
                    width: `${(end - start) / 10_000}%`,
                    backgroundColor: decisionColor(index, decisions.length),
                  }}
                />
              );
            })}
          </Slider.Track>
          {configured.map((entry, thumbIndex) => {
            const grouped = duplicates.some((group) =>
              group.indexes.includes(entry.index),
            );
            const hidden =
              entry.index === 0 || (grouped && selected !== entry.id);
            return (
              <Slider.Thumb
                key={entry.id}
                index={thumbIndex}
                data-threshold-id={entry.id}
                inputRef={(input) => {
                  if (input) inputs.current.set(entry.id, input);
                  else inputs.current.delete(entry.id);
                }}
                aria-label={`${decisions[entry.index].label} minimum score`}
                getAriaValueText={() => `${thresholdText(entry.value)} points`}
                disabled={disabled || entry.index === 0}
                tabIndex={hidden ? -1 : 0}
                aria-hidden={hidden}
                className={cn(
                  'group flex size-11 items-center justify-center outline-none',
                  hidden && 'pointer-events-none opacity-0',
                )}
                onFocus={() => setSelected(entry.id)}
                onBlur={() => {
                  setSelected((current) =>
                    current === entry.id ? null : current,
                  );
                }}
                onPointerDownCapture={() => {
                  draggingId.current = entry.id;
                  setSelected(entry.id);
                }}
                onKeyDown={() => {
                  draggingId.current = entry.id;
                }}
                onKeyUp={() => {
                  draggingId.current = null;
                }}
              >
                <span className="size-6 rounded-full border-2 border-foreground bg-background shadow-sm group-focus-within:ring-2 group-focus-within:ring-ring group-focus-within:ring-offset-2 group-focus-within:ring-offset-background" />
                <span className="pointer-events-none absolute -top-5 hidden rounded bg-background px-1 text-xs tabular-nums group-focus-within:block group-data-dragging:block">
                  {thresholdText(entry.value)}
                </span>
              </Slider.Thumb>
            );
          })}
          {duplicates.map((group) => (
            <ThresholdGroupMarker
              key={group.value}
              {...group}
              marker
              hidden={group.indexes.some(
                (index) => decisions[index].id === selected,
              )}
              units={units}
              decisions={decisions}
              disabled={disabled}
              onSelect={setSelected}
              focusThumb={focusThumb}
            />
          ))}
        </Slider.Control>
      </Slider.Root>
      <div
        className="flex justify-between text-xs tabular-nums text-muted-foreground"
        aria-hidden="true"
      >
        <span>0</span>
        <span>25</span>
        <span>50</span>
        <span>75</span>
        <span>100</span>
      </div>
      {!!duplicates.length && (
        <div
          className="mt-3 flex flex-wrap gap-x-2"
          aria-label="Shared thresholds"
        >
          {duplicates.map((group) => (
            <ThresholdGroupMarker
              key={group.value}
              {...group}
              units={units}
              decisions={decisions}
              disabled={disabled}
              onSelect={setSelected}
              focusThumb={focusThumb}
            />
          ))}
        </div>
      )}
    </div>
  );
}
