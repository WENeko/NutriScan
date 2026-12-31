import React from "react";
import { computeLiveBudget, formatBudgetMetric, type MacroValues } from "@/utils/live-budget";

interface LiveBudgetBannerProps {
  goals: MacroValues;
  consumed: MacroValues;
  draft: MacroValues;
  hasDraft: boolean;
}

const STATUS_STYLES = {
  ok: "bg-primary/10 border-primary/20 text-primary",
  close: "bg-secondary/20 border-secondary/40 text-secondary-foreground",
  over: "bg-destructive/10 border-destructive/25 text-destructive",
} as const;

const LiveBudgetBanner: React.FC<LiveBudgetBannerProps> = ({ goals, consumed, draft, hasDraft }) => {
  if (goals.calories <= 0) return null;

  const { remaining, status } = computeLiveBudget(goals, consumed, draft, hasDraft);
  const label = hasDraft
    ? status === "over" ? "Surplus après ce repas :" : "Reste après ce repas :"
    : status === "over" ? "Surplus du jour :" : "Budget restant :";

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-xl border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-x-2 gap-y-1 ${STATUS_STYLES[status]}`}
    >
      <span className="font-medium">{label}</span>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums font-semibold">
        <span>{formatBudgetMetric(remaining.calories, " kcal")}</span>
        <span className="opacity-70 font-normal">·</span>
        <span>P: {formatBudgetMetric(remaining.proteins, "g")}</span>
        <span>G: {formatBudgetMetric(remaining.carbs, "g")}</span>
        <span>L: {formatBudgetMetric(remaining.fats, "g")}</span>
      </div>
    </div>
  );
};

export default LiveBudgetBanner;