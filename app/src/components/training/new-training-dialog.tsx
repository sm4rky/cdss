import { useState } from "react";
import { toast } from "sonner";
import { useCreateTrainingRun } from "@/hooks/use-training";
import { NewTrainingForm } from "@/components/training/new-training-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
export function NewTrainingDialog() {
  const [open, setOpen] = useState(false);
  const create = useCreateTrainingRun();
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (create.isPending) return;
        if (next) create.reset();
        setOpen(next);
      }}
    >
      <DialogTrigger render={<Button />}>New training</DialogTrigger>
      <DialogContent
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:max-w-[520px]"
        aria-describedby={undefined}
        showCloseButton={!create.isPending}
      >
        <DialogHeader className="pr-8">
          <DialogTitle className="text-xl leading-7 font-semibold tracking-tight">
            New training
          </DialogTitle>
        </DialogHeader>
        {open && (
          <NewTrainingForm
            pending={create.isPending}
            onCancel={() => setOpen(false)}
            onCreate={async (request) => {
              await create.mutateAsync(request);
              toast.success("Training run queued");
              setOpen(false);
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
