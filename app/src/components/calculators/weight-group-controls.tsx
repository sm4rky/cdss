import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import {
  equalWeights,
  percentageTotal,
  toggleRelative,
  type WeightGroup,
} from '@/components/calculators/relative-weights';

export function WeightGroupControls({
  id,
  label,
  group,
  baseline,
  disabled,
  onChange,
  onError,
}: {
  id: string;
  label: string;
  group: WeightGroup;
  baseline: WeightGroup;
  disabled: boolean;
  onChange: (group: WeightGroup) => void;
  onError: (message: string) => void;
}) {
  const canEnableRelative =
    percentageTotal(group) === '100' &&
    group.entries.every((entry) => {
      const value = entry.percentage.trim();
      return /^\d{1,3}(\.\d{1,2})?$/.test(value) && Number(value) <= 100;
    });
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 py-4">
      <div className="space-y-2">
        <div className="flex items-center gap-3">
          <Switch
            id={id}
            aria-label={label}
            aria-describedby="model-editor-notice"
            checked={group.relativeMode}
            disabled={disabled}
            onCheckedChange={(checked) => {
              if (checked && !canEnableRelative) {
                onError(
                  'Weights must total 100% before enabling relative weight.',
                );
                return;
              }
              onChange(toggleRelative(group, checked));
            }}
          />
          <label htmlFor={id} className="text-sm font-medium">
            Relative weight
          </label>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-10 px-4 py-2"
          disabled={disabled || !group.entries.length}
          onClick={() => onChange(equalWeights(group))}
        >
          Equal weights
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-auto min-h-10 px-4 py-2"
          disabled={disabled}
          onClick={() =>
            onChange({ ...baseline, relativeMode: group.relativeMode })
          }
        >
          Reset weights
        </Button>
      </div>
    </div>
  );
}
