import { useState } from "react";
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, useSortable, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reorderCascade } from "@/lib/cascadeOrder";
import type { RoutingStep } from "@/lib/aiRouting";

function Row({ id, label, editing, disabled }: { id: string; label: string; editing: boolean; disabled: boolean }) {
  const { setNodeRef, attributes, listeners, transform, transition } = useSortable({ id, disabled: !editing || disabled });
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex min-w-0 items-center gap-2 rounded-md bg-card px-2 py-1.5">
    {editing && <Button variant="ghost" size="icon" disabled={disabled} className="touch-none shrink-0" title={`Déplacer ${label}`} aria-label={`Déplacer ${label}`} {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></Button>}
    <span className="w-4 text-xs font-bold text-primary">{Number(id) + 1}</span><span className="min-w-0 flex-1 break-words text-xs">{label}</span>
  </div>;
}

export default function CascadeOrder({ steps, onChange, label, disabled, title }: { steps: RoutingStep[]; onChange: (steps: RoutingStep[]) => void; label: (step: RoutingStep) => string; disabled: boolean; title: string }) {
  const [editing, setEditing] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const ids = steps.map((_, i) => String(i));
  return <div className="space-y-1 rounded-lg bg-muted/40 p-2">
    <div className="flex items-center justify-between"><span className="text-xs text-muted-foreground">Ordre de priorité</span>
      <Button variant="ghost" size="icon" className="text-muted-foreground/60" disabled={disabled} aria-pressed={editing} title="Réorganiser la cascade" aria-label={`Réorganiser ${title}`} onClick={() => setEditing(v => !v)}>{editing ? <Check className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}</Button>
    </div>
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && !disabled) onChange(reorderCascade(steps, Number(active.id), Number(over.id))); }}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>{steps.map((s, i) => <Row key={i} id={String(i)} label={label(s)} editing={editing} disabled={disabled} />)}</SortableContext>
    </DndContext>
  </div>;
}