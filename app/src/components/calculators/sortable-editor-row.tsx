import type { ReactNode } from 'react';
import { useSortable } from '@dnd-kit/react/sortable';
import { GripVertical } from 'lucide-react';

export function SortableEditorRow({
  id,
  index,
  label,
  disabled,
  children,
}: {
  id: string;
  index: number;
  label: string;
  disabled: boolean;
  children: ReactNode;
}) {
  const { ref, handleRef, isDragSource } = useSortable({ id, index, disabled });
  return (
    <li
      ref={ref}
      className={`relative flex gap-2 border-b bg-background py-6 sm:gap-4 ${isDragSource ? 'z-10 opacity-60' : ''}`}
    >
      <button
        type="button"
        ref={handleRef}
        disabled={disabled}
        aria-label={`Reorder ${label}`}
        title="Drag to reorder, or press Space and use the arrow keys"
        className="mt-1 flex size-8 shrink-0 touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50 cursor-grab active:cursor-grabbing"
      >
        <GripVertical className="size-4" strokeWidth={1.5} aria-hidden />
      </button>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}
