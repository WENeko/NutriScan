import { App } from "@capacitor/app";

export const HEALTH_SYNC_INTERVAL_MS = 60_000;

const imports = new Map<string, { started: number; running: boolean }>();
/** Shared by extended imports and foreground imports; never overlap writes. */
/** Shared by extended imports and foreground imports; never overlap writes. */
export async function runHealthImport<T>(
  userId: string,
  task: () => Promise<T>,
  options?: { force?: boolean }
): Promise<T> {
  const previous = imports.get(userId);
  if (previous?.running) {
    throw new Error("Une synchronisation est déjà en cours d’exécution. Veuillez patienter.");
  }
  if (!options?.force && previous && Date.now() - previous.started < HEALTH_SYNC_INTERVAL_MS) {
    throw new Error("Une synchronisation vient de se terminer. Réessayez dans un instant.");
  }
  const state = { started: Date.now(), running: true };
  imports.set(userId, state);
  try {
    return await task();
  } finally {
    state.running = false;
  }
}

/** Per-user single flight and start-time throttle, shared across dashboard mounts. */
export function createThrottledHealthSync(sync: (userId: string) => Promise<void>, now = Date.now) {
  const states = new Map<string, { started: number; running?: Promise<void> }>();
  return (userId: string): Promise<void> => {
    if (!userId) return Promise.resolve();
    const previous = states.get(userId);
    if (previous?.running) return previous.running;
    if (previous && now() - previous.started < HEALTH_SYNC_INTERVAL_MS) return Promise.resolve();
    const state: { started: number; running?: Promise<void> } = { started: now() };
    states.set(userId, state);
    state.running = Promise.resolve().then(() => sync(userId)).finally(() => { state.running = undefined; });
    return state.running;
  };
}

/** Refresh after import (including throttled imports), not before it finishes. */
export function startForegroundHealthSync(
  userId: string,
  sync: (userId: string) => Promise<void>,
  refresh: () => Promise<void>,
  registerResume = (callback: () => void) => App.addListener("resume", callback),
) {
  let disposed = false;
  let running: Promise<void> | undefined;
  const run = () => {
    if (disposed) return;
    // 1. Rafraîchissement immédiat de l'écran et déclenchement du pull des repas du widget
    void refresh();
    if (running) return;
    // 2. Synchronisation Santé Connect en tâche de fond sans bloquer l'interface
    running = (async () => {
      try { await sync(userId); }
      catch (error) { console.warn("[health] foreground import failed", error); }
      if (!disposed) {
        await refresh();
        window.dispatchEvent(new Event("nutriscan:health-refreshed"));
      }
    })().catch((error) => console.warn("[health] foreground refresh failed", error))
      .finally(() => { running = undefined; });
  };
  const visible = () => { if (document.visibilityState === "visible") run(); };
  document.addEventListener("visibilitychange", visible);
  const handle = registerResume(run);
  run();
  return () => {
    disposed = true;
    document.removeEventListener("visibilitychange", visible);
    void handle.then((listener) => listener.remove()).catch(() => {});
  };
}
