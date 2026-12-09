import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});
const timestampFormat = new Intl.DateTimeFormat('en-US', {
  dateStyle: 'full',
  timeStyle: 'long',
});
export function DateWithTooltip({ value }: { value: string }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<time dateTime={value} tabIndex={0} />}
        className="cursor-default text-xs text-muted-foreground"
      >
        {dateFormat.format(new Date(value))}
      </TooltipTrigger>
      <TooltipContent>{timestampFormat.format(new Date(value))}</TooltipContent>
    </Tooltip>
  );
}

