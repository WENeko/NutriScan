export const SCANNER_CAMERA_KEY = "nutriscan-scanner-camera-id";

export interface ScannerCamera {
  id: string;
  label: string;
}

export function getPreferredScannerCameraId(): string | null {
  try { return localStorage.getItem(SCANNER_CAMERA_KEY); } catch { return null; }
}

export function savePreferredScannerCameraId(id: string): void {
  try { localStorage.setItem(SCANNER_CAMERA_KEY, id); } catch { /* stockage indisponible */ }
}

export function selectScannerCamera<T extends ScannerCamera>(cameras: T[], preferredId?: string | null): T | null {
  if (!cameras.length) return null;
  return cameras.find((camera) => camera.id === preferredId)
    || cameras.find((camera) => /back|rear|arrière|environment|main|principal/i.test(camera.label))
    || cameras[0];
}

export function nextScannerCamera<T extends ScannerCamera>(cameras: T[], currentId?: string | null): T | null {
  if (cameras.length < 2) return null;
  const index = cameras.findIndex((camera) => camera.id === currentId);
  return cameras[(index + 1) % cameras.length];
}
