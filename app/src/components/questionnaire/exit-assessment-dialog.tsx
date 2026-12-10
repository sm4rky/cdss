import { useRef } from 'react';
import { AlertDialog } from '@base-ui/react/alert-dialog';
import { Button } from '@/components/ui/button';
import { DialogFooter, DialogHeader } from '@/components/ui/dialog';
export function ExitAssessmentDialog({
  open,
  onContinue,
  onExit,
}: {
  open: boolean;
  onContinue: () => void;
  onExit: () => void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(open) => {
        if (!open) onContinue();
      }}
    >
      <AlertDialog.Portal>
        <AlertDialog.Backdrop className="fixed inset-0 z-50 bg-black/10 supports-backdrop-filter:backdrop-blur-xs" />
        <AlertDialog.Popup
          initialFocus={cancel}
          className="fixed top-1/2 left-1/2 z-50 grid w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 outline-none"
        >
          <DialogHeader>
            <AlertDialog.Title className="font-heading text-base leading-none font-medium">
              Exit assessment?
            </AlertDialog.Title>
            <AlertDialog.Description className="text-sm leading-6 text-muted-foreground">
              Your current answers will be discarded. This action cannot be
              undone.
            </AlertDialog.Description>
          </DialogHeader>
          <DialogFooter>
            <Button ref={cancel} variant="outline" onClick={onContinue}>
              Continue
            </Button>
            <Button variant="destructive" onClick={onExit}>
              Exit
            </Button>
          </DialogFooter>
        </AlertDialog.Popup>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
