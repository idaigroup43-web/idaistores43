import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { storage } from '../firebase';
import { readAndCompressImageFile } from '../utils/imageCompress';

export type StorageFolderCategory =
  | 'products'
  | 'offers'
  | 'branding'
  | 'receipts'
  | 'chats';

export interface StorageUploadResult {
  url: string;
  uploadedToStorage: boolean;
  path?: string;
  size: number;
  contentType: string;
  errorReason?: string;
}

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB safety ceiling

function sanitizePathSegment(raw: string, fallback = 'mybusiness'): string {
  const clean = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return clean || fallback;
}

function buildUniqueObjectName(fileName: string, extOverride?: string): string {
  const ts = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 8);
  const base = String(fileName || 'file')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || 'asset';
  const rawExt = extOverride || String(fileName || '').split('.').pop() || 'bin';
  const safeExt = rawExt.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 8) || 'bin';
  return `${ts}_${rand}_${base}.${safeExt}`;
}

export function isRemoteHttpUrl(val?: string): boolean {
  const clean = String(val || '').trim();
  return /^https?:\/\//i.test(clean);
}

export function isFirebaseStorageUrl(val?: string): boolean {
  const clean = String(val || '').trim();
  return (
    clean.startsWith('https://firebasestorage.googleapis.com/') ||
    clean.startsWith('https://storage.googleapis.com/')
  );
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not decode image file.'));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses raster images to crisp WebP/JPEG blobs before uploading to Firebase Storage
 * so 1,000+ product photos load fast and stay very cheap in storage & bandwidth.
 */
export async function compressImageToBlob(
  file: File,
  maxDim = 1280,
  quality = 0.85
): Promise<{ blob: Blob; contentType: string; ext: string }> {
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/svg+xml' ||
    file.type === 'image/gif'
  ) {
    const ext = file.name.split('.').pop() || 'bin';
    return { blob: file, contentType: file.type || 'application/octet-stream', ext };
  }

  // Keep already-compact raster files untouched to avoid extra recompression loss
  if (file.size <= 160 * 1024 && (file.type === 'image/webp' || file.type === 'image/jpeg' || file.type === 'image/png')) {
    const ext = file.type === 'image/webp' ? 'webp' : file.type === 'image/png' ? 'png' : 'jpg';
    return { blob: file, contentType: file.type, ext };
  }

  try {
    const img = await loadImageFromFile(file);
    const natW = img.naturalWidth || img.width || 1;
    const natH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxDim / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, contentType: file.type || 'image/jpeg', ext: 'jpg' };
    }

    const preserveAlpha = file.type === 'image/png' || file.type === 'image/webp';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (!preserveAlpha) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(img, 0, 0, w, h);

    // WebP gives excellent sharpness at much smaller size; fallback to JPEG/PNG
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (webpBlob && webpBlob.size > 0 && webpBlob.type === 'image/webp') {
      return { blob: webpBlob, contentType: 'image/webp', ext: 'webp' };
    }

    const fallbackMime = preserveAlpha ? 'image/png' : 'image/jpeg';
    const fallbackBlob = await canvasToBlob(canvas, fallbackMime, quality);
    if (fallbackBlob && fallbackBlob.size > 0) {
      return {
        blob: fallbackBlob,
        contentType: fallbackMime,
        ext: fallbackMime === 'image/png' ? 'png' : 'jpg',
      };
    }
  } catch {
    // Fall back to original file
  }

  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  return { blob: file, contentType: file.type || 'image/jpeg', ext };
}

function getReadableStorageError(err: unknown): string {
  const anyErr = err as { code?: string; message?: string };
  const code = String(anyErr?.code || '');
  if (code === 'storage/unauthorized' || code === 'storage/unauthenticated') {
    return 'Storage rules need to be published in Firebase Console.';
  }
  if (code === 'storage/bucket-not-found' || code === 'storage/project-not-found') {
    return 'Firebase Storage is not enabled yet in Firebase Console.';
  }
  if (code === 'storage/quota-exceeded') {
    return 'Firebase Storage quota reached.';
  }
  return err instanceof Error ? err.message : 'Firebase Storage upload unavailable.';
}

/**
 * Uploads any file directly to Firebase Storage and returns its permanent HTTPS download URL.
 * Never swallows real size errors; callers decide whether to fall back on Storage config issues.
 */
export async function uploadFileToFirebaseStorage(
  file: File,
  category: StorageFolderCategory,
  storeSlug = 'mybusiness',
  options?: { maxDim?: number; quality?: number; compress?: boolean }
): Promise<{ url: string; path: string; size: number; contentType: string }> {
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('File must be smaller than 8 MB.');
  }

  const shouldCompress = options?.compress !== false && file.type.startsWith('image/');
  const prepared = shouldCompress
    ? await compressImageToBlob(file, options?.maxDim ?? 1280, options?.quality ?? 0.85)
    : {
        blob: file,
        contentType: (file.type || 'application/octet-stream').split(';')[0].trim().toLowerCase(),
        ext: file.name.split('.').pop() || 'bin',
      };

  const safeSlug = sanitizePathSegment(storeSlug, 'mybusiness');
  const objectName = buildUniqueObjectName(file.name, prepared.ext);
  const storagePath = `${category}/${safeSlug}/${objectName}`;
  const storageRef = ref(storage, storagePath);

  await uploadBytes(storageRef, prepared.blob, {
    contentType: prepared.contentType,
    cacheControl: 'public,max-age=31536000,immutable',
  });

  const url = await getDownloadURL(storageRef);
  return {
    url,
    path: storagePath,
    size: prepared.blob.size,
    contentType: prepared.contentType,
  };
}

/**
 * Uploads an image to Firebase Storage first (returning a lightweight HTTPS URL).
 * If Firebase Storage is not activated/configured yet in the Console, gracefully falls back
 * to a compressed data URL so the user's upload still works seamlessly.
 */
export async function uploadImageWithFallback(
  file: File,
  category: StorageFolderCategory,
  storeSlug = 'mybusiness',
  fallbackMaxChars = 115000,
  fallbackMaxDim = 1080
): Promise<StorageUploadResult> {
  if (file.type.startsWith('image/')) {
    try {
      const uploaded = await uploadFileToFirebaseStorage(file, category, storeSlug, {
        maxDim: Math.max(1200, fallbackMaxDim),
        quality: 0.85,
        compress: true,
      });
      return {
        url: uploaded.url,
        uploadedToStorage: true,
        path: uploaded.path,
        size: uploaded.size,
        contentType: uploaded.contentType,
      };
    } catch (err) {
      const reason = getReadableStorageError(err);
      const fallbackUrl = await readAndCompressImageFile(file, fallbackMaxChars, fallbackMaxDim);
      return {
        url: fallbackUrl,
        uploadedToStorage: false,
        size: Math.round((fallbackUrl.length * 3) / 4),
        contentType: fallbackUrl.startsWith('data:image/webp')
          ? 'image/webp'
          : fallbackUrl.startsWith('data:image/png')
            ? 'image/png'
            : 'image/jpeg',
        errorReason: reason,
      };
    }
  }

  // Non-image files: upload straight to Storage without image fallback
  const uploaded = await uploadFileToFirebaseStorage(file, category, storeSlug, {
    compress: false,
  });
  return {
    url: uploaded.url,
    uploadedToStorage: true,
    path: uploaded.path,
    size: uploaded.size,
    contentType: uploaded.contentType,
  };
}

/**
 * Converts a base64 data URL (e.g., offer poster or existing photo) to a File and uploads
 * it to Firebase Storage. Returns null if upload fails so callers can keep fallback behavior.
 */
export async function uploadDataUrlToFirebaseStorage(
  dataUrl: string,
  category: StorageFolderCategory,
  storeSlug = 'mybusiness',
  filename = 'image.jpg'
): Promise<string | null> {
  const clean = String(dataUrl || '').trim();
  if (!clean.startsWith('data:')) {
    return isRemoteHttpUrl(clean) ? clean : null;
  }
  try {
    const res = await fetch(clean);
    const blob = await res.blob();
    const mime = blob.type || 'image/jpeg';
    const file = new File([blob], filename, { type: mime });
    const uploaded = await uploadFileToFirebaseStorage(file, category, storeSlug, {
      maxDim: 1280,
      quality: 0.85,
      compress: mime.startsWith('image/'),
    });
    return uploaded.url;
  } catch {
    return null;
  }
}
