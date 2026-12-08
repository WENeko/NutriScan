import React, { useCallback, useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { LocalNotifications } from "@capacitor/local-notifications";
import { REMINDERS_CHANGED, testWeighinNotification } from "@/services/weighinNotifications";
import { ShieldCheck, Camera as CameraIcon, Images, HeartPulse, Bell, RefreshCw, ExternalLink, Utensils } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  isNutritionWriterAvailable,
  hasNutritionWritePermission,
  requestNutritionWritePermission,
  isNutritionSyncEnabled,
  setNutritionSyncEnabled,
} from "@/services/nutritionWriter";
import { Button } from "@/components/ui/button";
import { cleanResyncNutrition } from "@/services/healthConnectReconciler";
import { checkHealthPermissions, requestHealthPermissions } from "@/services/health-connect";
import { useToast } from "@/hooks/use-toast";

type Status = "granted" | "denied" | "unknown" | "unavailable" | "prompt";

interface PermItem {
  id: string;
  icon: any;
  label: string;
  desc: string;
  status: Status;
  request?: () => Promise<void>;
}

const STATUS_META: Record<Status, { label: string; className: string }> = {
  granted: { label: "Accordée", className: "bg-primary/15 text-primary" },
  denied: { label: "Refusée", className: "bg-destructive/15 text-destructive" },
  prompt: { label: "À autoriser", className: "bg-muted text-muted-foreground" },
  unknown: { label: "À vérifier", className: "bg-muted text-muted-foreground" },
  unavailable: { label: "Web / indisponible", className: "bg-muted text-muted-foreground" },
};

/** Plugin natif (Android) : réglages système + autorisation de notifications. */
type AppSettingsPluginType = {
  openAppSettings(): Promise<void>;
  openNotificationSettings(): Promise<void>;
};

async function getAppSettingsPlugin(): Promise<AppSettingsPluginType> {
  const { registerPlugin } = await import("@capacitor/core");
  return registerPlugin<AppSettingsPluginType>("AppSettings");
}

/** Menu des autorisations de l'application (Profil → Réglages). */
const AppPermissionsSettings: React.FC = () => {
  const { toast } = useToast();
  const isNative = Capacitor.isNativePlatform();
  const [camera, setCamera] = useState<Status>(isNative ? "unknown" : "unavailable");
  const [photos, setPhotos] = useState<Status>(isNative ? "unknown" : "unavailable");
  const [health, setHealth] = useState<Status>(isNative ? "unknown" : "unavailable");
  const [notifications, setNotifications] = useState<Status>("prompt");
  const [exactAlarm, setExactAlarm] = useState(false);
  const [testing, setTesting] = useState(false);
  const [nutriWrite, setNutriWrite] = useState<Status>(isNative ? "unknown" : "unavailable");
  const [nutriSync, setNutriSync] = useState<boolean>(isNutritionSyncEnabled());
  const [loading, setLoading] = useState(false);
  const [cleaning, setCleaning] = useState(false);

  const cleanDuplicates = async () => {
    if (!window.confirm("Supprimer les repas NutriScan de Santé Connect (12 derniers mois) puis les renvoyer depuis l'application ?")) return;
    setCleaning(true);
    try {
      await cleanResyncNutrition(365);
      toast({ title: "Doublons supprimés", description: "Les repas ont été renvoyés une seule fois." });
    } catch (e) {
      toast({ title: "Nettoyage impossible", description: (e as Error)?.message, variant: "destructive" });
    } finally {
      setCleaning(false);
    }
  };


  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      if (isNative) {
        try {
          const { Camera } = await import("@capacitor/camera");
          const res = await Camera.checkPermissions();
          setCamera(res.camera === "granted" ? "granted" : res.camera === "denied" ? "denied" : "unknown");
          setPhotos(res.photos === "granted" ? "granted" : res.photos === "denied" ? "denied" : "unknown");
        } catch {
          setCamera("unknown");
          setPhotos("unknown");
        }
        try {
          setHealth((await checkHealthPermissions()) ? "granted" : "denied");
        } catch {
          setHealth("unknown");
        }
        try {
          if (!(await isNutritionWriterAvailable())) setNutriWrite("unavailable");
          else setNutriWrite((await hasNutritionWritePermission()) ? "granted" : "denied");
        } catch {
          setNutriWrite("unknown");
        }
      }
      if (isNative) {
        try {
          const res = await LocalNotifications.checkPermissions();
          setNotifications(res.display === "granted" ? "granted" : res.display === "denied" ? "denied" : "prompt");
          if (Capacitor.getPlatform() === "android") {
            setExactAlarm((await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted");
          }
        } catch {
          setNotifications("unavailable");
        }
      } else {
        // Browser permission does not enable Android's scheduled reminders.
        setNotifications("unavailable");
      }
    } finally {
      setLoading(false);
    }
  }, [isNative]);

  useEffect(() => {
    void refresh();
    const visible = () => { if (document.visibilityState === "visible") void refresh(); };
    document.addEventListener("visibilitychange", visible);
    const listener = isNative ? App.addListener("appStateChange", state => { if (state.isActive) void refresh(); }) : null;
    return () => {
      document.removeEventListener("visibilitychange", visible);
      void listener?.then(handle => handle.remove());
    };
  }, [refresh, isNative]);

  const requestCamera = async () => {
    try {
      const { Camera } = await import("@capacitor/camera");
      const res = await Camera.requestPermissions({ permissions: ["camera", "photos"] });
      setCamera(res.camera === "granted" ? "granted" : "denied");
      setPhotos(res.photos === "granted" ? "granted" : "denied");
    } catch (e: any) {
      toast({ title: "Autorisation caméra indisponible", description: e?.message, variant: "destructive" });
    }
  };

  const requestHealth = async () => {
    try {
      const ok = await requestHealthPermissions();
      setHealth(ok ? "granted" : "denied");
      if (!ok) toast({ title: "Autorisations Santé refusées", variant: "destructive" });
    } catch (e: any) {
      toast({ title: "Santé Connect indisponible", description: e?.message, variant: "destructive" });
    }
  };

  const requestNutritionWrite = async () => {
    try {
      const ok = await requestNutritionWritePermission();
      setNutriWrite(ok ? "granted" : "denied");
      if (ok) {
        setNutritionSyncEnabled(true);
        setNutriSync(true);
        toast({ title: "Écriture nutrition activée", description: "Tes repas seront envoyés vers Santé Connect." });
      } else {
        toast({ title: "Autorisation d'écriture refusée", variant: "destructive" });
      }
    } catch (e: any) {
      toast({ title: "Santé Connect indisponible", description: e?.message, variant: "destructive" });
    }
  };

  const toggleNutriSync = async (next: boolean) => {
    if (next && nutriWrite !== "granted") {
      await requestNutritionWrite();
      return;
    }
    setNutritionSyncEnabled(next);
    setNutriSync(next);
  };

  const requestNotifications = async () => {
    try {
      const res = await LocalNotifications.requestPermissions();
      if (res.display === "denied") {
        await (await getAppSettingsPlugin()).openNotificationSettings();
      }
      await refresh();
      window.dispatchEvent(new Event(REMINDERS_CHANGED));
    } catch (e) {
      toast({ title: "Notifications indisponibles", description: (e as Error).message, variant: "destructive" });
    }
  };

  const testNotification = async () => {
    setTesting(true);
    try {
      await testWeighinNotification();
      toast({ title: "Test lancé", description: "La notification arrivera dans quelques secondes. Vous pouvez verrouiller l’écran." });
    } catch (e) {
      toast({ title: "Test impossible", description: (e as Error).message, variant: "destructive" });
    } finally { setTesting(false); }
  };

  const allowExactAlarms = async () => {
    try {
      await LocalNotifications.changeExactNotificationSetting();
      await refresh();
      window.dispatchEvent(new Event(REMINDERS_CHANGED));
    } catch (e) {
      toast({ title: "Réglage indisponible", description: (e as Error).message, variant: "destructive" });
    }
  };

  const items: PermItem[] = [
    { id: "camera", icon: CameraIcon, label: "Caméra", desc: "Photographier un repas pour l'analyse IA", status: camera, request: isNative ? requestCamera : undefined },
    { id: "photos", icon: Images, label: "Photos / Galerie", desc: "Choisir une photo existante à analyser", status: photos, request: isNative ? requestCamera : undefined },
    { id: "health", icon: HeartPulse, label: "Santé Connect", desc: "Poids, masse grasse, calories sportives, pas", status: health, request: isNative ? requestHealth : undefined },
    { id: "notifications", icon: Bell, label: "Notifications", desc: isNative ? "Rappels de pesée sur le téléphone" : "Rappels planifiés disponibles dans l’application Android", status: notifications, request: isNative ? requestNotifications : undefined },
  ];

  const openSystemSettings = async () => {
    if (!isNative) {
      toast({ title: "Disponible sur mobile", description: "Ouvre les réglages du système depuis l'app installée." });
      return;
    }
    try {
      // Plugin natif : ACTION_APPLICATION_DETAILS_SETTINGS (package:com.nutriscan.app)
      const { registerPlugin } = await import("@capacitor/core");
      const AppSettings = registerPlugin<{ openAppSettings(): Promise<void> }>("AppSettings");
      await AppSettings.openAppSettings();
    } catch {
      toast({
        title: "Réglages système indisponibles",
        description: "Android : Paramètres → Applications → NutriScan → Autorisations.",
      });
    }
  };

  return (
    <section className="bg-card rounded-2xl p-5 shadow-card animate-fade-up" style={{ animationDelay: "45ms" }}>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-primary" />
          <h2 className="font-display font-semibold text-base">Autorisations de l'app</h2>
        </div>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={refresh} disabled={loading} aria-label="Rafraîchir les autorisations">
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>
      <p className="text-xs text-muted-foreground mb-4">
        Vérifie et accorde les autorisations nécessaires au scan, à la synchronisation santé et aux rappels.
      </p>

      <div className="space-y-2">
        {items.map((item) => {
          const meta = STATUS_META[item.status];
          return (
            <div key={item.id} className="flex items-center gap-3 p-3 rounded-xl bg-muted/50">
              <item.icon className="w-4 h-4 text-primary shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{item.label}</p>
                <p className="text-[11px] text-muted-foreground truncate">{item.desc}</p>
              </div>
              <span className={`text-[10px] font-semibold px-2 py-1 rounded-full whitespace-nowrap ${meta.className}`}>
                {meta.label}
              </span>
              {item.request && item.status !== "granted" && item.status !== "unavailable" && (
                <Button size="sm" variant="outline" className="h-8 text-xs" onClick={() => void item.request?.()}>
                  Autoriser
                </Button>
              )}
            </div>
          );
        })}
      </div>

      {Capacitor.getPlatform() === "android" && (
        <div className="mt-3 space-y-2">
          <Button variant="outline" className="w-full rounded-xl" disabled={notifications !== "granted" || testing} onClick={() => void testNotification()}>
            <Bell className="w-4 h-4 mr-2" />Tester la notification
          </Button>
          <p className="text-xs text-muted-foreground">
            {exactAlarm ? "Horaires précis autorisés." : "Sans alarmes précises, Android peut retarder les rappels en veille."}
          </p>
          {!exactAlarm && <Button variant="outline" className="w-full rounded-xl" onClick={() => void allowExactAlarms()}>Autoriser les horaires précis</Button>}
        </div>
      )}

      <div className="flex items-center gap-3 p-3 mt-2 rounded-xl bg-muted/50">
        <Utensils className="w-4 h-4 text-primary shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold truncate">Écrire la nutrition dans Santé Connect</p>
          <p className="text-[11px] text-muted-foreground">
            Envoie calories, macros et micronutriments de chaque repas ({STATUS_META[nutriWrite].label})
          </p>
        </div>
        <Switch
          checked={nutriSync && nutriWrite === "granted"}
          onCheckedChange={(v) => void toggleNutriSync(v)}
          disabled={!isNative}
          aria-label="Activer l'écriture nutrition dans Santé Connect"
        />
      </div>

      {isNative && nutriSync && nutriWrite === "granted" && (
        <Button variant="outline" className="w-full mt-2 rounded-xl" onClick={() => void cleanDuplicates()} disabled={cleaning}>
          <RefreshCw className={`w-4 h-4 mr-2 ${cleaning ? "animate-spin" : ""}`} />
          {cleaning ? "Nettoyage en cours…" : "Nettoyer les doublons Santé Connect"}
        </Button>
      )}

      <Button variant="outline" className="w-full mt-4 rounded-xl" onClick={openSystemSettings}>
        <ExternalLink className="w-4 h-4 mr-2" />
        Ouvrir les réglages système
      </Button>
    </section>
  );
};

export default AppPermissionsSettings;
