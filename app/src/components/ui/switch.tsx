import { Switch as SwitchPrimitive } from '@base-ui/react/switch';
import { cn } from 'cn';
import { SpringSwitchThumb } from '@/components/ui/spring-switch-thumb';

export function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'relative inline-flex h-8 w-[52px] shrink-0 cursor-pointer items-center rounded-full border-0 bg-input p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        aria-hidden="true"
        className="pointer-events-none absolute top-[3px] left-[3px] block size-[26px] rounded-full bg-white"
        render={(thumbProps, state) => <SpringSwitchThumb {...thumbProps} checked={state.checked} />}
      />
    </SwitchPrimitive.Root>
  );
}
