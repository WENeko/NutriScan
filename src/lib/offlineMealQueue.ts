import type { CaptureScale } from "@/services/hybrid/captureScale";
import type { WorkoutContext } from "@/utils/metabolic-quality";

export interface QueuedMeal {
  id: string;
  userId: string;
  timestamp: string;
  createdAt: number;
  text?: string;
  file?: Blob;
  fileName?: string;
  lastModified?: number;
  scale: CaptureScale | null;
  workoutContext: WorkoutContext;
  contextChosen: boolean;
}

export function mealsForUser(rows: QueuedMeal[], userId: string): QueuedMeal[] {
  return rows.filter(row => row.userId === userId).sort((a, b) => a.createdAt - b.createdAt);
}

async function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("nutriscan-offline-meals", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("meals", { keyPath: "id" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function transaction<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("meals", mode);
    const request = action(tx.objectStore("meals"));
    tx.oncomplete = () => { db.close(); resolve(request.result); };
    tx.onabort = () => { db.close(); reject(tx.error ?? request.error); };
    tx.onerror = () => { db.close(); reject(tx.error ?? request.error); };
  });
}

export async function listQueuedMeals(userId: string): Promise<QueuedMeal[]> {
  return mealsForUser(await transaction<QueuedMeal[]>("readonly", store => store.getAll()), userId);
}

export async function enqueueMeal(meal: Omit<QueuedMeal, "id" | "createdAt">): Promise<void> {
  const row: QueuedMeal = { ...meal, id: crypto.randomUUID(), createdAt: Date.now() };
  await transaction("readwrite", store => store.add(row));
}

export async function removeQueuedMeal(userId: string, id: string): Promise<void> {
  // Read and delete in the same transaction, never accept another account's identity.
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("meals", "readwrite");
    const store = tx.objectStore("meals");
    const request = store.get(id);
    request.onsuccess = () => { if (request.result?.userId === userId) store.delete(id); };
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onabort = () => { db.close(); reject(tx.error); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}