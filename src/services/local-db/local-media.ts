import { Filesystem, Directory } from "@capacitor/filesystem";
import { Capacitor } from "@capacitor/core";
import { localDb } from "./sqlite-client";

const PHOTOS_DIR = "meal_photos";

/**
 * Initialise le dossier local des photos de repas s'il n'existe pas.
 */
export async function ensurePhotosDirectory(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Filesystem.mkdir({
      path: PHOTOS_DIR,
      directory: Directory.Data,
      recursive: true,
    });
  } catch {
    // Dossier déjà existant
  }
}

/**
 * Télécharge une photo distante (ou convertit un Blob/Base64) et la stocke
 * durablement dans le stockage sécurisé de l'application.
 */
export async function saveMealPhotoLocally(
  mealId: string,
  sourceUrlOrData: string
): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    return sourceUrlOrData; // Sur Web/Preview, on conserve l'URL directe
  }

  await ensurePhotosDirectory();
  const filename = `${PHOTOS_DIR}/${mealId}.jpg`;

  try {
    let base64Data: string;

    if (sourceUrlOrData.startsWith("data:image")) {
      base64Data = sourceUrlOrData.split(",")[1];
    } else if (sourceUrlOrData.startsWith("http")) {
      const response = await fetch(sourceUrlOrData);
      const blob = await response.blob();
      base64Data = await blobToBase64(blob);
    } else {
      return sourceUrlOrData;
    }

    const result = await Filesystem.writeFile({
      path: filename,
      data: base64Data,
      directory: Directory.Data,
      recursive: true,
    });

    return Capacitor.convertFileSrc(result.uri);
  } catch (error) {
    console.warn(`[local-media] Échec de sauvegarde locale pour ${mealId}:`, error);
    return sourceUrlOrData; // Repli gracieux sur l'URL d'origine
  }
}

/**
 * Résout le chemin local d'une photo d'un repas pour l'affichage WebView.
 */
export async function getLocalPhotoUri(mealId: string): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;

  const filename = `${PHOTOS_DIR}/${mealId}.jpg`;
  try {
    const stat = await Filesystem.stat({
      path: filename,
      directory: Directory.Data,
    });
    return Capacitor.convertFileSrc(stat.uri);
  } catch {
    return null;
  }
}

/**
 * Supprime la photo locale associée lors de la suppression d'un repas.
 */
export async function deleteLocalPhoto(mealId: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  try {
    await Filesystem.deleteFile({
      path: `${PHOTOS_DIR}/${mealId}.jpg`,
      directory: Directory.Data,
    });
  } catch {
    // Fichier déjà absent
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64 = (reader.result as string).split(",")[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/** Keep the original bytes inside SQLite so a future .sqlite backup includes photos. */
export async function captureMealPhoto(mealId: string, source: string): Promise<void> {
  try {
    const existing = await localDb.query<{ source_url: string }>("SELECT source_url FROM local_media WHERE meal_id = ?", [mealId]);
    if (existing[0]?.source_url === source) return;

    // Timeout de 4s max par photo pour éviter tout blocage réseau
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const response = await fetch(source, { signal: controller.signal }).finally(() => clearTimeout(timeoutId));
    if (!response.ok) return;

    const blob = await response.blob();
    if (!blob.size || !blob.type.startsWith("image/")) return;

    await localDb.run(
      `INSERT INTO local_media (meal_id, source_url, mime_type, data_base64) VALUES (?, ?, ?, ?)
      ON CONFLICT(meal_id) DO UPDATE SET source_url = excluded.source_url, mime_type = excluded.mime_type, data_base64 = excluded.data_base64`,
      [mealId, source, blob.type, await blobToBase64(blob)]
    );
  } catch {
    // Une photo indisponible ou expirée ne doit jamais bloquer le fonctionnement de l'application
  }
}

/** Lit les photos visibles en une fois, sans modifier l'URL cloud conservée dans le repas. */
export async function getLocalMealPhotoUrls(mealIds: string[]): Promise<Record<string, string>> {
  if (Capacitor.getPlatform() !== "android" || mealIds.length === 0) return {};
  const photos: Record<string, string> = {};
  try {
    for (let offset = 0; offset < mealIds.length; offset += 200) {
      const ids = mealIds.slice(offset, offset + 200);
      const rows = await localDb.query<{ meal_id: string; mime_type: string; data_base64: string }>(
        `SELECT meal_id, mime_type, data_base64 FROM local_media WHERE meal_id IN (${ids.map(() => "?").join(",")})`, ids);
      for (const row of rows) photos[row.meal_id] = `data:${row.mime_type};base64,${row.data_base64}`;
    }
  } catch {
    // L'URL distante reste le repli d'affichage.
  }
  return photos;
}

