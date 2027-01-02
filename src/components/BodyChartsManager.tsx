import React, { useState } from "react";
import { DndContext, closestCenter, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { restrictToParentElement } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Pencil, Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { CHART_COLORS } from "./CustomChartsManager";
import { BODY_METRICS, defaultBodyCharts, type BodyChartConfig } from "@/lib/body-charts";

function Chip({ chart, edit }: { chart: BodyChartConfig; edit: () => void }) {
  const { setNodeRef, attributes, listeners, transform, transition } = useSortable({ id: chart.key });
  const title = BODY_METRICS.find(m => m.key === chart.key)!.title;
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex items-center rounded-full bg-muted px-1">
    <button {...attributes} {...listeners} className="min-h-11 min-w-11 touch-none flex items-center justify-center" aria-label={`Réordonner ${title}`}><GripVertical size={16} /></button>
    <span className="w-2.5 h-2.5 rounded-full mr-2" style={{ backgroundColor: chart.color }} />
    <span className={`text-xs ${chart.hidden ? "text-muted-foreground line-through" : "font-medium"}`}>{title}</span>
    <Button variant="ghost" size="icon" className="h-11 w-11 rounded-full" aria-label={`Modifier ${title}`} onClick={edit}><Pencil size={14} /></Button>
  </div>;
}
export default function BodyChartsManager({ charts, onSave, disabled = false, headerAction }: { charts: BodyChartConfig[]; onSave: (next: BodyChartConfig[]) => Promise<boolean>; disabled?: boolean; headerAction?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(charts);
  const [selected, setSelected] = useState(charts[0].key);
  const [saving, setSaving] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }), useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const chart = draft.find(c => c.key === selected)!;
  const change = (patch: Partial<BodyChartConfig>) => setDraft(d => d.map(c => c.key === selected ? { ...c, ...patch } : c));
  return <>
    <div className="flex flex-wrap items-center justify-between gap-2 px-1 mt-8">
      <h2 className="font-display font-bold text-lg">Analyse Corporelle</h2>
      <div className="flex flex-wrap gap-2">{headerAction}<Button disabled={disabled} size="sm" onClick={() => { setDraft(charts); setOpen(true); }}><Settings2 size={14} className="mr-1.5" />Personnaliser</Button></div>
    </div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent className="w-[calc(100%_-_2rem)] rounded-2xl max-h-[90dvh] overflow-y-auto p-4">
      <DialogTitle className="pr-8">Graphiques corporels</DialogTitle>
      <DialogDescription>Réordonnez les mesures et choisissez leur affichage. Les réglages restent sur cet appareil.</DialogDescription>
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToParentElement]} onDragEnd={({ active, over }) => {
        if (over && active.id !== over.id) setDraft(d => arrayMove(d, d.findIndex(c => c.key === active.id), d.findIndex(c => c.key === over.id)));
      }}><SortableContext items={draft.map(c => c.key)} strategy={rectSortingStrategy}><div className="flex flex-wrap gap-2">{draft.map(c => <Chip key={c.key} chart={c} edit={() => setSelected(c.key)} />)}</div></SortableContext></DndContext>
      <h3 className="font-semibold">{BODY_METRICS.find(m => m.key === selected)!.title}</h3>
      <div className="flex justify-between items-center gap-3"><label htmlFor="body-visible">Afficher ce graphique</label><Switch id="body-visible" checked={!chart.hidden} onCheckedChange={v => change({ hidden: !v })} /></div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Couleur">{CHART_COLORS.map(c => <button key={c.value} aria-label={c.name} aria-pressed={chart.color === c.value} onClick={() => change({ color: c.value })} style={{ backgroundColor: c.value }} className={`h-11 w-11 rounded-full ${chart.color === c.value ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`} />)}</div>
      <div className="flex gap-2">{(["line", "bar"] as const).map(t => <Button key={t} className="flex-1" variant={chart.chart_type === t ? "default" : "secondary"} aria-pressed={chart.chart_type === t} onClick={() => change({ chart_type: t })}>{t === "line" ? "Courbe" : "Barres"}</Button>)}</div>
      {chart.chart_type === "line" && <div className="flex items-center justify-between"><label htmlFor="body-dots">Afficher les points</label><Switch id="body-dots" checked={chart.show_dots} onCheckedChange={v => change({ show_dots: v })} /></div>}
      <div className="flex items-center justify-between"><label htmlFor="body-target">Afficher la cible</label><Switch id="body-target" checked={chart.show_target} onCheckedChange={v => change({ show_target: v })} /></div>
      <Button variant="ghost" onClick={() => setDraft(defaultBodyCharts())}>Réinitialiser</Button>
      <div className="flex gap-2"><Button className="flex-1" variant="secondary" disabled={saving} onClick={() => setOpen(false)}>Annuler</Button><Button className="flex-1" disabled={saving} onClick={async () => { setSaving(true); try { if (await onSave(draft)) setOpen(false); } finally { setSaving(false); } }}>{saving ? "Enregistrement…" : "Enregistrer"}</Button></div>
    </DialogContent></Dialog>
  </>;
}
