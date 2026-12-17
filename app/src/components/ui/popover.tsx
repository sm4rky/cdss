import { Popover as PopoverPrimitive } from '@base-ui/react/popover';
import { cn } from 'cn';

export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverTitle = PopoverPrimitive.Title;

export function PopoverContent({
  className,
  align,
  ...props
}: PopoverPrimitive.Popup.Props & {
  align?: PopoverPrimitive.Positioner.Props['align'];
}) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Positioner
        sideOffset={8}
        align={align}
        className="z-50 outline-none"
      >
        <PopoverPrimitive.Popup
          className={cn(
            'max-h-(--available-height) w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border bg-popover p-2 text-popover-foreground shadow-md outline-none',
            className,
          )}
          {...props}
        />
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}
