import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AiSection({ title, children, summary }: { title: string; children: ReactNode; summary?: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <section className="min-w-0 rounded-lg border border-border bg-card">
    <Button variant="ghost" onClick={() => setOpen(v => !v)} aria-expanded={open}
      className="h-auto w-full justify-between gap-2 whitespace-normal p-3 text-left">
      <span className="min-w-0"><span className="block text-sm font-semibold">{title}</span>
        {summary && <span className="block text-xs font-normal text-muted-foreground">{summary}</span>}</span>
      <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
    </Button>
    <div hidden={!open} className="min-w-0 px-3 pb-3">{children}</div>
  </section>;
}