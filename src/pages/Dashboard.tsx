import WeeklyCheckinCard from "@/components/WeeklyCheckinCard";
import CloudHybridPromoCard from "@/components/CloudHybridPromoCard";
import React, { useState, useEffect, useCallback, useMemo } from "react";
import { App } from "@capacitor/app";
import { cloudRepository as supabase } from "@/services/local-db/cloud-repository";
import { startForegroundHealthSync } from "@/services/foregroundHealthSync";
import { getPersonalizedMicroGoals, getMicroInfo, getCustomMicroInfo, type UserProfile } from "@/lib/micro-goals";
import { resolveMicroGoals, type MicroOverrides } from "@/utils/nutrition-logic";
import { getIsoDayIndex, type CalorieCycling } from "@/utils/goals-calc";
import { applyDayCycling, buildWeekStrip, nextDayChoice, type DayType } from "@/utils/day-cycling";
import { weeklyGoals } from "@/utils/dated-goals";
import { readFirstSessionToday } from "@/services/training-days";
import { Button } from "@/components/ui/button";
import DashboardLayout, { DashboardWidget } from "@/components/DashboardLayout";
import { type CustomNutrientDef } from "@/utils/nutrients-helpers";
import { QualityBadge, QualityFractions } from "@/components/NutritionQuality";
import { QualityTargets } from "@/components/QualityTargets";
import { calculateDailyQuality, qualityInputFromMeal, qualityNutrientMeasurements, normalizeSportPreset, type UserPreset } from "@/utils/metabolic-quality";
import CircularProgress from "@/components/CircularProgress";
import MealInput from "@/components/MealInput";
import MealHistory from "@/components/MealHistory";
import MealImportSheet from "@/components/MealImportSheet";
import { readMealFile } from "@/services/mealSharing";
import MealFeedbackSheet from "@/components/MealFeedbackSheet";
import { useFeedbackReminderSync } from "@/hooks/useFeedbackReminderSync";
import MealTargetsSettings from "@/components/MealTargetsSettings";
import { useMealTargets } from "@/hooks/useMealTargets";
import { weeklyBudgetMarkers } from "@/utils/meal-targets";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import EvolutionPage from "@/components/EvolutionPage";
import NutriLibrary from "@/components/NutriLibrary";
import ProfilePage from "@/components/ProfilePage";
import CoachPage from "@/components/CoachPage";
import DataSourcesSettings from "@/components/DataSourcesSettings";
import BottomNav, { TabId } from "@/components/BottomNav";
import WaterTracker from "@/components/WaterTracker";
import HealthDetails from "@/components/HealthDetails";
import { TooltipProvider } from "@/components/TooltipContext";
import WeighinReminder from "@/components/WeighinReminder";
import SleepCard from "@/components/SleepCard";
import PillboxCard from "@/components/PillboxCard";
import { autoSyncHealthData, getHealthConnectPreferences } from "@/services/health-connect";
import { startHealthConnectAutoSync } from "@/services/healthConnectReconciler";
import { Leaf, LogOut, User, TrendingUp, TrendingDown, Minus, ChevronDown, Heart, AlertTriangle, Smartphone, ArrowUpDown, ArrowUp, ArrowDown, Pencil, Check, Settings } from "lucide-react";
import { applyFavoriteOrder, favoriteKey, loadFavoriteOrder, moveItem, saveFavoriteOrder } from "@/lib/favoriteOrder";
import { startOfDay, startOfWeek, endOfWeek, format, isToday } from "date-fns";
import BuildInfo from "@/components/BuildInfo";
import UpdateDialog from "@/components/UpdateDialog";
import UpdateAvailableDialog from "@/components/UpdateAvailableDialog";
import WorkoutAutoClassification from "@/components/WorkoutAutoClassification";
import { MACRO_COLORS } from "@/lib/macro-colors";
import { isLovableAiEnabled, isAiConfigured, loadAiAccess } from "@/lib/aiAccess";
import OnboardingFlow, { isOnboardingDone } from "@/components/OnboardingFlow";
import { syncWidgetData, guessMealIcon } from "@/services/widgetSyncService";
import { initWidgetDeepLinks, consumePendingIntent, WIDGET_INTENT_EVENT, type WidgetIntent } from "@/services/widgetDeepLinks";
import { toast } from "@/hooks/use-toast";
import { resolveWidgetTheme, COLORS_CHANGED_EVENT } from "@/lib/themeColors";
import { useBackHandler } from "@/lib/backNavigation";
import { useHasUpdate } from "@/services/appUpdate";
import { useCatalogUpdateCheck } from "@/hooks/useCatalogUpdateCheck";
import { formatOutdatedCatalogs } from "@/services/catalog/catalogUpdateCheck";



interface Goals {
  calories: number;
  proteins: number;
  carbs: number;
  fats: number;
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
  peri_workout?: string;
}

const Dashboard: React.FC<{ userId: string }> = ({ userId }) => {
  const outdatedCatalogs = useCatalogUpdateCheck();
  const [editingLayout, setEditingLayout] = useState(false);
  const { settings: mealTargetSettings } = useMealTargets(userId);
  const [showMealTargetSettings, setShowMealTargetSettings] = useState(false);
  const [mealTargetNow, setMealTargetNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setMealTargetNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const [dayOverride, setDayOverride] = useState<DayType | null>(null);
  const [weekOverrides, setWeekOverrides] = useState<Record<string, DayType>>({});
  const [unplannedSession, setUnplannedSession] = useState<Date | null>(null);
  const [dayRoutine, setDayRoutine] = useState<CalorieCycling | null>(null);
  const [savingDay, setSavingDay] = useState(false);
  const [dayReady, setDayReady] = useState(false);
  const [goals, setGoals] = useState<Goals>({ calories: 2000, proteins: 150, carbs: 250, fats: 70 });
  const [todayTotals, setTodayTotals] = useState({ calories: 0, proteins: 0, carbs: 0, fats: 0 });
  const [qualityItems, setQualityItems] = useState<Record<string, unknown>[]>([]);
  const [sportPreset, setSportPreset] = useState<UserPreset>("hypertrophy");
  const [todayMeals, setTodayMeals] = useState<Meal[]>([]);
  const [allMeals, setAllMeals] = useState<Meal[]>([]);
  const [favoriteMeals, setFavoriteMeals] = useState<Meal[]>([]);
  const [showProfile, setShowProfile] = useState(false);
  const [profileStart, setProfileStart] = useState<"identity" | undefined>();
  const [showDataSources, setShowDataSources] = useState(false);
  const [showProteinPerKg, setShowProteinPerKg] = useState(() => localStorage.getItem("nutriscan:protein-per-kg") !== "0");
  const [showFavorites, setShowFavorites] = useState(false);
  const [reorderFavorites, setReorderFavorites] = useState(false);
  const moveFavorite = (index: number, delta: number) => {
    setFavoriteMeals((prev) => {
      const next = moveItem(prev, index, delta);
      saveFavoriteOrder(userId, next.map(favoriteKey));
      return next;
    });
  };
  const [weekAvgCalories, setWeekAvgCalories] = useState(0);
  const [weekTotalCalories, setWeekTotalCalories] = useState(0);
  const [weekDaysElapsed, setWeekDaysElapsed] = useState(1);
  const [weeklyCalorieTarget, setWeeklyCalorieTarget] = useState(0);
  const [weeklyElapsedTarget, setWeeklyElapsedTarget] = useState(0);
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [pendingRecipe, setPendingRecipe] = useState<{ title: string; portions: number; ingredients: { name: string; grams: number }[] } | null>(null);
  const [waterGoal, setWaterGoal] = useState(2000);
  const [weight, setWeight] = useState(70);
  const [sportCalories, setSportCalories] = useState(0);
  const [targetWeight, setTargetWeight] = useState<number | null>(null);
  const [targetBodyFat, setTargetBodyFat] = useState<number | null>(null);
  const [targetMuscleMass, setTargetMuscleMass] = useState<number | null>(null);
  const [proteinTargetPerKg, setProteinTargetPerKg] = useState(2.0);
  const [userProfile, setUserProfile] = useState<UserProfile>({});
  const [customNutrients, setCustomNutrients] = useState<CustomNutrientDef[]>([]);
  const [microOverrides, setMicroOverrides] = useState<MicroOverrides>({});
  const [customCharts, setCustomCharts] = useState<any[]>([]);
  const [todayMicros, setTodayMicros] = useState<Record<string, number>>({});
  const [weekMicros, setWeekMicros] = useState<Record<string, number>>({});
  const hasUpdate = useHasUpdate();
  const SPORT_EMOJIS: Record<UserPreset, string> = {
    hypertrophy: "💪",
    cut: "⚡",
    endurance: "🏃",
    health: "🥗",
  };
  
  
  // État IA : onboarding (nouvel utilisateur) + rappel si aucune IA fonctionnelle.
  const [aiReady, setAiReady] = useState(true);
  const [showOnboarding, setShowOnboarding] = useState(false);

  useEffect(() => {
    if (!userId) return;
    (async () => {
      await loadAiAccess(userId);
      const ready = isAiConfigured();
      setAiReady(ready);
      if (!ready && !isOnboardingDone(userId)) setShowOnboarding(true);
    })();
  }, [userId]);



  // Génère les descriptions IA manquantes pour les micros custom existants (créés
  // avant la fonctionnalité) puis persiste et rafraîchit l'état.
  const backfillCustomDescriptions = useCallback(async (defs: CustomNutrientDef[]) => {
    if (!isLovableAiEnabled()) return; // describe-nutrient = edge function Lovable réservée
    if (defs.length === 0) return;
    // Régénération forcée (nouvelle règle synthétique) : une seule fois par utilisateur.
    const REGEN_FLAG = `custom_desc_regen_v2_${userId}`;
    const forceRegen = localStorage.getItem(REGEN_FLAG) !== "1";
    const targets = forceRegen ? defs : defs.filter((d) => !d.description || !d.description.trim());
    if (targets.length === 0) {
      localStorage.setItem(REGEN_FLAG, "1");
      return;
    }
    let changed = false;
    const updated = [...defs];
    for (const def of targets) {
      try {
        const { data, error } = await supabase.functions.invoke("describe-nutrient", {
          body: { label: def.label, unit: def.unit, goal: def.goal, is_limit: def.is_limit, category: def.category },
        });
        if (!error && data?.description) {
          const idx = updated.findIndex((u) => u.key === def.key);
          if (idx >= 0) {
            updated[idx] = { ...updated[idx], description: String(data.description).slice(0, 120) };
            changed = true;
          }
        }
      } catch {
        // ignore: le tooltip retombera sur le fallback
      }
    }
    if (changed) {
      await supabase.from("profiles").update({ custom_nutrients: updated as any }).eq("user_id", userId);
      setCustomNutrients(updated);
    }
    localStorage.setItem(REGEN_FLAG, "1");
  }, [userId]);



  const fetchData = useCallback(async () => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("goals, water_goal_ml, target_weight_kg, target_body_fat_percent, target_muscle_mass_kg, gender, age, activity_level, custom_nutrients, micro_overrides, custom_charts, is_athlete, is_smoker, is_pregnant, is_menopausal, goals_mode, calorie_cycling, sport_preset, sport_allowed_sources")
      .eq("user_id", userId)
      .single();

    // Dernière mesure de composition corporelle (source unique de vérité)
    // -> récupère plusieurs lignes pour trouver les dernières valeurs NON NULLES
    // par champ (poids vs calories actives sont souvent enregistrés séparément).
    const { data: lastBodyRows } = await supabase
      .from("body_composition")
      .select("weight_kg, active_calories_kcal, recorded_at, created_at")
      .eq("user_id", userId)
      .order("recorded_at", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(30);

    const firstNonNull = (key: string) =>
      ((lastBodyRows || []).find((r: any) => r[key] !== null && r[key] !== undefined) as any)?.[key];
    const lastWeight = firstNonNull("weight_kg");
    const lastActiveCal = firstNonNull("active_calories_kcal");

    let baseCalories = 2000;
    // (anciennement weekSportTotal — désormais lissé en amont dans profiles.goals)

    // Calendar week: Monday 00:00 to Sunday 23:59
    const now = new Date();
    const weekStart = startOfWeek(now, { weekStartsOn: 1 }); // Monday
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 }); // Sunday
    const dayOfWeek = now.getDay(); // 0=Sun
    const mondayBased = dayOfWeek === 0 ? 7 : dayOfWeek; // 1=Mon..7=Sun
    setWeekDaysElapsed(mondayBased);

    if (profile) {
      setSportPreset(normalizeSportPreset(profile.sport_preset));
      const g = profile.goals as any;
      baseCalories = g?.calories ?? 2000;
      const currentWeight = lastWeight !== undefined ? Number(lastWeight) : 70;
      const dailySport = lastActiveCal !== undefined ? Number(lastActiveCal) : 0;
      setSportCalories(Math.round(dailySport));
      setWeight(Math.round(currentWeight * 10) / 10);
      setWaterGoal(Number((profile as any).water_goal_ml) || 2000);
      setTargetWeight((profile as any).target_weight_kg ? Number((profile as any).target_weight_kg) : null);
      setTargetBodyFat((profile as any).target_body_fat_percent ? Number((profile as any).target_body_fat_percent) : null);
      setTargetMuscleMass((profile as any).target_muscle_mass_kg ? Number((profile as any).target_muscle_mass_kg) : null);
      setUserProfile({
        goals: g,
        gender: profile.gender,
        age: profile.age,
        weight_kg: currentWeight,
        activity_level: profile.activity_level,
        isAthlete: !!(profile as any).is_athlete,
        isSmoker: !!(profile as any).is_smoker,
        isPregnant: !!(profile as any).is_pregnant,
        isMenopausal: !!(profile as any).is_menopausal,
        calorie_cycling: (profile as any).calorie_cycling ?? null,
        sport_allowed_sources: Array.isArray((profile as any).sport_allowed_sources) ? (profile as any).sport_allowed_sources : [],
      });
      const cn = (profile as any).custom_nutrients;
      const cnArr: CustomNutrientDef[] = Array.isArray(cn) ? cn : [];
      setCustomNutrients(cnArr);
      void backfillCustomDescriptions(cnArr);
      const mo = (profile as any).micro_overrides;
      setMicroOverrides(mo && typeof mo === "object" ? (mo as MicroOverrides) : {});
      const cc = (profile as any).custom_charts;
      setCustomCharts(Array.isArray(cc) ? cc : []);

      // `baseCalories` (= profile.goals.calories) inclut déjà la moyenne
      // sportive 7 j lissée pour le Mode Scientifique (calculée à la synchro/sauvegarde).
      // Plus de re-lissage côté Dashboard pour éviter le double comptage.
      const baseGoals = {
        calories: baseCalories,
        proteins: g?.proteins ?? 150,
        carbs: g?.carbs ?? 250,
        fats: g?.fats ?? 70,
      };
      // Cyclage calorique : objectif du jour dérivé de la moyenne hebdo.
      const cycling = (profile as any).calorie_cycling as CalorieCycling | null;
      const { data: exception, error: exceptionError } = await supabase
        .from("training_day_overrides").select("day_type")
        .eq("user_id", userId).eq("local_date", format(now, "yyyy-MM-dd")).maybeSingle();
      if (exceptionError) {
        setDayReady(false);
        toast({ title: "Choix du jour indisponible", description: "Impossible de charger votre ajustement. Réessayez à la prochaine ouverture.", variant: "destructive" });
        return;
      }
      const override: DayType | null = exception?.day_type === "training" || exception?.day_type === "rest" ? exception.day_type : null;
      const weekDays = buildWeekStrip(cycling, now, {});
      const [{ data: weekRows }, { data: weekSnaps }] = await Promise.all([
        supabase.from("training_day_overrides").select("local_date, day_type")
          .eq("user_id", userId).gte("local_date", weekDays[0].date).lte("local_date", weekDays[6].date),
        supabase.from("goals_history").select("recorded_at, calories, proteins, carbs, fats")
          .eq("user_id", userId).gte("recorded_at", weekDays[0].date).lte("recorded_at", weekDays[6].date),
      ]);
      const wk: Record<string, DayType> = {};
      (weekRows ?? []).forEach((r: any) => { if (r.day_type === "training" || r.day_type === "rest") wk[r.local_date] = r.day_type; });
      const snaps: Record<string, any> = {};
      (weekSnaps ?? []).forEach((s: any) => { snaps[s.recorded_at] = s; });
      setWeekOverrides(wk);
      setDayOverride(override);
      setDayRoutine(cycling);
      setDayReady(true);
      const dayGoals = applyDayCycling(baseGoals, cycling, now, currentWeight, override);
      setGoals(dayGoals);


      // === Persistance auto des objectifs du jour ===
      const todayStr = format(now, "yyyy-MM-dd");
      const todaySnap = {
        user_id: userId,
        recorded_at: todayStr,
        calories: dayGoals.calories,
        proteins: dayGoals.proteins,
        carbs: dayGoals.carbs,
        fats: dayGoals.fats,
        goals_mode: (profile as any).goals_mode ?? "scientific",
        source: "auto",
      };
      // Upsert atomique grâce à la contrainte UNIQUE (user_id, recorded_at)
      void Promise.resolve(supabase
        .from("goals_history")
        .upsert(todaySnap, { onConflict: "user_id,recorded_at" }))
        .catch(() => undefined);

      // Live weekly plan: each local date gets its own routine/exception and respects historical snapshots.
      const budget = weeklyGoals(baseGoals, cycling, now, currentWeight, wk, snaps);
      setWeeklyCalorieTarget(budget.total);
      setWeeklyElapsedTarget(budget.elapsed);
    }

    const todayStart = startOfDay(now);
    const PAGE = 1000;
    const meals: Meal[] = [];
    for (let offset = 0; ; offset += PAGE) {
      const { data: page } = await supabase
        .from("meals")
        .select("*")
        .eq("user_id", userId)
        .order("timestamp", { ascending: false })
        .range(offset, offset + PAGE - 1);
      const rows = (page as Meal[]) || [];
      meals.push(...rows);
      if (rows.length < PAGE) break;
    }

    if (meals.length > 0) {
      const typedMeals = meals as Meal[];
      setAllMeals(typedMeals);
      setFavoriteMeals(
        applyFavoriteOrder(
          typedMeals
            .filter((m) => m.is_favorite)
            .filter((m) => !(m as any).parent_meal_id)
            .filter((meal, index, self) =>
              index === self.findIndex((t) => t.meal_name === meal.meal_name)
            ),
          loadFavoriteOrder(userId),
        )
      );

      const today = typedMeals.filter((m) => new Date(m.timestamp) >= todayStart);
      setTodayMeals(today);
      const totals = today.reduce(
        (acc, m) => ({
          calories: acc.calories + Number(m.total_calories),
          proteins: acc.proteins + Number(m.total_proteins),
          carbs: acc.carbs + Number(m.total_carbs),
          fats: acc.fats + Number(m.total_fats),
        }),
        { calories: 0, proteins: 0, carbs: 0, fats: 0 }
      );
      setTodayTotals(totals);

      // Calendar week meals (Mon-Sun)
      const weekMeals = typedMeals.filter((m) => {
        const ts = new Date(m.timestamp);
        return ts >= weekStart && ts <= weekEnd;
      });
      const weekTotal = weekMeals.reduce((acc, m) => acc + Number(m.total_calories), 0);
      setWeekTotalCalories(Math.round(weekTotal));
      setWeekAvgCalories(Math.round(weekTotal / mondayBased));

      setQualityItems([]);
      setTodayMicros({});
      setWeekMicros({});
      // Fetch week micros via JSONB (source unique de vérité)
      const todayMealIds = today.map((m) => m.id);
      const weekMealIds = weekMeals.map((m) => m.id);
      if (weekMealIds.length > 0) {
        const { data: items } = await supabase
          .from("meal_items")
          .select("meal_id, nutrients_std, nutrients_custom")
          .in("meal_id", weekMealIds);
        if (items) {
          const todayMealIdSet = new Set(todayMealIds);
          setQualityItems(items.filter(item => todayMealIdSet.has(item.meal_id)));
          const weekTotals: Record<string, number> = {};
          const dayTotals: Record<string, number> = {};
          (items as any[]).forEach((item) => {
            const merged = { ...(item.nutrients_std || {}), ...(item.nutrients_custom || {}) };
            const isToday = todayMealIdSet.has(item.meal_id);
            for (const [k, v] of Object.entries(merged)) {
              const n = Number(v) || 0;
              weekTotals[k] = (weekTotals[k] || 0) + n;
              if (isToday) dayTotals[k] = (dayTotals[k] || 0) + n;
            }
          });
          setWeekMicros(weekTotals);
          setTodayMicros(dayTotals);
        }
      } else {
        setTodayMicros({});
        setWeekMicros({});
      }
    } else {
      setQualityItems([]);
      setTodayMeals([]);
      setAllMeals([]);
      setFavoriteMeals([]);
      setTodayTotals({ calories: 0, proteins: 0, carbs: 0, fats: 0 });
      setTodayMicros({});
      setWeekMicros({});
      setWeekTotalCalories(0);
      setWeekAvgCalories(0);
    }
  }, [userId]);

  const changeDayType = async (dayType: DayType | null, date?: string) => {
    if (savingDay || !dayReady) return;
    setSavingDay(true);
    try {
      const localDate = date ?? format(new Date(), "yyyy-MM-dd");
      const result = dayType === null
        ? await supabase.from("training_day_overrides").delete().eq("user_id", userId).eq("local_date", localDate)
        : await supabase.from("training_day_overrides").upsert({ user_id: userId, local_date: localDate, day_type: dayType }, { onConflict: "user_id,local_date" });
      if (result.error) throw result.error;
      await fetchData();
    } catch {
      toast({ title: "Choix non enregistré", description: "Votre objectif reste inchangé. Réessayez.", variant: "destructive" });
    } finally {
      setSavingDay(false);
    }
  };

  // Étape 2 : proposer (jamais appliquer) le passage en Entraînement si une séance approuvée a eu lieu un jour de repos.
  const isRoutineRest = !!dayRoutine?.enabled && !dayRoutine.trainingDays?.includes(getIsoDayIndex(new Date()));
  useEffect(() => {
    if (!userId || !dayReady || !isRoutineRest || dayOverride) { setUnplannedSession(null); return; }
    let cancelled = false;
    const check = async () => {
      const key = `unplanned-dismissed:${userId}:${format(new Date(), "yyyy-MM-dd")}`;
      if (localStorage.getItem(key)) { setUnplannedSession(null); return; }
      const { data } = await supabase.from("profiles").select("sport_allowed_sources").eq("user_id", userId).maybeSingle();
      const sources = (data as any)?.sport_allowed_sources;
      const found = await readFirstSessionToday(Array.isArray(sources) ? sources : []);
      if (!cancelled) setUnplannedSession(found);
    };
    void check();
    const onVisible = () => { if (document.visibilityState === "visible") void check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { cancelled = true; document.removeEventListener("visibilitychange", onVisible); };
  }, [userId, dayReady, isRoutineRest, dayOverride]);

  const dismissUnplanned = () => {
    localStorage.setItem(`unplanned-dismissed:${userId}:${format(new Date(), "yyyy-MM-dd")}`, "1");
    setUnplannedSession(null);
  };

  // Re-read the dated exception at local midnight and on foreground, even without an import.
  useEffect(() => {
    let localDate = format(new Date(), "yyyy-MM-dd");
    const refreshDay = () => {
      const nextDate = format(new Date(), "yyyy-MM-dd");
      if (nextDate !== localDate) { localDate = nextDate; void fetchData(); }
    };
    const timer = window.setInterval(refreshDay, 30_000);
    document.addEventListener("visibilitychange", refreshDay);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refreshDay); };
  }, [fetchData]);

  const dailyQuality = useMemo(() => calculateDailyQuality(todayMeals.map(meal => qualityInputFromMeal(meal, qualityItems.filter(item => item.meal_id === meal.id))), sportPreset), [todayMeals, qualityItems, sportPreset]);
  const dailyQualityInput = useMemo(() => ({
    ...todayTotals,
    carbohydrateBasis: "available" as const,
    ...qualityNutrientMeasurements(qualityItems),
  }), [todayTotals, qualityItems]);
  useEffect(() => {
    const refresh = () => { void fetchData(); };
    window.addEventListener("nutriscan:quality-profile", refresh);
    window.addEventListener("nutriscan:local-refreshed", refresh);
    const onVisible = () => { if (document.visibilityState === "visible") void fetchData(); };
    document.addEventListener("visibilitychange", onVisible);
    const appListener = App.addListener("appStateChange", (state) => { if (state.isActive) void fetchData(); });
    return () => {
      window.removeEventListener("nutriscan:quality-profile", refresh);
      window.removeEventListener("nutriscan:local-refreshed", refresh);
      document.removeEventListener("visibilitychange", onVisible);
      void appListener.then((h) => h.remove()).catch(() => {});
    };
  }, [fetchData]);


  // Synchronisation Health Connect silencieuse à l'ouverture et à la reprise.
  // recorded_at provient de la date Health Connect → upsert sans doublons.
  useEffect(() => {
    if (!userId) return;
    void fetchData();
    return startForegroundHealthSync(userId, autoSyncHealthData, fetchData);
  }, [userId, fetchData]);

  // Miroir BDD → Health Connect : tout ajout / modification / suppression de
  // repas (app, widget, autre appareil) est répercuté automatiquement.
  useEffect(() => {
    if (!userId) return;
    return startHealthConnectAutoSync(userId);
  }, [userId]);

  // ---- Widgets d'écran d'accueil : synchronisation des données partagées ----
  // Les couleurs envoyées aux widgets proviennent des tokens CSS de l'app
  // (source unique de vérité), y compris les personnalisations utilisateur.
  const [colorsVersion, setColorsVersion] = useState(0);
  useEffect(() => {
    const bump = () => setColorsVersion((v) => v + 1);
    window.addEventListener(COLORS_CHANGED_EVENT, bump);
    return () => window.removeEventListener(COLORS_CHANGED_EVENT, bump);
  }, []);

  useEffect(() => {
    const mode = document.documentElement.classList.contains("dark") ? "dark" : "light";
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const session = data.session;
      const token = session?.access_token;
      await syncWidgetData({
        user_id: userId,
        daily_summary: {
          calories_consumed: Math.round(todayTotals.calories),
          calories_target: Math.round(goals.calories),
          protein_consumed: Math.round(todayTotals.proteins),
          protein_target: Math.round(goals.proteins),
          carbs_consumed: Math.round(todayTotals.carbs),
          carbs_target: Math.round(goals.carbs),
          fat_consumed: Math.round(todayTotals.fats),
          fat_target: Math.round(goals.fats),
        },
        favorite_meals: favoriteMeals.slice(0, 6).map((m, i) => ({
          id: m.id,
          name: m.meal_name || "Repas",
          calories: Math.round(Number(m.total_calories) || 0),
          icon: guessMealIcon(m.meal_name, i),
        })),
        theme: resolveWidgetTheme(mode),
        auth: token
          ? {
              api_url: import.meta.env.VITE_SUPABASE_URL as string,
              anon_key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string,
              access_token: token,
              refresh_token: session?.refresh_token ?? undefined,
              expires_at: session?.expires_at ?? undefined,
            }
          : undefined,
      });
    })();
  }, [todayTotals, goals, favoriteMeals, colorsVersion, userId]);

  // ---- Widgets : deep links (caméra / galerie / quick log / dashboard) ----
  const [sharedMeal, setSharedMeal] = useState<string | null>(null);
  const closeSharedMeal = useCallback(() => setSharedMeal(null), []);
  const handleWidgetIntent = useCallback(async (intent: WidgetIntent) => {
    if (intent.type === "meal") { setSharedMeal(intent.raw); return; }
    if (intent.type === "mealFile") {
      try { setSharedMeal(await readMealFile(intent.uri)); }
      catch (e) { toast({ title: "Fichier non importé", description: (e as Error).message, variant: "destructive" }); }
      return;
    }
    if (intent.type === "dashboard") {
      setActiveTab("dashboard");
      return;
    }
    if (intent.type === "water") {
      setActiveTab("dashboard");
      const { error } = await supabase.from("water_logs").insert({
        user_id: userId,
        amount_ml: intent.amountMl,
      });
      if (error) toast({ title: "Eau non enregistrée", description: error.message, variant: "destructive" });
      else {
        window.dispatchEvent(new Event("nutriscan:water-updated"));
        toast({ title: "+250 ml 💧" });
      }
      return;
    }
    if (intent.type === "scan" || intent.type === "barcode") {
      setActiveTab("dashboard");
      // Laisse le temps à MealInput de se monter avant de déclencher l'input fichier.
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent("nutriscan:scan", {
          detail: { source: intent.type === "barcode" ? "barcode" : intent.source },
        }));
      }, 350);
      return;
    }
    if (intent.type === "quicklog") {
      try {
        const { data, error } = await supabase.functions.invoke("quick-log-favorite", {
          body: { favorite_meal_id: intent.mealId },
        });
        if (error) throw error;
        toast({ title: "Repas enregistré", description: data?.name || "Favori ajouté au journal." });
        await fetchData();
      } catch (e: any) {
        toast({ title: "Échec de l'enregistrement", description: e?.message, variant: "destructive" });
      }
    }
  }, [fetchData, userId]);

  useEffect(() => {
    void initWidgetDeepLinks();
    const pending = consumePendingIntent();
    if (pending) void handleWidgetIntent(pending);
    const listener = (e: Event) => {
      const intent = (e as CustomEvent).detail as WidgetIntent;
      consumePendingIntent();
      if (intent) void handleWidgetIntent(intent);
    };
    window.addEventListener(WIDGET_INTENT_EVENT, listener);
    return () => window.removeEventListener(WIDGET_INTENT_EVENT, listener);
  }, [handleWidgetIntent]);


  // ---- Bouton retour : remonte la pile de navigation interne ----
  useBackHandler(
    useCallback(() => {
      if (showDataSources) { setShowDataSources(false); return true; }
      if (showFavorites) { setShowFavorites(false); return true; }
      if (activeTab !== "dashboard") { setActiveTab("dashboard"); return true; }
      return false;
    }, [showDataSources, showFavorites, activeTab]),
  );

  useFeedbackReminderSync(userId, allMeals);

  const handleMealDeleted = useCallback((mealId: string) => {
    setTodayMeals((prev) => {
      const removed = prev.find((m) => m.id === mealId);
      if (removed) {
        setTodayTotals((tot) => ({
          calories: Math.max(0, tot.calories - Number(removed.total_calories || 0)),
          proteins: Math.max(0, tot.proteins - Number(removed.total_proteins || 0)),
          carbs: Math.max(0, tot.carbs - Number(removed.total_carbs || 0)),
          fats: Math.max(0, tot.fats - Number(removed.total_fats || 0)),
        }));
      }
      return prev.filter((m) => m.id !== mealId);
    });
    setAllMeals((prev) => prev.filter((m) => m.id !== mealId));
    setFavoriteMeals((prev) => prev.filter((m) => m.id !== mealId));
  }, []);
  
  const handleLogout = async () => {
    await supabase.auth.signOut();
  };

  // Objectifs micros (incluant les overrides du mode expert) sous forme d'objet
  // pour MealHistory / MealMicros (tooltips affichant `goal`).
  const microGoals = useMemo(() => {
    const base = getPersonalizedMicroGoals(userProfile) as any;
    const out: any = { ...base };
    for (const [k, ov] of Object.entries(microOverrides || {})) {
      if (ov && typeof (ov as any).goal === "number") out[k] = (ov as any).goal;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userProfile.gender, userProfile.age, userProfile.weight_kg, userProfile.activity_level, userProfile.isAthlete, userProfile.isSmoker, userProfile.isPregnant, userProfile.isMenopausal, microOverrides]);

  if (showDataSources) {
    return (
      <div className="min-h-screen bg-background pb-20">
        <header className="sticky top-0 z-10 glass-card px-4 py-3">
          <div className="flex items-center gap-2 max-w-lg mx-auto">
            <div className="w-8 h-8 rounded-lg nutri-gradient flex items-center justify-center">
              <Leaf className="w-4 h-4 text-primary-foreground" />
            </div>
            <h1 className="text-lg font-display font-bold nutri-gradient-text">NutriScan</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 mt-6">
          <DataSourcesSettings onBack={() => setShowDataSources(false)} />
        </main>
      </div>
    );
  }

  if (showProfile) {
    return <ProfilePage userId={userId} initialSubPage={profileStart} onBack={() => { setShowProfile(false); setProfileStart(undefined); fetchData(); }} />;
  }

  const remaining = {
    calories: Math.max(0, goals.calories - todayTotals.calories),
    proteins: Math.max(0, goals.proteins - todayTotals.proteins),
    carbs: Math.max(0, goals.carbs - todayTotals.carbs),
    fats: Math.max(0, goals.fats - todayTotals.fats),
  };

  const trendDiff = weekAvgCalories - goals.calories;
  const trendPercent = Math.abs(Math.round((trendDiff / goals.calories) * 100));
  
  const proteinPerKg = weight > 0 ? todayTotals.proteins / weight : 0;
    // Cible g/kg dynamique : dérivée de l'objectif protéines réel et du poids actuel
  const proteinPerKgMax = weight > 0 && goals.proteins > 0
    ? Math.round((goals.proteins / weight) * 10) / 10
    : proteinTargetPerKg;

  const showElectrolyteWarning = sportCalories >= 500 && (
    (todayMicros.sodium_mg || 0) < 1500 || (todayMicros.potassium_mg || 0) < 2000 || (todayMicros.magnesium_mg || 0) < 200
  );

  // Source unique de vérité : objectifs micros + flag is_limit (std + custom + overrides expert)
  const resolvedMicros = resolveMicroGoals(userProfile, customNutrients, microOverrides);
  const microsList = resolvedMicros.map((r) => ({
    name: r.label,
    value: todayMicros[r.key] || 0,
    unit: r.unit,
    info: r.isCustom ? getCustomMicroInfo(r.label, r.unit, r.goal, r.isLimit, r.description) : getMicroInfo(r.key, r.goal),
    goal: r.goal,
    isLimit: r.isLimit,
  }));

  // Radar uses SAME todayMicros as the bars to ensure alignment
  const radarMicrosList = microsList;

  return (
    <TooltipProvider>
    <UpdateDialog /><UpdateAvailableDialog />
    <WorkoutAutoClassification userId={userId} />
    {sharedMeal && <MealImportSheet userId={userId} raw={sharedMeal} onClose={closeSharedMeal} onSaved={fetchData} />}
    <MealFeedbackSheet userId={userId} meals={allMeals} />
    {showOnboarding && (
      <OnboardingFlow
        userId={userId}
        onComplete={async () => {
          setShowOnboarding(false);
          await loadAiAccess(userId);
          setAiReady(isAiConfigured());
        }}
      />
    )}
    <div className="min-h-screen bg-background pb-20">
      {/* Header */}
      <header className="sticky top-0 z-10 glass-card px-4 py-3">
        <div className="flex items-center justify-between max-w-lg mx-auto">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg nutri-gradient flex items-center justify-center">
              <Leaf className="w-4 h-4 text-primary-foreground" />
            </div>
            <h1 className="text-lg font-display font-bold nutri-gradient-text">NutriScan</h1>
          </div>
          <div className="flex items-center gap-1">
            {(activeTab === "dashboard" || activeTab === "evolution") && <Button variant={editingLayout ? "default" : "ghost"} size="icon" className={editingLayout ? "" : "text-muted-foreground/60 hover:text-foreground"} aria-label={editingLayout ? "Terminer la disposition" : "Modifier la disposition"} title={editingLayout ? "Terminer" : "Modifier la disposition"} aria-pressed={editingLayout} onClick={() => setEditingLayout(value => !value)}>{editingLayout ? <Check /> : <Pencil />}</Button>}
            <Button aria-label="Profil" variant="ghost" size="icon" className="relative" onClick={() => setShowProfile(true)}>
              <User className="w-5 h-5 text-muted-foreground" />
              {hasUpdate && (
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-red-500 ring-2 ring-background shadow-[0_0_8px_rgba(239,68,68,0.9)] animate-pulse" />              )}
            </Button>
            <button onClick={handleLogout} className="p-2 rounded-xl hover:bg-muted transition-colors">
              <LogOut className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-lg mx-auto px-4 space-y-6 mt-6">
        {activeTab === "dashboard" && (
          <>
            {/* Rappel : aucune IA fonctionnelle */}
            {!aiReady && (
              <button
                onClick={() => setShowProfile(true)}
                className="w-full flex items-center gap-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-left animate-fade-up"
              >
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <div className="flex-1">
                  <div className="font-semibold text-sm">Aucune IA configurée</div>
                  <div className="text-xs text-muted-foreground">
                    Ajoutez une clé API pour activer l'analyse de repas par IA.
                  </div>
                </div>
                <span className="text-xs font-semibold text-amber-500">Configurer</span>
              </button>
            )}

            {outdatedCatalogs.length > 0 && (
              <button
                onClick={() => setShowDataSources(true)}
                className="w-full flex items-center gap-3 bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 text-left animate-fade-up"
              >
                <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
                <div className="flex-1">
                  <div className="font-semibold text-sm">Mise à jour des catalogues disponible</div>
                  <div className="text-xs text-muted-foreground">
                    {formatOutdatedCatalogs(outdatedCatalogs)}
                  </div>
                </div>
                <span className="text-xs font-semibold text-amber-500">Consulter</span>
              </button>
            )}

            <CloudHybridPromoCard key={`cloud-hybrid-${userId}`} userId={userId} onOpenCatalogs={() => setShowDataSources(true)} />
            <WeighinReminder userId={userId} onGoToProfile={() => setShowProfile(true)} />
            {showElectrolyteWarning && (
              <section className="bg-secondary/10 border border-secondary/30 rounded-2xl p-4 animate-fade-up flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-secondary flex-shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-semibold text-secondary">Récupération</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Ton apport en électrolytes est faible par rapport à ton activité du jour ({sportCalories} kcal sport). Pense à bien t'hydrater et saler ton prochain repas.
                  </p>
                </div>
              </section>
            )}
            <WeeklyCheckinCard userId={userId} weightKg={weight} goals={userProfile.goals} onApplied={fetchData} targetFat={targetBodyFat} targetMuscle={targetMuscleMass} onSetTarget={() => { setProfileStart("identity"); setShowProfile(true); }} />
            <DashboardLayout key={userId} userId={userId} editing={editingLayout}>
            {dayRoutine?.enabled && <DashboardWidget id="cycling" title="Entraînement & cyclage">
            <section className="bg-card rounded-2xl p-4 shadow-card">
                <div className="space-y-2" aria-label="Cyclage aujourd’hui" aria-busy={savingDay}>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">Aujourd’hui · {format(new Date(), "dd/MM")}</span>
                    <span className="text-muted-foreground">{dayOverride ? "Ajustement ponctuel" : "Routine"}</span>
                  </div>
                  <div className="flex gap-2" role="group" aria-label="Type de journée">
                    {(["training", "rest"] as const).map(type => {
                      const selected = (dayOverride ?? (dayRoutine.trainingDays?.includes(getIsoDayIndex(new Date())) ? "training" : "rest")) === type;
                      return <Button key={type} className="flex-1" size="sm" variant={selected ? "default" : "outline"} aria-pressed={selected} disabled={savingDay || !dayReady} onClick={() => void changeDayType(type)}>{type === "training" ? "Entraînement" : "Repos"}</Button>;
                    })}
                    {dayOverride && <Button size="icon" variant="ghost" title="Revenir à la routine" aria-label="Revenir à la routine" disabled={savingDay} onClick={() => void changeDayType(null)}><ArrowUpDown /></Button>}
                  </div>
                  <details className="group">
                  <summary className="list-none cursor-pointer flex items-center justify-between text-[11px] text-muted-foreground">Semaine d’entraînement<ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-2 pt-2">
                  <div className="grid grid-cols-7 gap-1" role="group" aria-label="Semaine d’entraînement">
                    {buildWeekStrip(dayRoutine, new Date(), weekOverrides).map(d => (
                      <button key={d.date} type="button" disabled={d.isPast || savingDay || !dayReady}
                        onClick={() => void changeDayType(nextDayChoice(d), d.date)}
                        aria-label={`${["Lundi","Mardi","Mercredi","Jeudi","Vendredi","Samedi","Dimanche"][d.isoIndex]} : ${d.effective === "training" ? "Entraînement" : "Repos"}${d.override ? " (ajusté)" : ""}`}
                        className={`rounded-lg py-1.5 text-[11px] font-medium border transition-colors disabled:opacity-50 ${d.effective === "training" ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-border"} ${d.isToday ? "ring-2 ring-ring ring-offset-1 ring-offset-background" : ""} ${d.override ? "border-dashed border-foreground/60" : ""}`}>
                        <div>{["L","M","M","J","V","S","D"][d.isoIndex]}</div>
                        <div className="text-[10px]">{d.effective === "training" ? "🏋" : "·"}</div>
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Touchez un jour à venir pour inverser ; bord pointillé = ajusté (re-touchez pour revenir à la routine).</p>
                  </div>
                  </details>
                  {unplannedSession && (
                    <div className="rounded-xl border border-primary/40 bg-primary/10 p-3 space-y-2" role="status">
                      <p className="text-xs font-medium">Séance détectée à {format(unplannedSession, "HH:mm")}. Passer la journée en Entraînement ?</p>
                      <div className="flex gap-2">
                        <Button size="sm" className="flex-1" disabled={savingDay} onClick={() => void changeDayType("training")}>Oui, Entraînement</Button>
                        <Button size="sm" variant="outline" className="flex-1" onClick={dismissUnplanned}>Garder Repos</Button>
                      </div>
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground">Cible : {goals.calories} kcal · {goals.carbs} g de glucides</p>
                </div>
            </section>
            </DashboardWidget>}
            <DashboardWidget id="summary" title="Bilan du jour">
            {/* Remaining focus card */}
            <section className="bg-card rounded-2xl p-5 shadow-card animate-fade-up">
              <div className="flex items-center justify-center mb-4">
                  <CircularProgress
                    value={todayTotals.calories}
                    max={goals.calories}
                    size={140}
                    strokeWidth={10}
                    color="hsl(var(--primary))"
                    label=""
                     unit=""
                   >
                     <span className={`text-2xl font-display font-bold leading-none ${todayTotals.calories > goals.calories ? "text-destructive" : "text-foreground"}`}>
                       {todayTotals.calories > goals.calories ? `+${Math.round(todayTotals.calories - goals.calories)}` : Math.round(remaining.calories)}
                     </span>
                     <span className="text-[10px] text-muted-foreground">kcal {todayTotals.calories > goals.calories ? "en surplus" : "restantes"}</span>
                     <span className="text-[10px] text-muted-foreground/60 mt-0.5">
                       {Math.round(todayTotals.calories)} consommées
                     </span>
                   </CircularProgress>
              </div>

              {/* Three macro gauges, with both protein measures together */}
              <div className="grid grid-cols-3 gap-2 mb-4">
                {[
                  { label: "Protéines", value: todayTotals.proteins, max: goals.proteins, color: MACRO_COLORS.protein },
                  { label: "Glucides", value: todayTotals.carbs, max: goals.carbs, color: MACRO_COLORS.carb },
                  { label: "Lipides", value: todayTotals.fats, max: goals.fats, color: MACRO_COLORS.fat },
                ].map((m) => {
                  const isProtein = m.label === "Protéines";
                  const sportIcon = SPORT_EMOJIS[sportPreset] || "💪";

                  return (
                    <div
                      key={m.label}
                      className={`flex flex-col items-center gap-1 min-w-0 ${isProtein ? "cursor-pointer select-none" : ""}`}
                      onClick={isProtein ? () => setShowProteinPerKg(v => {
                        localStorage.setItem("nutriscan:protein-per-kg", v ? "0" : "1");
                        return !v;
                      }) : undefined}
                    >
                      <CircularProgress value={m.value} max={m.max} size={64} strokeWidth={5} color={m.color} label="" unit="">
                        {/* L'icône de sport apparaît au centre uniquement en mode g/kg */}
                        {isProtein && showProteinPerKg && (
                          <span className="text-base select-none leading-none animate-in fade-in zoom-in-75 duration-200">
                            {sportIcon}
                          </span>
                        )}
                      </CircularProgress>

                      {/* Valeur principale */}
                      <span className="text-xs font-semibold tabular-nums text-center">
                        {isProtein && showProteinPerKg
                          ? `${proteinPerKg.toFixed(1)}/${proteinPerKgMax.toFixed(1)} g/kg`
                          : `${Math.round(m.value)}/${Math.round(m.max)} g`}
                      </span>

                      {/* Valeur secondaire : surplus ou unité alternative */}
                      {m.value > m.max ? (
                        <span className="text-[10px] font-semibold text-destructive">+{Math.round(m.value - m.max)}g</span>
                      ) : isProtein ? (
                        <span className="text-[10px] text-muted-foreground/80 tabular-nums">
                          {showProteinPerKg
                            ? `${Math.round(m.value)}/${Math.round(m.max)} g`
                            : `${sportIcon} ${proteinPerKg.toFixed(1)}/${proteinPerKgMax.toFixed(1)} g/kg`}
                        </span>
                      ) : null}

                      <span className="text-[10px] text-muted-foreground">{m.label}</span>
                    </div>
                  );
                })}
              </div>


              <div className="space-y-3 border-t border-border py-3">
                <QualityBadge {...dailyQuality} />
                <details className="group">
                  <summary className="list-none cursor-pointer flex items-center justify-between text-xs text-muted-foreground">Détails qualité et objectifs<ChevronDown className="w-3.5 h-3.5 transition-transform group-open:rotate-180" /></summary>
                  <div className="space-y-3 pt-2">
                <QualityFractions input={dailyQualityInput} />
                <QualityTargets preset={sportPreset} weightKg={weight} calories={goals.calories} totals={todayTotals} nutrients={dailyQualityInput.nutrients_std} />
                  </div>
                </details>
              </div>
              {/* Sport info */}
              {sportCalories > 0 && (
                <div className="flex items-center justify-center mb-3">
                  <span className="text-xs bg-accent px-2.5 py-1 rounded-lg font-semibold">
                    🔥 +{sportCalories} kcal sport (lissé)
                  </span>
                </div>
              )}

              {/* Motivational message */}
              <div className="bg-accent rounded-xl p-3 text-center">
                <p className="text-sm">
                  {remaining.calories > 0 ? (
                    <>Il te reste <strong className="text-primary">{Math.round(remaining.proteins)}g de protéines</strong> et <strong className="text-primary">{Math.round(remaining.calories)} kcal</strong> pour ton objectif</>
                  ) : (
                    <span className="text-primary font-semibold">🎯 Objectif atteint !</span>
                  )}
                </p>
              </div>

              {weekAvgCalories > 0 && (
                <div className="flex items-center justify-center gap-2 mt-3 text-xs text-muted-foreground">
                  {trendDiff > 50 ? (
                    <><TrendingUp className="w-3.5 h-3.5 text-destructive" /><span>Moyenne sem. : +{trendPercent}% au-dessus</span></>
                  ) : trendDiff < -50 ? (
                    <><TrendingDown className="w-3.5 h-3.5 text-primary" /><span>Moyenne sem. : -{trendPercent}% en dessous</span></>
                  ) : (
                    <><Minus className="w-3.5 h-3.5 text-primary" /><span>Moyenne sem. : dans l'objectif ✓</span></>
                  )}
                </div>
              )}
            </section>

            </DashboardWidget>
            <DashboardWidget id="input" title="Ajouter un repas">
            {/* Meal input */}
            <section className="animate-fade-up" style={{ animationDelay: "25ms" }}>
              <MealInput userId={userId} onMealSaved={fetchData} prefillRecipe={pendingRecipe} onPrefillConsumed={() => setPendingRecipe(null)} dailyGoals={goals} todayConsumed={todayTotals} />
            </section>
            </DashboardWidget>

            {weeklyCalorieTarget > 0 && (
              <DashboardWidget id="budget" title="Budget hebdomadaire">
              <section className="bg-card rounded-2xl p-4 shadow-card animate-fade-up" style={{ animationDelay: "50ms" }}>
                {(() => {
                  const weeklyTarget = weeklyCalorieTarget;
                  const budgetDelta = weekTotalCalories - weeklyTarget;
                  const absDiff = Math.abs(budgetDelta);
                  const pct = weeklyTarget > 0 ? weekTotalCalories / weeklyTarget : 0;
                  const markers = weeklyBudgetMarkers(mealTargetSettings, goals, todayMeals, weeklyElapsedTarget, mealTargetNow);
                  const expectedPct = markers.now / weeklyTarget;
                  const endOfDayPct = markers.endOfDay / weeklyTarget;
                  const isBalanced = absDiff < 1;
                  const isSurplus = budgetDelta > 0 && !isBalanced;
                  const isRemaining = budgetDelta < 0 && !isBalanced;

                  return (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-1 mb-2">
                        <h3 className="font-display font-semibold text-sm">Budget Hebdo</h3>
                        <span className="text-xs text-muted-foreground">
                          Lun→Dim · J{weekDaysElapsed}/7
                        </span>
                      </div>

                      {/* Progress bar */}
                      <div className="relative h-3 bg-muted rounded-full overflow-hidden mb-2">
                        <div
                          className="absolute top-0 h-full border-l-2 border-dashed border-foreground/30 z-10 -translate-x-full"
                          style={{ left: `${Math.min(endOfDayPct * 100, 100)}%` }}
                          title={`Fin de journée : ${Math.round(markers.endOfDay).toLocaleString()} kcal`}
                        />
                        <div
                          className="absolute top-0 h-full w-0.5 bg-foreground z-20 -translate-x-full"
                          style={{ left: `${Math.min(expectedPct * 100, 100)}%` }}
                          title={`À cette heure : ${Math.round(markers.now).toLocaleString()} kcal`}
                        />
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            isSurplus ? "bg-destructive" : "bg-primary"
                          }`}
                          style={{ width: `${Math.min(pct * 100, 100)}%` }}
                        />
                      </div>

                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-muted-foreground mb-2">
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 w-0.5 bg-foreground" />À cette heure · {Math.round(markers.now).toLocaleString()} kcal</span>
                        <span className="inline-flex items-center gap-1"><span className="h-2.5 border-l-2 border-dashed border-foreground/30" />Fin de journée · {Math.round(markers.endOfDay).toLocaleString()} kcal</span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
                        <span className="text-muted-foreground">
                          {Math.round(weekTotalCalories).toLocaleString()} / {Math.round(weeklyTarget).toLocaleString()} kcal ({Math.round(pct * 100)}%)
                        </span>
                        <span className={`font-bold ${
                          isSurplus ? "text-destructive" : "text-primary"
                        }`}>
                          {isSurplus ? (
                            <>▲ Surplus +{Math.round(absDiff)} kcal</>
                          ) : isRemaining ? (
                            <>Restant {Math.round(absDiff)} kcal</>
                          ) : (
                            <>✓ Dans l'objectif</>
                          )}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </section>
              </DashboardWidget>
            )}

            {getHealthConnectPreferences().sync_sleep && <DashboardWidget id="sleep" title="Sommeil"><SleepCard userId={userId} /></DashboardWidget>}

            <DashboardWidget id="water" title="Hydratation">
            {/* Water tracker */}
            <section className="animate-fade-up" style={{ animationDelay: "50ms" }}>
              <WaterTracker userId={userId} goal={waterGoal} sportCalories={sportCalories} />
            </section>
            </DashboardWidget>

            {/* Today's meals */}
            {(todayMeals.some((m) => (m as any).source !== "intake") || mealTargetSettings.enabled || editingLayout) && (
              <DashboardWidget id="today" title="Repas du jour" editAction={<Button variant="ghost" size="icon" className="text-muted-foreground/60" aria-label="Régler la répartition par repas" title="Répartition par repas" onClick={() => setShowMealTargetSettings(true)}><Settings className="h-4 w-4" /></Button>}>
              <section className="animate-fade-up" style={{ animationDelay: "150ms" }}>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="font-display font-semibold text-base">Repas du jour</h2>
                </div>
                <MealHistory sportPreset={sportPreset} hideIntakes meals={todayMeals} userId={userId} onSelect={() => {}} onRefresh={fetchData} onDeleteMeal={handleMealDeleted} microGoals={microGoals} customDefs={customNutrients} mealTargets={{ settings: mealTargetSettings, goals, now: mealTargetNow }} />
              </section>
              </DashboardWidget>
            )}

            <DashboardWidget id="intakes" title="Compléments du jour"><PillboxCard userId={userId} meals={allMeals} onRefresh={fetchData} onRemoved={handleMealDeleted} /></DashboardWidget>

            <DashboardWidget id="health" title="Détails santé">
            {/* Health details */}
            <section className="animate-fade-up" style={{ animationDelay: "175ms" }}>
              <HealthDetails micros={microsList} radarMicros={radarMicrosList} />
            </section>
            </DashboardWidget>

            {/* Favorites */}
            {favoriteMeals.length > 0 && (
              <DashboardWidget id="favorites" title="Favoris">
              <section className="animate-fade-up" style={{ animationDelay: "200ms" }}>
                <div className="flex items-center justify-between w-full mb-3 gap-2">
                  <button onClick={() => setShowFavorites(!showFavorites)} className="flex items-center justify-between flex-1">
                    <h2 className="font-display font-semibold text-base flex items-center gap-1.5">
                      <Heart className="w-4 h-4 fill-destructive text-destructive" /> Favoris
                    </h2>
                    <ChevronDown className={`w-4 h-4 text-muted-foreground transition-transform ${showFavorites ? "rotate-180" : ""}`} />
                  </button>
                  {showFavorites && favoriteMeals.length > 1 && (
                    <button
                      onClick={() => setReorderFavorites((v) => !v)}
                      className="flex items-center gap-1 text-xs px-2 py-1 rounded-lg border border-border text-muted-foreground hover:bg-accent"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" /> {reorderFavorites ? "Terminé" : "Réorganiser"}
                    </button>
                  )}
                </div>
                {showFavorites && reorderFavorites && (
                  <div className="space-y-1.5">
                    <p className="text-xs text-muted-foreground mb-1">Les 6 premiers s'affichent dans le widget.</p>
                    {favoriteMeals.map((m, i) => (
                      <div key={m.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 bg-card ${i < 6 ? "border-primary/40" : "border-border"}`}>
                        <span className="text-xs text-muted-foreground w-5">{i + 1}</span>
                        <span className="flex-1 text-sm truncate">{m.meal_name || "Repas"}</span>
                        <span className="text-xs text-muted-foreground">{Math.round(Number(m.total_calories) || 0)} kcal</span>
                        <button aria-label="Monter" disabled={i === 0} onClick={() => moveFavorite(i, -1)} className="p-1.5 rounded-lg hover:bg-accent disabled:opacity-30">
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button aria-label="Descendre" disabled={i === favoriteMeals.length - 1} onClick={() => moveFavorite(i, 1)} className="p-1.5 rounded-lg hover:bg-accent disabled:opacity-30">
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {showFavorites && !reorderFavorites && (
                  <MealHistory sportPreset={sportPreset} meals={favoriteMeals} userId={userId} onSelect={() => {}} onRefresh={fetchData} onDeleteMeal={handleMealDeleted} microGoals={microGoals} customDefs={customNutrients} />
                )}
              </section>
              </DashboardWidget>
            )}

            <DashboardWidget id="history" title="Jours précédents">
            {/* All history — today's meals are shown in "Repas du jour" above, so exclude them here to avoid redundancy */}
            <section className="animate-fade-up" style={{ animationDelay: "250ms" }}>
              <details className="group">
              <summary className="list-none cursor-pointer flex items-center justify-between font-display font-semibold text-base mb-3">Jours précédents<ChevronDown className="w-4 h-4 transition-transform group-open:rotate-180" /></summary>
              <MealHistory sportPreset={sportPreset} meals={allMeals.filter((m) => !isToday(new Date(m.timestamp)))} userId={userId} onSelect={() => {}} onRefresh={fetchData} onDeleteMeal={handleMealDeleted} microGoals={microGoals} customDefs={customNutrients} groupByPeriod searchable />
              </details>
            </section>
            </DashboardWidget>
            </DashboardLayout>
          </>
        )}

        {activeTab === "coach" && (
          <CoachPage
            userId={userId}
            context={{
              goals,
              consumed: todayTotals,
              sportCalories,
              weight,
              targetWeight,
              phase: (userProfile as any)?.mass_gain_phase ?? null,
              userProfile,
            }}
            onExportRecipe={(recipe) => {
              setPendingRecipe(recipe);
              setActiveTab("dashboard");
            }}
          />
        )}

        {activeTab === "evolution" && (
          <EvolutionPage userId={userId} calorieGoal={goals.calories} proteinGoal={goals.proteins} carbsGoal={goals.carbs} fatsGoal={goals.fats} targetWeight={targetWeight} targetBodyFat={targetBodyFat} targetMuscleMass={targetMuscleMass} userProfile={userProfile} customNutrients={customNutrients} microOverrides={microOverrides} customCharts={customCharts} onCustomChartsChange={setCustomCharts} editingLayout={editingLayout} />
        )}

        {activeTab === "library" && (
          <NutriLibrary userId={userId} />
        )}
          <footer className="mt-8 pb-6 text-center">
          {/* Footer de debug avec horodatage automatique */}
          <BuildInfo />
          </footer>  
      </main>

      <BottomNav active={activeTab} onChange={setActiveTab} />
      <Dialog open={showMealTargetSettings} onOpenChange={setShowMealTargetSettings}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto">
          <DialogHeader><DialogTitle>Répartition par repas</DialogTitle></DialogHeader>
          <MealTargetsSettings userId={userId} />
        </DialogContent>
      </Dialog>
    </div>
    </TooltipProvider>
  );
};

export default Dashboard;
