import { Filesystem, Directory } from "@capacitor/filesystem";
import { Capacitor } from "@capacitor/core";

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
