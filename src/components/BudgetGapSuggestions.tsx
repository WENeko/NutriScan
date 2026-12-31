import React, { useEffect, useState } from "react";
import { Sparkles, Plus, Dumbbell } from "lucide-react";
import type { MacroValues } from "@/utils/live-budget";
import { suggestBudgetFillers, type GapSuggestion, type CandidateFood } from "@/utils/gap-suggestions";
import { loadRecentFoodCandidates } from "@/services/gapSuggestionsService";

interface BudgetGapSuggestionsProps {
  remaining: MacroValues;
  userId: string;
  onAddFood: (item: {
    name: string;
    quantity: string;
    calories: number;
    proteins: number;
    carbs: number;
    fats: number;
    protDensity: number;
    carbsDensity: number;
    fatsDensity: number;
  }) => void;
}

export const BudgetGapSuggestions: React.FC<BudgetGapSuggestionsProps> = ({
  remaining,
  userId,
  onAddFood,
}) => {
  const [candidates, setCandidates] = useState<CandidateFood[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setLoading(true);
    loadRecentFoodCandidates(userId).then((list) => {
      if (active) {
        setCandidates(list);
        setLoading(false);
      }
    });
    return () => { active = false; };
  }, [userId]);

  if (loading || candidates.length === 0) return null;

  const suggestions = suggestBudgetFillers(candidates, remaining, 3);
  if (suggestions.length === 0) return null;

  return (
    <div className="rounded-xl border border-primary/20 bg-primary/5 p-2.5 space-y-2 animate-fade-up">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
        <Sparkles className="w-3.5 h-3.5" />
        <span>Suggestions pour boucler la journée</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
        {suggestions.map((s, i) => (
          <button
            key={i}
            type="button"
            onClick={() =>
              onAddFood({
                name: s.food.name,
                quantity: `${s.suggestedGrams}g`,
                calories: s.calories,
                proteins: s.proteins,
                carbs: s.carbs,
                fats: s.fats,
                protDensity: s.food.proteinsPer100g / 100,
                carbsDensity: s.food.carbsPer100g / 100,
                fatsDensity: s.food.fatsPer100g / 100,
              })
            }
            className="flex items-center justify-between gap-2 p-2 rounded-lg bg-card border border-border/60 hover:border-primary/50 text-left transition-all active:scale-[0.98]"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1">
                <span className="text-xs font-medium truncate">{s.food.name}</span>
                {s.matchType === "protein" && (
                  <span title="Riche en protéines">
                    <Dumbbell className="w-3 h-3 text-primary shrink-0" />
                  </span>
                )}
              </div>
              <div className="text-[10px] text-muted-foreground flex gap-1.5 mt-0.5 tabular-nums">
                <span className="font-semibold text-foreground">{s.suggestedGrams}g</span>
                <span>·</span>
                <span>{s.calories} kcal</span>
                <span>·</span>
                <span className="text-primary font-medium">P:{s.proteins}g</span>
              </div>
            </div>
            <div className="w-6 h-6 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Plus className="w-3.5 h-3.5" />
            </div>
          </button>
        ))}
      </div>
    </div>
  );
};
