import React, { useState, useMemo, useEffect, useRef } from "react";
import { format, isToday, isYesterday, isThisWeek, isThisMonth, isThisYear, startOfDay } from "date-fns";
import { fr } from "date-fns/locale";
import { Pill, Utensils, Copy, Trash2, Heart, Pencil, X, Check, Plus, Clock, Camera, ScanBarcode, Loader2, BadgeCheck, Minus, ChevronDown, Search, Sparkles, MoreVertical, Share2, Zap } from "lucide-react";
import { MEAL_ACTIONS, useMealQuickActions } from "@/lib/mealCardActions";
import { matchesSearch } from "@/utils/tolerant-search";

import MealShareModal from "./MealShareModal";
import ReevaluateMealDialog from "./ReevaluateMealDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { getLocalMealPhotoUrls } from "@/services/local-db/local-media";
import { toast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import NumericInput from "./NumericInput";
import NutritionQuality, { QualityBadge } from "./NutritionQuality";
import WorkoutContextPicker, { WORKOUT_LABELS } from "./WorkoutContextPicker";
import DistanceBadge from "./DistanceBadge";
import { FoodToleranceBadge, MealFeedbackPill } from "./MealFeedbackSheet";
import { useBiofeedbackAnalysis, useMealFeedback } from "@/hooks/useBiofeedback";
import { parseLocalTextMeal } from "@/utils/localTextMealParser";
import { deleteMealFeedback, FEEDBACK_CHANGED } from "@/services/mealFeedback";
import { toleranceOf } from "@/utils/biofeedback";
import { scaleForDistance } from "@/services/portionScaling";
import MealMicros from "./MealMicros";
import { type MicroGoals } from "@/lib/micro-goals";
import BarcodeScanner from "./BarcodeScanner";
import { getLocalDateTimeString, localDateTimeToISO } from "@/lib/numeric-input";
import { buildStdNutrients, hydrateMealItem } from "@/utils/nutrients-helpers";
import { MACRO_COLORS } from "@/lib/macro-colors";
import { analyzeMeal } from "@/services/mealAnalysisService";
import { resyncMealToHealthConnect, deleteMealFromHealthConnect, writeMealToHealthConnect } from "@/services/nutritionWriter";
import { resolveMealQuality } from "@/utils/iqm-snapshot";
import { buildMealTargets, currentSlotId, type MealTargetSettings, type MealTargetTotals } from "@/utils/meal-targets";
import {
  normalizeWorkoutContext,
  qualityInputFromMeal,
  calculateMealQuality,
  detectWorkoutContext,
  normalizeSportPreset,
  normalizeWorkoutWindows,
  type WorkoutContext,
  type UserPreset,
} from "@/utils/metabolic-quality";

//import de lecture des séances :
import { readSessionsInRange } from "@/services/training-days";



interface MealItem {
  id: string;
  name: string;
  quantity: string | null;
  calories: number | null;
  proteins: number | null;
  carbs: number | null;
  fats: number | null;
  isCustom?: boolean;
  fiber?: number | null;
  sugar?: number | null;
  saturated_fat?: number | null;
  omega3_mg?: number | null;
  sodium_mg?: number | null;
  potassium_mg?: number | null;
  magnesium_mg?: number | null;
  calcium_mg?: number | null;
  vitamin_b_mg?: number | null;
  vitamin_c_mg?: number | null;
  vitamin_d_mcg?: number | null;
  vitamin_e_mg?: number | null;
  unitCount?: number | null;
  unitWeightG?: number | null;
  unitLabel?: string | null;
}

interface Meal {
  id: string;
  timestamp: string;
  image_url: string | null;
  total_calories: number;
  total_proteins: number;
  total_carbs: number;
  total_fats: number;
  meal_name?: string | null;
  is_favorite?: boolean;
  model_used?: string | null;
  confidence_score?: number | null;
  capture_distance_m?: number | null;
  peri_workout?: string;
}

/** Couleur de la pastille de confiance selon le score (0-100). */
function confidenceColor(score: number): string {
  if (score >= 90) return "#10b981"; // vert émeraude — confiance élevée
  if (score >= 70) return "#f59e0b"; // orange — confiance moyenne
  return "#ef4444"; // rouge — approximatif
}

/** Nettoie le libellé du modèle (retire le préfixe fournisseur si présent). */
function modelShortLabel(raw: string): string {
  const parts = raw.split("·").map((s) => s.trim());
  return parts[parts.length - 1] || raw;
}

const AiBadges: React.FC<{ model?: string | null; confidence?: number | null }> = ({ model, confidence }) => {
  if (model == null && confidence == null) return null;
  return (
    <div className="flex items-center gap-1.5 mt-1">
      {confidence != null && (
        <span
          className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold"
          title={`Confiance : ${Math.round(confidence)}%`}
        >
          <span
            className="inline-block w-2 h-2 rounded-full"
            style={{ backgroundColor: confidenceColor(Math.round(confidence)) }}
          />
          {Math.round(confidence)}%
        </span>
      )}
      {model && (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          🤖 {modelShortLabel(model)}
        </span>
      )}
    </div>
  );
};

interface MealHistoryProps {
  meals: Meal[];
  userId: string;
  onSelect: (id: string) => void;
  onRefresh: () => void;
  microGoals?: MicroGoals;
  customDefs?: import("@/utils/nutrients-helpers").CustomNutrientDef[];
  groupByPeriod?: boolean;
  searchable?: boolean;
  sportPreset?: UserPreset;
  mealTargets?: { settings: MealTargetSettings; goals: MealTargetTotals; now: Date };
  onDeleteMeal?: (mealId: string) => void;
  /** Today's doses live in the pillbox card; their nutrition still counts in the targets. */
  hideIntakes?: boolean;
}


type AddMode = "text" | "barcode";

const MealHistory: React.FC<MealHistoryProps> = ({ meals, userId, onSelect, onRefresh, onDeleteMeal, microGoals, customDefs, groupByPeriod = false, searchable = false, sportPreset = "hypertrophy", mealTargets, hideIntakes = false }) => {
  const [quickActions] = useMealQuickActions();
  const menuActions = MEAL_ACTIONS.map((a) => a.value).filter((a) => !quickActions.includes(a));
  const [editingMealId, setEditingMealId] = useState<string | null>(null);

  const [editItems, setEditItems] = useState<MealItem[]>([]);
  const [editDensities, setEditDensities] = useState<{ protD: number; carbsD: number; fatsD: number; fiberD: number; sugarD: number; satFatD: number; omega3D: number; sodiumD: number; potassiumD: number; magnesiumD: number; calciumD: number; vitBD: number; vitCD: number; vitDD: number; vitED: number }[]>([]);
  const [editCustomPerGram, setEditCustomPerGram] = useState<Record<string, number>[]>([]);
  const [editWeightInputs, setEditWeightInputs] = useState<string[]>([]);
  const [editMealName, setEditMealName] = useState("");
  const [editTimestamp, setEditTimestamp] = useState("");
  const [editContext, setEditContext] = useState<WorkoutContext>("none");
  const [editContextChosen, setEditContextChosen] = useState(false);
  const [qualityRows, setQualityRows] = useState<Record<string, unknown>[]>([]);
  const [qualityReady, setQualityReady] = useState(false);
  useEffect(() => {
    let active = true;
    setQualityReady(false);
    if (!meals.length) { setQualityRows([]); return; }

    const ids = meals.map((meal) => meal.id);
    const CHUNK_SIZE = 50;
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += CHUNK_SIZE) {
      chunks.push(ids.slice(i, i + CHUNK_SIZE));
    }

    Promise.all(
      chunks.map((chunk) =>
        supabase
          .from("meal_items")
          .select("meal_id,nutrients_std")
          .in("meal_id", chunk)
      )
    ).then((results) => {
      if (!active) return;
      const allRows = results.flatMap((res) => res.data ?? []);
      setQualityRows(allRows);
      setQualityReady(!results.some((res) => res.error));
    });

    return () => {
      active = false;
    };
  }, [meals]);
  const mealQualities = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveMealQuality>>();
    for (const meal of meals) map.set(meal.id, resolveMealQuality(meal as any, qualityRows.filter((i) => i.meal_id === meal.id), sportPreset, qualityReady));
    return map;
  }, [meals, qualityRows, sportPreset, qualityReady]);
  const savedSnapshots = useRef(new Set<string>());
  useEffect(() => {
    for (const [id, q] of mealQualities) {
      if (!q.persist || savedSnapshots.current.has(q.persist.fp + id)) continue;
      savedSnapshots.current.add(q.persist.fp + id);
      void Promise.resolve(supabase.from("meals").update({ iqm_snapshot: q.persist } as any).eq("id", id)).catch(() => undefined);
    }
  }, [mealQualities]);
  const [editDistance, setEditDistance] = useState<number | null>(null);
  const [loadingEdit, setLoadingEdit] = useState(false);
  // Expand (read-only) ingredient list state
  const [expandedMealId, setExpandedMealId] = useState<string | null>(null);
  const [expandedItems, setExpandedItems] = useState<Record<string, MealItem[]>>({});
  const { data: mealFeedback } = useMealFeedback(userId);
  const feedbackByMeal = useMemo(() => new Map((mealFeedback ?? []).map((f) => [f.meal_id, f])), [mealFeedback]);
  const { data: biofeedback } = useBiofeedbackAnalysis(userId, expandedMealId !== null);
  // Add ingredient state
  const [addMode, setAddMode] = useState<AddMode | null>(null);
  const [addTextInput, setAddTextInput] = useState("");
  const [addAnalyzing, setAddAnalyzing] = useState(false);
  // Search + collapsed groups
const [searchQuery, setSearchQuery] = useState("");
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  // Map mealId -> concatenated lowercase ingredient names (for search)
  const [itemNamesByMeal, setItemNamesByMeal] = useState<Record<string, string>>({});
  // Full-screen image viewer
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [localPhotos, setLocalPhotos] = useState<Record<string, string>>({});
  useEffect(() => {
    let active = true;
    const ids = meals.filter((meal) => meal.image_url).map((meal) => meal.id);
    if (!ids.length) { setLocalPhotos({}); return; }
    void getLocalMealPhotoUrls(ids).then((photos) => { if (active) setLocalPhotos(photos); });
    return () => { active = false; };
  }, [meals]);
  const [sharingMeal, setSharingMeal] = useState<Meal | null>(null);
  const closeShare = React.useCallback(() => setSharingMeal(null), []);
  const [reevaluatingMeal, setReevaluatingMeal] = useState<Meal | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deletedMealIds, setDeletedMealIds] = useState<Set<string>>(new Set());
  const [editedMeals, setEditedMeals] = useState<Map<string, Partial<Meal>>>(new Map());
  
    // Prefetch ingredient names for all visible meals (search source)
  useEffect(() => {
    if (!searchable || meals.length === 0) return;
    const missing = meals.map((m) => m.id).filter((id) => !(id in itemNamesByMeal));
    if (missing.length === 0) return;
    (async () => {
      const CHUNK_SIZE = 50;
      const chunks: string[][] = [];
      for (let i = 0; i < missing.length; i += CHUNK_SIZE) {
        chunks.push(missing.slice(i, i + CHUNK_SIZE));
      }

      const results = await Promise.all(
        chunks.map((chunk) =>
          supabase.from("meal_items").select("meal_id, name").in("meal_id", chunk)
        )
      );

      const map: Record<string, string> = {};
      results
        .flatMap((r) => r.data ?? [])
        .forEach((row: any) => {
          const k = row.meal_id;
          map[k] = (map[k] ? map[k] + " " : "") + (row.name || "").toLowerCase();
        });

      missing.forEach((id) => { if (!(id in map)) map[id] = ""; });
      setItemNamesByMeal((prev) => ({ ...prev, ...map }));
    })();
  }, [meals, searchable]); // eslint-disable-line react-hooks/exhaustive-deps

  // Filtered meals (by search) + grouping by temporal period
  const filteredMeals = useMemo(() => {
    const list = (deletedMealIds.size ? meals.filter((m) => !deletedMealIds.has(m.id)) : meals)
      .map((m) => (editedMeals.has(m.id) ? { ...m, ...editedMeals.get(m.id)! } : m));
    if (!searchQuery.trim()) return list;
    return list.filter((m) => {
      const name = m.meal_name || "";
      const date = format(new Date(m.timestamp), "EEEE d MMMM yyyy", { locale: fr });
      const items = itemNamesByMeal[m.id] || "";
      return matchesSearch(`${name} ${date} ${items}`, searchQuery);
    });
  }, [meals, searchQuery, itemNamesByMeal, deletedMealIds, editedMeals]);


  const groups = useMemo(() => {
    if (!groupByPeriod) return null;
    const buckets = new Map<string, { label: string; order: number; meals: Meal[] }>();
    const ensure = (key: string, label: string, order: number) => {
      if (!buckets.has(key)) buckets.set(key, { label, order, meals: [] });
      return buckets.get(key)!;
    };
    filteredMeals.forEach((m) => {
      const d = new Date(m.timestamp);
      let key: string, label: string, order: number;
      if (isToday(d)) { key = "today"; label = "Aujourd'hui"; order = 0; }
      else if (isYesterday(d)) { key = "yesterday"; label = "Hier"; order = 1; }
      else if (isThisWeek(d, { weekStartsOn: 1 })) { key = "week"; label = "Cette semaine"; order = 2; }
      else if (isThisMonth(d)) { key = "month"; label = "Ce mois-ci"; order = 3; }
      else if (isThisYear(d)) {
        key = `m-${d.getFullYear()}-${d.getMonth()}`;
        label = format(d, "MMMM yyyy", { locale: fr });
        order = 100 + (12 - d.getMonth());
      } else {
        key = `y-${d.getFullYear()}`;
        label = String(d.getFullYear());
        order = 1000 + (3000 - d.getFullYear());
      }
      ensure(key, label, order).meals.push(m);
    });
    return Array.from(buckets.entries())
      .sort((a, b) => a[1].order - b[1].order)
      .map(([key, val]) => ({ key, ...val }));
  }, [filteredMeals, groupByPeriod]);


  const toggleExpand = async (mealId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (expandedMealId === mealId) {
      setExpandedMealId(null);
      return;
    }
    setExpandedMealId(mealId);
    if (!expandedItems[mealId]) {
      const { data } = await supabase
        .from("meal_items")
        .select("id, name, quantity, calories, proteins, carbs, fats")
        .eq("meal_id", mealId);
      setExpandedItems((prev) => ({ ...prev, [mealId]: (data as any[]) || [] }));
    }
  };

  const deleteMeal = async (mealId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setDeletedMealIds((prev) => new Set(prev).add(mealId));
    onDeleteMeal?.(mealId);
    try {
      const ts = meals.find((m) => m.id === mealId)?.timestamp;
      const { error } = await supabase.from("meals").delete().eq("id", mealId);
      if (error) throw error;
      void deleteMealFromHealthConnect(mealId, ts).catch(() => {});
      void deleteMealFeedback(userId, mealId).catch(() => console.warn("Ressenti du repas supprimé non effacé."));
      toast({ title: "Repas supprimé" });
      onRefresh();
    } catch (error: any) {
      setDeletedMealIds((prev) => {
        const next = new Set(prev);
        next.delete(mealId);
        return next;
      });
      toast({ title: "Erreur", description: error.message, variant: "destructive" });
    }
  };

  const toggleFavorite = async (mealId: string, current: boolean, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const { error } = await supabase.from("meals").update({ is_favorite: !current }).eq("id", mealId);
      if (error) throw error;
      onRefresh();
    } catch (error: any) {
      toast({ title: "Erreur", description: error.message, variant: "destructive" });
    }
  };

  const duplicateMeal = async (mealId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      const { data: items, error: itemsErr } = await supabase.from("meal_items").select("*").eq("meal_id", mealId);
      if (itemsErr) throw itemsErr;
      const originalMeal = meals.find((m) => m.id === mealId);
      if (!originalMeal) return;
      const duplicatedAt = new Date().toISOString();

      // 1. Détection automatique de la fenêtre d'entraînement (anabolique)
      let detectedContext: WorkoutContext = "none";
      try {
        const { data: profile } = await supabase
          .from("profiles")
          .select("sport_preset,workout_windows,sport_allowed_sources")
          .eq("user_id", userId)
          .single();

        if (profile?.sport_allowed_sources?.length) {
          const windows = normalizeWorkoutWindows(
            profile.workout_windows,
            normalizeSportPreset(profile.sport_preset)
          );
          const time = new Date(duplicatedAt).getTime();
          const sessions = await readSessionsInRange(
            new Date(time - (24 * 60 + windows.postMin) * 60_000),
            new Date(time + windows.preMin * 60_000)
          );
          const allowedSessions = sessions.filter((s) =>
            profile.sport_allowed_sources?.includes(s.source_package)
          );
          detectedContext = detectWorkoutContext(duplicatedAt, allowedSessions, windows);
        }
      } catch {
        detectedContext = "none";
      }

      // 2. Insertion du repas avec le contexte détecté
      const { data: newMeal, error: mealErr } = await supabase
        .from("meals")
        .insert({
          user_id: userId,
          image_url: originalMeal.image_url,
          meal_name: originalMeal.meal_name,
          total_calories: originalMeal.total_calories,
          total_proteins: originalMeal.total_proteins,
          total_carbs: originalMeal.total_carbs,
          total_fats: originalMeal.total_fats,
          timestamp: duplicatedAt,
          peri_workout: detectedContext,
          workout_context_locked: false,
          is_confirmed: true,
          is_favorite: originalMeal.is_favorite || false,
          parent_meal_id: (originalMeal as any).parent_meal_id ?? mealId,
          source: "ai",
          model_used: originalMeal.model_used,
          confidence_score: originalMeal.confidence_score,
        })
        .select().single();
      if (mealErr) throw mealErr;

      if (items && items.length > 0) {
        const { error: duplicatedItemsError } = await supabase.from("meal_items").insert(
          items.map((item: any) => ({
            meal_id: newMeal.id,
            name: item.name,
            quantity: item.quantity,
            calories: item.calories,
            proteins: item.proteins,
            carbs: item.carbs,
            fats: item.fats,
            unit_count: item.unit_count,
            unit_weight_g: item.unit_weight_g,
            unit_label: item.unit_label,
            nutrients_std: item.nutrients_std ?? {},
            nutrients_custom: item.nutrients_custom ?? {},
          } as any))
        );
        if (duplicatedItemsError) throw duplicatedItemsError;
      }

      const healthConnectWritten = await writeMealToHealthConnect(
        newMeal.id,
        {
          meal_name: newMeal.meal_name,
          total_calories: newMeal.total_calories,
          total_proteins: newMeal.total_proteins,
          total_carbs: newMeal.total_carbs,
          total_fats: newMeal.total_fats,
          timestamp: duplicatedAt,
        },
        (items || []).map((item: any) => hydrateMealItem(item)) as any,
        "duplicate",
      );

      // Notification visuelle incluant le créneau détecté
      const contextSuffix = detectedContext !== "none" ? ` · ${WORKOUT_LABELS[detectedContext]}` : "";
      toast({
        title: healthConnectWritten
          ? `Repas dupliqué et synchronisé${contextSuffix}`
          : `Repas dupliqué${contextSuffix}`,
        description: healthConnectWritten
          ? undefined
          : "La synchronisation avec Santé Connect n’a pas abouti. Consultez les autorisations de l’application.",
        variant: healthConnectWritten ? "default" : "destructive",
      });

      if (detectedContext !== "none") {
        window.dispatchEvent(new Event("nutriscan:quality-profile"));
      }

      onRefresh();
    } catch (error: any) {
      toast({ title: "Erreur", description: error.message, variant: "destructive" });
    }
  };


  const startEdit = async (mealId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setLoadingEdit(true);
    setAddMode(null);
    try {
      const { data, error } = await supabase.from("meal_items").select("*").eq("meal_id", mealId);
      if (error) throw error;
      const meal = meals.find((m) => m.id === mealId);
      setEditMealName(meal?.meal_name || "");
      setEditContext(normalizeWorkoutContext(meal?.peri_workout));
      setEditContextChosen(false);
      setEditTimestamp(meal ? getLocalDateTimeString(new Date(meal.timestamp)) : getLocalDateTimeString());
      setEditDistance((meal as any)?.capture_distance_m ?? null);

      // Check which items are from custom foods library
      const { data: customFoods } = await supabase
        .from("custom_foods")
        .select("name")
        .eq("user_id", userId);
      const customNames = new Set((customFoods || []).map((f: any) => f.name.toLowerCase()));

      const items = (data || []).map((raw: any) => {
        // Source unique de vérité : on hydrate les champs micros depuis nutrients_std
        const item = hydrateMealItem(raw);
        // Use saved unit data from DB (set by AI at creation time)
        const unitCount = item.unit_count || null;
        const unitWeightG = item.unit_weight_g || null;
        const unitLabel = item.unit_label || null;
        return {
          id: item.id,
          name: item.name,
          quantity: item.quantity,
          calories: item.calories,
          proteins: item.proteins,
          carbs: item.carbs,
          fats: item.fats,
          fiber: item.fiber,
          sugar: item.sugar,
          saturated_fat: item.saturated_fat,
          omega3_mg: item.omega3_mg,
          sodium_mg: item.sodium_mg,
          potassium_mg: item.potassium_mg,
          magnesium_mg: item.magnesium_mg,
          calcium_mg: item.calcium_mg,
          vitamin_b_mg: item.vitamin_b_mg,
          vitamin_c_mg: item.vitamin_c_mg,
          vitamin_d_mcg: item.vitamin_d_mcg,
          vitamin_e_mg: item.vitamin_e_mg,
          vitamin_b9_mcg: item.vitamin_b9_mcg,
          vitamin_b12_mcg: item.vitamin_b12_mcg,
          iron_mg: item.iron_mg,
          zinc_mg: item.zinc_mg,
          nutrients_std: item.nutrients_std ?? {},
          nutrients_custom: item.nutrients_custom ?? {},
          isCustom: customNames.has(item.name?.toLowerCase()),
          unitCount,
          unitWeightG,
          unitLabel,
        };
      });
      setEditItems(items);
      const densities = items.map((item: MealItem) => {
        const w = parseFloat(item.quantity || "100") || 100;
        return {
          protD: (item.proteins || 0) / w,
          carbsD: (item.carbs || 0) / w,
          fatsD: (item.fats || 0) / w,
          fiberD: (item.fiber || 0) / w,
          sugarD: (item.sugar || 0) / w,
          satFatD: (item.saturated_fat || 0) / w,
          omega3D: (item.omega3_mg || 0) / w,
          sodiumD: (item.sodium_mg || 0) / w,
          potassiumD: (item.potassium_mg || 0) / w,
          magnesiumD: (item.magnesium_mg || 0) / w,
          calciumD: (item.calcium_mg || 0) / w,
          vitBD: (item.vitamin_b_mg || 0) / w,
          vitCD: (item.vitamin_c_mg || 0) / w,
          vitDD: (item.vitamin_d_mcg || 0) / w,
          vitED: (item.vitamin_e_mg || 0) / w,
        };
      });
      setEditDensities(densities);
      const customPerGram = items.map((item: MealItem) => {
        const w = parseFloat(item.quantity || "100") || 100;
        const custom = (item as any).nutrients_custom || {};
        const out: Record<string, number> = {};
        Object.entries(custom).forEach(([k, v]) => { out[k] = (Number(v) || 0) / w; });
        return out;
      });
      setEditCustomPerGram(customPerGram);
      setEditWeightInputs(items.map((item: MealItem) => String(parseFloat(item.quantity || "0") || 0)));
      setEditingMealId(mealId);
    } catch (error: any) {
      toast({ title: "Erreur", description: error.message, variant: "destructive" });
    } finally {
      setLoadingEdit(false);
    }
  };

  const updateEditItemWeight = (idx: number, rawValue: string) => {
    setEditWeightInputs((prev) => prev.map((v, i) => (i === idx ? rawValue : v)));
    const newWeight = parseFloat(rawValue);
    if (isNaN(newWeight) || newWeight <= 0) return;
    const density = editDensities[idx];
    if (!density) return;
    setEditItems((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const proteins = Math.round(density.protD * newWeight * 10) / 10;
        const carbs = Math.round(density.carbsD * newWeight * 10) / 10;
        const fats = Math.round(density.fatsD * newWeight * 10) / 10;
        return {
          ...item,
          quantity: `${newWeight}g`, proteins, carbs, fats,
          calories: Math.round(proteins * 4 + carbs * 4 + fats * 9),
          fiber: item.fiber == null ? undefined : Math.round(density.fiberD * newWeight * 10) / 10,
          sugar: item.sugar == null ? undefined : Math.round(density.sugarD * newWeight * 10) / 10,
          saturated_fat: item.saturated_fat == null ? undefined : Math.round(density.satFatD * newWeight * 10) / 10,
          omega3_mg: item.omega3_mg == null ? undefined : Math.round(density.omega3D * newWeight * 10) / 10,
          sodium_mg: Math.round(density.sodiumD * newWeight * 10) / 10,
          potassium_mg: Math.round(density.potassiumD * newWeight * 10) / 10,
          magnesium_mg: Math.round(density.magnesiumD * newWeight * 10) / 10,
          calcium_mg: Math.round(density.calciumD * newWeight * 10) / 10,
          vitamin_b_mg: Math.round(density.vitBD * newWeight * 10) / 10,
          vitamin_c_mg: Math.round(density.vitCD * newWeight * 10) / 10,
          vitamin_d_mcg: Math.round(density.vitDD * newWeight * 10) / 10,
          vitamin_e_mg: Math.round(density.vitED * newWeight * 10) / 10,
          nutrients_custom: Object.fromEntries(
            Object.entries(editCustomPerGram[idx] || {}).map(([k, perG]) => [k, Math.round(perG * newWeight * 1000) / 1000])
          ),
        } as any;
      })
    );
  };

  const updateEditItemName = (idx: number, name: string) => {
    setEditItems((prev) => prev.map((item, i) => i === idx ? { ...item, name } : item));
  };

  const removeEditItem = (idx: number) => {
    setEditItems((prev) => prev.filter((_, i) => i !== idx));
    setEditDensities((prev) => prev.filter((_, i) => i !== idx));
    setEditCustomPerGram((prev) => prev.filter((_, i) => i !== idx));
    setEditWeightInputs((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateEditItemUnits = (idx: number, delta: number) => {
    const item = editItems[idx];
    const density = editDensities[idx];
    if (!item?.unitCount || !item?.unitWeightG || !density) return;
    const newCount = Math.max(1, item.unitCount + delta);
    const newWeight = newCount * item.unitWeightG;
    setEditWeightInputs((prev) => prev.map((v, i) => i === idx ? String(newWeight) : v));
    setEditItems((prev) =>
      prev.map((it, i) => {
        if (i !== idx) return it;
        return {
          ...it,
          unitCount: newCount,
          quantity: `${newWeight}g`,
          proteins: Math.round(density.protD * newWeight * 10) / 10,
          carbs: Math.round(density.carbsD * newWeight * 10) / 10,
          fats: Math.round(density.fatsD * newWeight * 10) / 10,
          calories: Math.round(density.protD * newWeight * 4 + density.carbsD * newWeight * 4 + density.fatsD * newWeight * 9),
          fiber: item.fiber == null ? undefined : Math.round(density.fiberD * newWeight * 10) / 10,
          sugar: item.sugar == null ? undefined : Math.round(density.sugarD * newWeight * 10) / 10,
          saturated_fat: item.saturated_fat == null ? undefined : Math.round(density.satFatD * newWeight * 10) / 10,
          omega3_mg: item.omega3_mg == null ? undefined : Math.round(density.omega3D * newWeight * 10) / 10,
          sodium_mg: Math.round(density.sodiumD * newWeight * 10) / 10,
          potassium_mg: Math.round(density.potassiumD * newWeight * 10) / 10,
          magnesium_mg: Math.round(density.magnesiumD * newWeight * 10) / 10,
          calcium_mg: Math.round(density.calciumD * newWeight * 10) / 10,
          vitamin_b_mg: Math.round(density.vitBD * newWeight * 10) / 10,
          vitamin_c_mg: Math.round(density.vitCD * newWeight * 10) / 10,
          vitamin_d_mcg: Math.round(density.vitDD * newWeight * 10) / 10,
          vitamin_e_mg: Math.round(density.vitED * newWeight * 10) / 10,
          nutrients_custom: Object.fromEntries(
            Object.entries(editCustomPerGram[idx] || {}).map(([k, perG]) => [k, Math.round(perG * newWeight * 1000) / 1000])
          ),
        } as any;
      })
    );
  };

  // Correction de la distance de prise de vue sur un repas enregistré :
  // met à l'échelle les quantités existantes (surface apparente ∝ distance²)
  // via la source unique de vérité portionScaling, sans relancer d'analyse.
  const handleEditDistanceChange = (distanceM: number | null) => {
    const oldD = editDistance;
    setEditDistance(distanceM);
    if (!oldD || !distanceM || oldD === distanceM) return;
    const factor = (distanceM / oldD) ** 2;
    const newWeights: string[] = [];
    setEditItems((prev) =>
      prev.map((item, i) => {
        const r = scaleForDistance(
          {
            name: item.name,
            quantity: item.quantity || "100",
            unitCount: item.unitCount ?? undefined,
            unitWeightG: item.unitWeightG ?? undefined,
            isCustom: item.isCustom,
          },
          factor,
        );
        if (!r) { newWeights[i] = editWeightInputs[i]; return item; }
        const density = editDensities[i];
        const w = r.newWeight;
        newWeights[i] = String(w);
        if (!density) return { ...item, quantity: `${w}g` };
        return {
          ...item,
          quantity: `${w}g`,
          unitCount: r.unitCount ?? item.unitCount,
          unitWeightG: r.unitWeightG ?? item.unitWeightG,
          proteins: Math.round(density.protD * w * 10) / 10,
          carbs: Math.round(density.carbsD * w * 10) / 10,
          fats: Math.round(density.fatsD * w * 10) / 10,
          calories: Math.round(density.protD * w * 4 + density.carbsD * w * 4 + density.fatsD * w * 9),
          fiber: item.fiber == null ? undefined : Math.round(density.fiberD * w * 10) / 10,
          sugar: item.sugar == null ? undefined : Math.round(density.sugarD * w * 10) / 10,
          saturated_fat: item.saturated_fat == null ? undefined : Math.round(density.satFatD * w * 10) / 10,
          omega3_mg: item.omega3_mg == null ? undefined : Math.round(density.omega3D * w * 10) / 10,
          sodium_mg: Math.round(density.sodiumD * w * 10) / 10,
          potassium_mg: Math.round(density.potassiumD * w * 10) / 10,
          magnesium_mg: Math.round(density.magnesiumD * w * 10) / 10,
          calcium_mg: Math.round(density.calciumD * w * 10) / 10,
          vitamin_b_mg: Math.round(density.vitBD * w * 10) / 10,
          vitamin_c_mg: Math.round(density.vitCD * w * 10) / 10,
          vitamin_d_mcg: Math.round(density.vitDD * w * 10) / 10,
          vitamin_e_mg: Math.round(density.vitED * w * 10) / 10,
          nutrients_custom: Object.fromEntries(
            Object.entries(editCustomPerGram[i] || {}).map(([k, perG]) => [k, Math.round(perG * w * 1000) / 1000])
          ),
        } as any;
      })
    );
    setEditWeightInputs((prev) => prev.map((v, i) => newWeights[i] ?? v));
    toast({ title: "Quantités ajustées", description: `Distance ${Math.round(distanceM * 100)} cm (×${factor.toFixed(2)})` });
  };

  // Add ingredient via AI text (uses the cascading AI routing engine, same as MealInput)
  const addIngredientText = async (forceAI = false) => {
    if (!addTextInput.trim()) return;
    setAddAnalyzing(true);
    try {
      const { data: customFoods } = await supabase
        .from("custom_foods")
        .select("*")
        .eq("user_id", userId);

      const customList = (customDefs || []).map((d) => ({ key: d.key, label: d.label, unit: d.unit }));

      // 1. Résolution locale instantanée (0 crédit) si non forcé en IA
      if (!forceAI) {
        const localResult = await parseLocalTextMeal(addTextInput, {
          customFoods: customFoods || [],
          customNutrients: customList,
        });

        if (localResult.items.length > 0) {
          for (const item of localResult.items) {
            const weight = parseFloat(item.quantity) || 100;
            const p = item.proteins || 0;
            const c = item.carbs || 0;
            const f = item.fats || 0;

            const nutrientsCustom: Record<string, number> = {};
            const customPerGram: Record<string, number> = {};
            for (const d of customDefs || []) {
              const v = Number(item.nutrients_custom?.[d.key]) || 0;
              if (v !== 0) {
                nutrientsCustom[d.key] = v;
                customPerGram[d.key] = v / weight;
              }
            }

            const newItem: MealItem = {
              id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              name: item.name || "Aliment",
              quantity: `${weight}g`,
              proteins: p, carbs: c, fats: f,
              calories: item.calories || Math.round(p * 4 + c * 4 + f * 9),
              fiber: item.fiber, sugar: item.sugar, saturated_fat: item.saturated_fat,
              omega3_mg: item.omega3_mg, sodium_mg: item.sodium_mg, potassium_mg: item.potassium_mg,
              magnesium_mg: item.magnesium_mg, calcium_mg: item.calcium_mg,
              vitamin_b_mg: item.vitamin_b_mg, vitamin_c_mg: item.vitamin_c_mg,
              vitamin_d_mcg: item.vitamin_d_mcg, vitamin_e_mg: item.vitamin_e_mg,
              ...( { vitamin_b9_mcg: item.vitamin_b9_mcg, vitamin_b12_mcg: item.vitamin_b12_mcg,
                     iron_mg: item.iron_mg, zinc_mg: item.zinc_mg,
                     nutrients_custom: nutrientsCustom } as any ),
            };

            setEditItems((prev) => [...prev, newItem]);
            setEditDensities((prev) => [...prev, {
              protD: p / weight, carbsD: c / weight, fatsD: f / weight,
              fiberD: (item.fiber || 0) / weight, sugarD: (item.sugar || 0) / weight,
              satFatD: (item.saturated_fat || 0) / weight, omega3D: (item.omega3_mg || 0) / weight,
              sodiumD: (item.sodium_mg || 0) / weight, potassiumD: (item.potassium_mg || 0) / weight,
              magnesiumD: (item.magnesium_mg || 0) / weight, calciumD: (item.calcium_mg || 0) / weight,
              vitBD: (item.vitamin_b_mg || 0) / weight, vitCD: (item.vitamin_c_mg || 0) / weight,
              vitDD: (item.vitamin_d_mcg || 0) / weight, vitED: (item.vitamin_e_mg || 0) / weight,
            }]);
            setEditCustomPerGram((prev) => [...prev, customPerGram]);
            setEditWeightInputs((prev) => [...prev, String(weight)]);
          }

          toast({
            title: localResult.items.length > 1 ? "Ingrédients ajoutés en local !" : "Ingrédient ajouté en local !",
            description: "Résolu instantanément (0 crédit)",
          });

          setAddTextInput("");
          setAddMode(null);
          return;
        }

        // Si aucun ingrédient n'est résolu localement, avertir et basculer sur l'IA
        toast({
          title: "Non trouvé en local",
          description: "Analyse via l'IA en cours...",
        });
      }

      // 2. Repli IA (Cloud)
      const data = await analyzeMeal({
        text: addTextInput,
        custom_foods: customFoods || [],
        custom_nutrients: customList,
        local_time: new Date().toLocaleString("fr-FR"),
      });

      const items = data?.items || [];
      if (!items.length) {
        toast({ title: "Aucun ingrédient détecté", variant: "destructive" });
        return;
      }

      for (const item of items) {
        const weight = parseFloat(item.quantity || item.estimated_weight_g || item.weight_g || "100") || 100;
        const num = (v: any) => Number(v) || 0;
        const p = num(item.proteins);
        const c = num(item.carbs);
        const f = num(item.fats);

        const nutrientsCustom: Record<string, number> = {};
        const customPerGram: Record<string, number> = {};
        for (const d of customDefs || []) {
          const v = num(item[d.key]);
          if (v !== 0) {
            nutrientsCustom[d.key] = v;
            customPerGram[d.key] = v / weight;
          }
        }

        const newItem: MealItem = {
          id: `new-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: item.food_name || item.name || "Aliment",
          quantity: `${weight}g`,
          proteins: p, carbs: c, fats: f,
          calories: Math.round(p * 4 + c * 4 + f * 9),
          fiber: num(item.fiber), sugar: num(item.sugar), saturated_fat: num(item.saturated_fat),
          omega3_mg: num(item.omega3_mg), sodium_mg: num(item.sodium_mg), potassium_mg: num(item.potassium_mg),
          magnesium_mg: num(item.magnesium_mg), calcium_mg: num(item.calcium_mg),
          vitamin_b_mg: num(item.vitamin_b_mg), vitamin_c_mg: num(item.vitamin_c_mg),
          vitamin_d_mcg: num(item.vitamin_d_mcg), vitamin_e_mg: num(item.vitamin_e_mg),
          ...( { vitamin_b9_mcg: num(item.vitamin_b9_mcg), vitamin_b12_mcg: num(item.vitamin_b12_mcg),
                 iron_mg: num(item.iron_mg), zinc_mg: num(item.zinc_mg),
                 nutrients_custom: nutrientsCustom } as any ),
        };
        setEditItems((prev) => [...prev, newItem]);
        setEditDensities((prev) => [...prev, {
          protD: p / weight, carbsD: c / weight, fatsD: f / weight,
          fiberD: num(item.fiber) / weight, sugarD: num(item.sugar) / weight,
          satFatD: num(item.saturated_fat) / weight, omega3D: num(item.omega3_mg) / weight,
          sodiumD: num(item.sodium_mg) / weight, potassiumD: num(item.potassium_mg) / weight,
          magnesiumD: num(item.magnesium_mg) / weight, calciumD: num(item.calcium_mg) / weight,
          vitBD: num(item.vitamin_b_mg) / weight, vitCD: num(item.vitamin_c_mg) / weight,
          vitDD: num(item.vitamin_d_mcg) / weight, vitED: num(item.vitamin_e_mg) / weight,
        }]);
        setEditCustomPerGram((prev) => [...prev, customPerGram]);
        setEditWeightInputs((prev) => [...prev, String(weight)]);
      }

      toast({ title: items.length > 1 ? "Ingrédients ajoutés via l'IA !" : "Ingrédient ajouté via l'IA !" });
      setAddTextInput("");
      setAddMode(null);
    } catch (e: any) {
      toast({ title: "Erreur", description: e.message, variant: "destructive" });
    } finally {
      setAddAnalyzing(false);
    }
  };




  const handleBarcodeProduct = (product: any) => {
    const weight = product.weight_g || 100;
    const p = product.proteins || 0;
    const c = product.carbs || 0;
    const f = product.fats || 0;
    const fiber = product.fiber || 0;
    const sugar = product.sugar || 0;
    const sodium = product.sodium_mg || 0;
    setEditItems((prev) => [...prev, {
      id: `new-${Date.now()}`, name: product.name, quantity: `${weight}g`,
      proteins: p, carbs: c, fats: f, calories: Math.round(p * 4 + c * 4 + f * 9),
      fiber, sugar, sodium_mg: sodium,
    }]);
    setEditDensities((prev) => [...prev, { protD: p / weight, carbsD: c / weight, fatsD: f / weight, fiberD: fiber / weight, sugarD: sugar / weight, satFatD: 0, omega3D: 0, sodiumD: sodium / weight, potassiumD: 0, magnesiumD: 0, calciumD: 0, vitBD: 0, vitCD: 0, vitDD: 0, vitED: 0 }]);
    setEditCustomPerGram((prev) => [...prev, {}]);
    setEditWeightInputs((prev) => [...prev, String(weight)]);
    setAddMode(null);
    toast({ title: "Produit ajouté !" });
  };

  const saveEdit = () => {
    if (!editingMealId) return;
    const mealId = editingMealId;
    const currentEditItems = [...editItems];
    const name = editMealName;
    const dist = editDistance;
    const ctx = editContext;
    const ts = editTimestamp;

    const totals = currentEditItems.reduce(
      (acc, item) => ({
        calories: acc.calories + (item.proteins || 0) * 4 + (item.carbs || 0) * 4 + (item.fats || 0) * 9,
        proteins: acc.proteins + (item.proteins || 0),
        carbs: acc.carbs + (item.carbs || 0),
        fats: acc.fats + (item.fats || 0),
      }),
      { calories: 0, proteins: 0, carbs: 0, fats: 0 }
    );

    const updatedPatch: Partial<Meal> = {
      meal_name: name || null,
      capture_distance_m: dist,
      peri_workout: ctx,
      timestamp: ts ? localDateTimeToISO(ts) : undefined,
      total_calories: Math.round(totals.calories),
      total_proteins: Math.round(totals.proteins * 10) / 10,
      total_carbs: Math.round(totals.carbs * 10) / 10,
      total_fats: Math.round(totals.fats * 10) / 10,
    };

    // Fermeture immédiate et mise à jour optimiste (0 ms)
    setEditingMealId(null);
    setEditItems([]);
    setAddMode(null);
    setEditedMeals((prev) => new Map(prev).set(mealId, updatedPatch));
    toast({ title: "Repas modifié !" });

    // Écritures et réplication en tâche de fond
    void (async () => {
      try {
        await supabase.from("meal_items").delete().eq("meal_id", mealId);
        if (currentEditItems.length > 0) {
          await supabase.from("meal_items").insert(
            currentEditItems.map((item) => ({
              meal_id: mealId,
              name: item.name,
              quantity: item.quantity,
              proteins: item.proteins,
              carbs: item.carbs,
              fats: item.fats,
              calories: Math.round((item.proteins || 0) * 4 + (item.carbs || 0) * 4 + (item.fats || 0) * 9),
              unit_count: item.unitCount || null,
              unit_weight_g: item.unitWeightG || null,
              unit_label: item.unitLabel || null,
              nutrients_std: buildStdNutrients(item as unknown as Record<string, unknown>),
              nutrients_custom: (item as any).nutrients_custom ?? {},
            } as any))
          );
        }
        const { data: updatedMeal } = await supabase.from("meals").update({
          meal_name: name || null,
          capture_distance_m: dist,
          peri_workout: ctx,
          workout_context_locked: true,
          timestamp: ts ? localDateTimeToISO(ts) : undefined,
          total_calories: Math.round(totals.calories),
          total_proteins: Math.round(totals.proteins * 10) / 10,
          total_carbs: Math.round(totals.carbs * 10) / 10,
          total_fats: Math.round(totals.fats * 10) / 10,
        } as any).eq("id", mealId).select().single();

        void resyncMealToHealthConnect(
          mealId,
          {
            meal_name: name || "",
            total_calories: Math.round(totals.calories),
            total_proteins: Math.round(totals.proteins * 10) / 10,
            total_carbs: Math.round(totals.carbs * 10) / 10,
            total_fats: Math.round(totals.fats * 10) / 10,
            timestamp: (updatedMeal as any)?.timestamp,
          },
          currentEditItems as any,
        ).catch(() => {});

        window.dispatchEvent(new Event(FEEDBACK_CHANGED));
        onRefresh();
      } catch (error: any) {
        toast({ title: "Erreur", description: error.message, variant: "destructive" });
      }
    })();
  };


  if (meals.length === 0 && !mealTargets?.settings.enabled) {
    return (
      <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
        <Utensils className="w-10 h-10 mb-3 opacity-40" />
        <p className="text-sm">Aucun repas enregistré</p>
        <p className="text-xs">Scannez votre premier repas !</p>
      </div>
    );
  }

  const renderMealCard = (meal: Meal, idx: number) => {
    if ((meal as any).source === "intake") {
      if (hideIntakes) return null;
      if (groupByPeriod) return (
        <div key={meal.id} className="flex items-center gap-2 rounded-xl bg-muted px-3 py-1 text-xs">
          <Pill className="h-3.5 w-3.5 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 break-words">{meal.meal_name}</span>
          <span className="shrink-0 tabular-nums text-muted-foreground">{new Date(meal.timestamp).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Supprimer la prise ${meal.meal_name}`} onClick={() => setPendingDeleteId(meal.id)}><Trash2 className="h-4 w-4 text-muted-foreground" /></Button>
        </div>
      );
    }
    const imageUrl = localPhotos[meal.id] || meal.image_url;
    const mealQualityInput = qualityInputFromMeal(
      meal,
      qualityRows.filter((item) => item.meal_id === meal.id)
    );
    const mealQuality = mealQualities.get(meal.id)?.result ?? calculateMealQuality(mealQualityInput, sportPreset);

    return (
      <div key={meal.id} style={{ animationDelay: `${idx * 40}ms` }}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => onSelect(meal.id)}
          onKeyDown={(e) => { if (e.key === "Enter") onSelect(meal.id); }}
          className="w-full flex flex-col gap-2 bg-card rounded-xl p-3 shadow-card hover:shadow-float transition-shadow text-left cursor-pointer"
        >
        <div className="w-full flex items-start gap-3">
          <div className="flex-shrink-0">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt="Repas"
                className="w-14 h-14 rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity"
                onClick={(e) => { e.stopPropagation(); setLightboxUrl(imageUrl); }}
              />
            ) : (
              <div className="w-14 h-14 rounded-lg bg-muted flex items-center justify-center">
                <Utensils className="w-6 h-6 text-muted-foreground" />
              </div>
            )}
          </div>
          <div className="flex-1 min-w-0">
            {meal.meal_name && <p className="text-sm font-bold truncate">{meal.meal_name}</p>}
            <p className={`text-xs text-muted-foreground truncate ${meal.meal_name ? '' : 'text-sm font-semibold text-foreground'}`}>
              {format(new Date(meal.timestamp), "EEEE d MMM, HH:mm", { locale: fr })}
            </p>
            {meal.peri_workout && meal.peri_workout !== "none" && <p className="text-xs text-primary">{WORKOUT_LABELS[normalizeWorkoutContext(meal.peri_workout)]}</p>}
            <div className="flex gap-2 text-xs mt-0.5 font-medium">
              <span style={{ color: MACRO_COLORS.protein }}>P: {Math.round(meal.total_proteins)}g</span>
              <span style={{ color: MACRO_COLORS.carb }}>G: {Math.round(meal.total_carbs)}g</span>
              <span style={{ color: MACRO_COLORS.fat }}>L: {Math.round(meal.total_fats)}g</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 flex-shrink-0">
            <div className="text-right">
              <span className="text-sm font-bold text-primary">{Math.round(meal.total_calories)}</span>
              <span className="text-[10px] text-muted-foreground block">kcal</span>
            </div>
            <div className="flex items-center gap-0.5">
              <button onClick={(e) => toggleExpand(meal.id, e)} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Voir les ingrédients">
                <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${expandedMealId === meal.id ? 'rotate-180' : ''}`} />
              </button>
              {quickActions.map((action) => {
                switch (action) {
                  case "duplicate":
                    return (
                      <button key={action} onClick={(e) => duplicateMeal(meal.id, e)} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Dupliquer" aria-label="Dupliquer">
                        <Copy className="w-4 h-4 text-muted-foreground" />
                      </button>
                    );
                  case "favorite":
                    return (
                      <button key={action} onClick={(e) => { e.stopPropagation(); toggleFavorite(meal.id, !!meal.is_favorite); }} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title={meal.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris"} aria-label="Favoris">
                        <Heart className={`w-4 h-4 ${meal.is_favorite ? 'fill-destructive text-destructive' : 'text-muted-foreground'}`} />
                      </button>
                    );
                  case "reevaluate":
                    return (
                      <button key={action} onClick={(e) => { e.stopPropagation(); setReevaluatingMeal(meal); }} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Réévaluer par l'IA" aria-label="Réévaluer par l'IA">
                        <Sparkles className="w-4 h-4 text-primary" />
                      </button>
                    );
                  case "edit":
                    return (
                      <button key={action} onClick={(e) => { e.stopPropagation(); startEdit(meal.id); }} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Éditer" aria-label="Éditer">
                        <Pencil className="w-4 h-4 text-muted-foreground" />
                      </button>
                    );
                  case "share":
                    return (
                      <button key={action} onClick={(e) => { e.stopPropagation(); setSharingMeal(meal); }} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Partager le repas" aria-label="Partager le repas">
                        <Share2 className="w-4 h-4 text-muted-foreground" />
                      </button>
                    );
                  case "delete":
                    return (
                      <button key={action} onClick={(e) => { e.stopPropagation(); setPendingDeleteId(meal.id); }} className="p-1.5 rounded-lg hover:bg-accent transition-colors" title="Supprimer" aria-label="Supprimer">
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </button>
                    );
                  default:
                    return null;
                }
              })}
              {menuActions.length > 0 && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      onClick={(e) => e.stopPropagation()}
                      className="p-1.5 rounded-lg hover:bg-accent transition-colors"
                      title="Plus d'actions"
                      aria-label="Plus d'actions"
                    >
                      <MoreVertical className="w-4 h-4 text-muted-foreground" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52 z-[60]" onClick={(e) => e.stopPropagation()}>
                    {menuActions.map((action, idx) => {
                      switch (action) {
                        case "reevaluate":
                          return (
                            <DropdownMenuItem key={action} onSelect={() => setReevaluatingMeal(meal)}>
                              <Sparkles className="w-4 h-4 mr-2 text-primary" /> Réévaluer par l'IA
                            </DropdownMenuItem>
                          );
                        case "edit":
                          return (
                            <DropdownMenuItem key={action} onSelect={() => startEdit(meal.id)}>
                              <Pencil className="w-4 h-4 mr-2" /> Éditer
                            </DropdownMenuItem>
                          );
                        case "favorite":
                          return (
                            <DropdownMenuItem key={action} onSelect={() => toggleFavorite(meal.id, !!meal.is_favorite)}>
                              <Heart className={`w-4 h-4 mr-2 ${meal.is_favorite ? 'fill-destructive text-destructive' : ''}`} />
                              {meal.is_favorite ? "Retirer des favoris" : "Ajouter aux favoris"}
                            </DropdownMenuItem>
                          );
                        case "duplicate":
                          return (
                            <DropdownMenuItem key={action} onSelect={() => duplicateMeal(meal.id)}>
                              <Copy className="w-4 h-4 mr-2" /> Dupliquer
                            </DropdownMenuItem>
                          );
                        case "share":
                          return (
                            <DropdownMenuItem key={action} onSelect={() => setSharingMeal(meal)}>
                              <Share2 className="w-4 h-4 mr-2" /> Partager le repas
                            </DropdownMenuItem>
                          );
                        case "delete":
                          return (
                            <React.Fragment key={action}>
                              {idx > 0 && <DropdownMenuSeparator />}
                              <DropdownMenuItem
                                onSelect={() => setPendingDeleteId(meal.id)}
                                className="text-destructive focus:text-destructive"
                              >
                                <Trash2 className="w-4 h-4 mr-2" /> Supprimer
                              </DropdownMenuItem>
                            </React.Fragment>
                          );
                        default:
                          return null;
                      }
                    })}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </div>

        {/* Ligne IQM compacte intégrée par défaut dans la carte */}
        <div className="pt-1 border-t border-border/40 flex flex-wrap items-center justify-between gap-x-2 gap-y-1" onClick={(e) => e.stopPropagation()}>
          <QualityBadge {...mealQuality} />
          {(meal as any).source !== "intake" && <MealFeedbackPill mealId={meal.id} feedback={feedbackByMeal.get(meal.id)} />}
        </div>

        <AiBadges model={meal.model_used} confidence={meal.confidence_score} />
      </div>

      {/* Read-only expanded ingredient list */}
      {expandedMealId === meal.id && editingMealId !== meal.id && (
        <div className="bg-accent/50 rounded-xl px-3 py-2 mt-1 space-y-1 animate-fade-up">
          {(expandedItems[meal.id] || []).length === 0 ? (
            <p className="text-[10px] text-muted-foreground">Aucun ingrédient.</p>
          ) : (
            (expandedItems[meal.id] || []).map((it) => (
              <div key={it.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate flex-1">
                  <span className="font-medium">{it.name}</span>
                  {it.quantity && <span className="text-muted-foreground"> · {it.quantity}</span>}
                </span>
                <FoodToleranceBadge insight={biofeedback && toleranceOf(biofeedback.insights, it.name)} />
                <div className="flex items-center gap-2 flex-shrink-0 font-medium">
                  <span style={{ color: MACRO_COLORS.calorie }}>{Math.round(it.calories || 0)}kcal</span>
                  <span style={{ color: MACRO_COLORS.protein }}>P{Math.round(it.proteins || 0)}</span>
                  <span style={{ color: MACRO_COLORS.carb }}>G{Math.round(it.carbs || 0)}</span>
                  <span style={{ color: MACRO_COLORS.fat }}>L{Math.round(it.fats || 0)}</span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Meal micros avec les fractions dépliables */}
      <div className="px-3 pb-2">
        <MealMicros
          mealId={meal.id}
          microGoals={microGoals}
          customDefs={customDefs}
          refreshKey={`${meal.total_calories}-${meal.total_proteins}-${meal.total_carbs}-${meal.total_fats}`}
          qualityInput={mealQualityInput}
        />
      </div>     


          {/* Inline edit panel */}
          {editingMealId === meal.id && (
            <div className="bg-accent rounded-xl p-3 mt-1 space-y-2 animate-fade-up">
              {/* Edit title */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground">Titre</label>
                <Input value={editMealName} onChange={(e) => setEditMealName(e.target.value)} className="h-8 text-sm rounded-lg" placeholder="Nom du repas" />
              </div>
              {/* Edit timestamp */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground flex items-center gap-1"><Clock className="w-3 h-3" /> Date/Heure</label>
                <Input type="datetime-local" value={editTimestamp} onChange={(e) => setEditTimestamp(e.target.value)} className="h-8 text-xs rounded-lg" />
              </div>
              <WorkoutContextPicker userId={userId} timestamp={editTimestamp ? localDateTimeToISO(editTimestamp) : meal.timestamp}
                value={editContext} allowSuggestion={false} onChange={value => { setEditContext(value); setEditContextChosen(true); }} />
              <NutritionQuality preset={sportPreset} input={qualityInputFromMeal({ total_calories: editItems.reduce((sum, item) => sum + (item.calories ?? 0), 0), total_proteins: editItems.reduce((sum, item) => sum + (item.proteins ?? 0), 0), total_carbs: editItems.reduce((sum, item) => sum + (item.carbs ?? 0), 0), total_fats: editItems.reduce((sum, item) => sum + (item.fats ?? 0), 0), peri_workout: editContext }, editItems.map(item => ({ ...item, nutrients_std: buildStdNutrients(item as unknown as Record<string, unknown>) })))} />
              {/* Distance de prise de vue (recalcule les quantités) */}
              {Boolean(meal.image_url || meal.capture_distance_m != null) && <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground">Distance de prise de vue</label>
                <div className="relative h-8">
                  <DistanceBadge
                    scale={{ distanceM: editDistance, focalMm: null, focal35Mm: null, source: editDistance ? "manual" : "none" }}
                    onChange={handleEditDistanceChange}
                  />
                </div>
              </div>
              }
              {/* Edit items */}
              <h4 className="text-[10px] font-semibold text-muted-foreground pt-1">Ingrédients</h4>
              {editItems.map((item, i) => (
                <div key={item.id || i} className="bg-card rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center gap-2">
                    {item.isCustom && (
                      <BadgeCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                    )}
                    <Input value={item.name} onChange={(e) => updateEditItemName(i, e.target.value)} className="h-7 text-xs rounded-md flex-1" />
                    <div className="flex items-center gap-1">
                       <NumericInput
                         value={parseFloat(editWeightInputs[i] || "0") || 0}
                         onChange={(v, raw) => updateEditItemWeight(i, raw)}
                         className="w-16 h-7 text-xs rounded-md text-center"
                       />
                      <span className="text-[10px] text-muted-foreground">g</span>
                    </div>
                    <span className="text-[10px] text-muted-foreground w-10 text-right">
                      {Math.round((item.proteins || 0) * 4 + (item.carbs || 0) * 4 + (item.fats || 0) * 9)}
                    </span>
                    <button onClick={() => removeEditItem(i)} className="p-1 rounded hover:bg-destructive/10">
                      <X className="w-3 h-3 text-destructive" />
                    </button>
                  </div>
                  {/* Unit counter */}
                  {item.unitCount && item.unitWeightG && (
                    <div className="flex items-center gap-2 bg-accent rounded-md px-2 py-1">
                      <span className="text-[10px] text-muted-foreground capitalize flex-1">{item.unitLabel}</span>
                      <button
                        onClick={() => updateEditItemUnits(i, -1)}
                        className="w-6 h-6 rounded-full bg-muted flex items-center justify-center hover:bg-muted/80 active:scale-95"
                      >
                        <Minus className="w-3 h-3 text-foreground" />
                      </button>
                      <span className="text-xs font-bold min-w-[2ch] text-center">{item.unitCount}</span>
                      <button
                        onClick={() => updateEditItemUnits(i, 1)}
                        className="w-6 h-6 rounded-full nutri-gradient flex items-center justify-center hover:opacity-90 active:scale-95"
                      >
                        <Plus className="w-3 h-3 text-primary-foreground" />
                      </button>
                      <span className="text-[9px] text-muted-foreground">({item.unitWeightG}g/u)</span>
                    </div>
                  )}
                </div>
              ))}

              {/* Add ingredient section */}
              {addMode === null && (
                <div className="flex gap-1.5">
                  <button onClick={() => setAddMode("text")} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg border border-dashed border-primary/30 text-[10px] font-semibold text-primary">
                    <Plus className="w-3 h-3" /> Ajouter
                  </button>
                  <button onClick={() => setAddMode("barcode")} className="p-1.5 rounded-lg border border-dashed border-primary/30 text-primary" title="Scanner">
                    <ScanBarcode className="w-3 h-3" />
                  </button>
                </div>
              )}



              {addMode === "text" && (
                <div className="bg-card rounded-lg p-2 space-y-2 animate-fade-up">
                  <Input value={addTextInput} onChange={(e) => setAddTextInput(e.target.value)} placeholder="Ex: 200g de riz blanc" className="h-7 text-xs rounded-md" />
                  <div className="flex gap-1.5">
                    <button onClick={() => setAddMode(null)} className="flex-1 py-1 text-[10px] rounded-md bg-muted">Annuler</button>
                    <button onClick={addIngredientText} disabled={addAnalyzing} className="flex-1 py-1 text-[10px] rounded-md nutri-gradient text-primary-foreground">
                      {addAnalyzing ? <Loader2 className="w-3 h-3 animate-spin mx-auto" /> : "Analyser"}
                    </button>
                  </div>
                </div>
              )}

              {addMode === "text" && (
                <div className="bg-card rounded-lg p-2 space-y-2 animate-fade-up">
                  <Input
                    value={addTextInput}
                    onChange={(e) => setAddTextInput(e.target.value)}
                    placeholder="Ex: 200g de riz blanc"
                    className="h-7 text-xs rounded-md"
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addIngredientText(false);
                      }
                    }}
                  />
                  <div className="flex gap-1.5">
                    <button
                      onClick={() => setAddMode(null)}
                      className="px-2 py-1 text-[10px] rounded-md bg-muted"
                    >
                      Annuler
                    </button>
                    <button
                      onClick={() => addIngredientText(false)}
                      disabled={addAnalyzing}
                      className="flex-1 py-1 text-[10px] rounded-md nutri-gradient text-primary-foreground flex items-center justify-center gap-1 font-medium"
                    >
                      {addAnalyzing ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <>
                          <Zap className="w-3 h-3" /> En local (0 crédit)
                        </>
                      )}
                    </button>
                    <button
                      onClick={() => addIngredientText(true)}
                      disabled={addAnalyzing}
                      className="px-2 py-1 text-[10px] rounded-md border border-primary/30 text-primary hover:bg-primary/10 flex items-center justify-center gap-1"
                      title="Analyser avec l'IA"
                    >
                      <Sparkles className="w-3 h-3" /> IA
                    </button>
                  </div>
                </div>
              )}


              <div className="flex gap-2">
                <button onClick={() => { setEditingMealId(null); setEditItems([]); setAddMode(null); }} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs bg-muted hover:bg-muted/80">
                  <X className="w-3 h-3" /> Annuler
                </button>
                <button onClick={saveEdit} className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-xs nutri-gradient text-primary-foreground">
                  <Check className="w-3 h-3" /> Sauvegarder
                </button>
              </div>
            </div>
          )}
      </div>
    );
  };

  const toggleGroup = (key: string) =>
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));

  return (
    <div className="space-y-3">
      {searchable && (
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher un repas..."
            className="pl-9 h-9 text-sm rounded-xl"
          />
        </div>
      )}

      {mealTargets?.settings.enabled ? (
        buildMealTargets(mealTargets.settings, mealTargets.goals, filteredMeals, mealTargets.now).map(slot => {
          const isCurrent = slot.id === currentSlotId(mealTargets.settings.slots, mealTargets.now);
          return (
          // Remount when the active slot changes so only the current slot opens by default.
          <details key={`${slot.id}-${isCurrent}`} open={isCurrent} className="group space-y-2 border-t border-border pt-3">
            <summary className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <h3 className="text-sm font-semibold break-words flex items-center gap-1"><ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" />{slot.label} <span className="text-[10px] font-normal text-muted-foreground">({slot.meals.filter((m) => (m as any).source !== "intake").length})</span></h3>
              <span className={`text-xs tabular-nums ${slot.consumed.calories > slot.target.calories ? "text-destructive" : "text-muted-foreground"}`}>{Math.round(slot.consumed.calories)} / {Math.round(slot.target.calories)} kcal</span>
            </summary>
            <Progress aria-label={`Calories ${slot.label}`} className="h-1.5 bg-muted" value={slot.target.calories > 0 ? Math.min(100, slot.consumed.calories / slot.target.calories * 100) : 0} />
            {slot.reported !== 0 && (
              <p className="text-[10px] text-muted-foreground">
                {slot.reported > 0 ? `Dont +${Math.round(slot.reported)} kcal reportées` : `Ajusté de ${Math.round(slot.reported)} kcal`}
              </p>
            )}

            {mealTargets.settings.showMacros && <div className="grid grid-cols-3 gap-1 text-[10px] text-muted-foreground tabular-nums">
              <span>P : {Math.round(slot.consumed.proteins)}/{Math.round(slot.target.proteins)} g</span>
              <span>G : {Math.round(slot.consumed.carbs)}/{Math.round(slot.target.carbs)} g</span>
              <span>L : {Math.round(slot.consumed.fats)}/{Math.round(slot.target.fats)} g</span>
            </div>}
            {slot.meals.map((meal, idx) => renderMealCard(meal, idx))}
          </details>
        );})
      ) : filteredMeals.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-muted-foreground">
          <Utensils className="w-8 h-8 mb-2 opacity-40" />
          <p className="text-xs">{searchQuery ? "Aucun résultat" : "Aucun repas"}</p>
        </div>
      ) : groups ? (
        groups.map((g) => {
          const collapsed = collapsedGroups[g.key] ?? (g.order >= 1);
          const totalKcal = g.meals.reduce((s, m) => s + (m.total_calories || 0), 0);
          return (
            <div key={g.key} className="space-y-2">
              <button
                onClick={() => toggleGroup(g.key)}
                className="w-full flex items-center justify-between px-1 py-1 text-left"
              >
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground capitalize">
                  {g.label} <span className="text-muted-foreground/60 normal-case">· {g.meals.filter((m) => (m as any).source !== "intake").length}</span>
                </span>
                <span className="flex items-center gap-2 text-[10px] text-muted-foreground">
                  {Math.round(totalKcal)} kcal
                  <ChevronDown className={`w-3.5 h-3.5 transition-transform ${collapsed ? "" : "rotate-180"}`} />
                </span>
              </button>
              {!collapsed && (
                <div className="space-y-3">
                  {g.meals.map((meal, idx) => renderMealCard(meal, idx))}
                </div>
              )}
            </div>
          );
        })
      ) : (
        filteredMeals.map((meal, idx) => renderMealCard(meal, idx))
      )}

      {/* Full-screen image lightbox */}
      {lightboxUrl && (
        <div
          className="fixed top-0 left-0 w-[100dvw] h-[100dvh] z-50 bg-black/90 flex items-center justify-center p-4 animate-in fade-in duration-200 overflow-hidden"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-black/50 text-white hover:bg-black/70 transition-colors z-10"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Repas en plein écran"
            className="max-w-full max-h-[85dvh] object-contain rounded-lg shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {sharingMeal && <MealShareModal meal={sharingMeal} customDefs={customDefs} onClose={closeShare} />}

      {reevaluatingMeal && (
        <ReevaluateMealDialog
          meal={reevaluatingMeal}
          userId={userId}
          customDefs={customDefs?.map((d) => ({ key: d.key, label: d.label, unit: d.unit }))}
          onClose={() => setReevaluatingMeal(null)}
          onApplied={onRefresh}
        />
      )}

      <AlertDialog open={!!pendingDeleteId} onOpenChange={(o) => !o && setPendingDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer ce repas ?</AlertDialogTitle>
            <AlertDialogDescription>
              Cette action est définitive : le repas et ses ingrédients seront supprimés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (pendingDeleteId) deleteMeal(pendingDeleteId);
                setPendingDeleteId(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MealHistory;
