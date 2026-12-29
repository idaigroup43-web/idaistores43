function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image'));
    img.src = src;
  });
}

function encodeCanvasUnderLimit(
  img: HTMLImageElement,
  targetMaxDim: number,
  maxChars: number,
  preserveAlpha = false
): string {
  const natW = img.naturalWidth || img.width || 1;
  const natH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, targetMaxDim / Math.max(natW, natH));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  if (!preserveAlpha) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(img, 0, 0, w, h);

  // WebP delivers dramatically sharper product detail at much smaller file sizes than JPEG
  const mimes = preserveAlpha ? ['image/webp', 'image/png'] : ['image/webp', 'image/jpeg'];
  const qualities = [0.92, 0.86, 0.8, 0.72, 0.62, 0.5];

  for (const mime of mimes) {
    for (const q of qualities) {
      try {
        const out = canvas.toDataURL(mime, q);
        if (out && out.startsWith('data:image/') && out.length <= maxChars) {
          return out;
        }
      } catch {
        // try next format/quality
      }
    }
  }
  return '';
}

export async function downscaleDataUrlUnderLimit(
  src: string,
  maxChars = 38000,
  maxDim = 640
): Promise<string> {
  const clean = String(src || '').trim();
  if (!clean) return '';
  if (!clean.startsWith('data:image/')) {
    return clean.length <= maxChars ? clean : '';
  }
  if (clean.length <= maxChars) return clean;
  try {
    const img = await loadImageElement(clean);
    const isPngOrWebp = /^data:image\/(png|webp)/i.test(clean);
    const dimSteps = [maxDim, Math.round(maxDim * 0.78), Math.round(maxDim * 0.58), 320, 220];
    for (const dim of dimSteps) {
      const encoded = encodeCanvasUnderLimit(img, Math.max(120, dim), maxChars, isPngOrWebp);
      if (encoded) return encoded;
    }
  } catch {
    // ignore decode failures
  }
  return '';
}

export async function readAndCompressImageFile(
  file: File,
  maxChars = 140000,
  maxDim = 1080
): Promise<string> {
  const rawUrl = await readFileAsDataUrl(file);
  if (!rawUrl) return '';
  // Preserve exact original quality when the uploaded file already fits the target size
  if (rawUrl.length <= maxChars && file.type !== 'image/svg+xml') {
    return rawUrl;
  }

  try {
    const img = await loadImageElement(rawUrl);
    const preserveAlpha = file.type === 'image/png' || file.type === 'image/webp';
    const dimSteps = [
      maxDim,
      Math.round(maxDim * 0.85),
      Math.round(maxDim * 0.7),
      Math.round(maxDim * 0.55),
      420,
      280,
    ];
    for (const dim of dimSteps) {
      const encoded = encodeCanvasUnderLimit(img, Math.max(160, dim), maxChars, preserveAlpha);
      if (encoded) return encoded;
    }
  } catch {
    // fall back to rawUrl only if it fits
  }

  return rawUrl.length <= maxChars ? rawUrl : '';
}
