import type {
  OcrCropRect,
  OcrEnhancementMode,
  OcrPreprocessOptions,
  OcrPreprocessResult,
} from '../types';

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024; // 20 MB
export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'];

export function validateImageFileMetadata(file: File | Blob): void {
  if (!file || file.size <= 0) {
    throw new Error('The selected image file is empty. Please choose a valid JPG, PNG, or WEBP photo.');
  }
  if (file.size > MAX_IMAGE_BYTES) {
    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    throw new Error(`Image is too large (${sizeMb} MB). Maximum supported file size is 20 MB.`);
  }

  const mime = (file.type || '').toLowerCase();
  const name = 'name' in file && typeof file.name === 'string' ? file.name.toLowerCase() : '';
  const hasAllowedMime = mime ? ALLOWED_IMAGE_MIME_TYPES.has(mime) : false;
  const hasAllowedExt = name ? ALLOWED_EXTENSIONS.some((ext) => name.endsWith(ext)) : false;

  if (!hasAllowedMime && !hasAllowedExt) {
    throw new Error(
      `Unsupported image format${mime ? ` (${mime})` : ''}. Please upload a JPG, JPEG, PNG, or WEBP image.`
    );
  }
}

export function validateImageDataUrl(dataUrl: string): void {
  if (!dataUrl || typeof dataUrl !== 'string') {
    throw new Error('No image data provided.');
  }
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    throw new Error('Invalid image format. Please use JPG, JPEG, PNG, or WEBP.');
  }
  const mime = match[1].toLowerCase();
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    throw new Error(`Unsupported image format (${mime}). Please use JPG, JPEG, PNG, or WEBP.`);
  }
  const approxBytes = Math.floor((match[2].length * 3) / 4);
  if (approxBytes > MAX_IMAGE_BYTES) {
    throw new Error('Image exceeds the 20 MB size limit.');
  }
}

export function readOriginalImageFile(file: File | Blob): Promise<string> {
  validateImageFileMetadata(file);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== 'string') {
        reject(new Error('Failed to decode the selected image file.'));
        return;
      }
      // Verify the image can actually be decoded by the browser
      const img = new Image();
      img.onerror = () =>
        reject(new Error('This file appears corrupted or is not a valid JPG, PNG, or WEBP image.'));
      img.onload = () => {
        if (img.width < 40 || img.height < 40) {
          reject(new Error('Image resolution is too small (minimum 40x40 pixels) to read a food label.'));
          return;
        }
        resolve(result);
      };
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error('Could not load image for OCR preprocessing.'));
    img.onload = () => resolve(img);
    img.src = src;
  });
}

function normalizeCrop(crop?: OcrCropRect | null): OcrCropRect {
  if (!crop) return { x: 0, y: 0, width: 1, height: 1 };
  const x = Math.max(0, Math.min(0.95, crop.x));
  const y = Math.max(0, Math.min(0.95, crop.y));
  const width = Math.max(0.05, Math.min(1 - x, crop.width));
  const height = Math.max(0.05, Math.min(1 - y, crop.height));
  return { x, y, width, height };
}

function toGrayscaleBuffer(rgba: Uint8ClampedArray, pixelCount: number): Uint8Array {
  const gray = new Uint8Array(pixelCount);
  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    gray[i] = Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
  }
  return gray;
}

/**
 * Edge-preserving 3x3 cross median noise reduction.
 * Removes isolated salt-and-pepper / sensor grain while keeping sharp glyph edges intact.
 */
function denoiseGrayscale(src: Uint8Array, width: number, height: number): Uint8Array {
  const dst = new Uint8Array(src.length);
  dst.set(src);
  const windowVals = new Uint8Array(5);

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x;
      windowVals[0] = src[i];
      windowVals[1] = src[i - 1];
      windowVals[2] = src[i + 1];
      windowVals[3] = src[i - width];
      windowVals[4] = src[i + width];

      // Insertion sort 5 elements to find median
      for (let a = 1; a < 5; a += 1) {
        const key = windowVals[a];
        let b = a - 1;
        while (b >= 0 && windowVals[b] > key) {
          windowVals[b + 1] = windowVals[b];
          b -= 1;
        }
        windowVals[b + 1] = key;
      }

      const med = windowVals[2];
      // Only smooth pixels that deviate significantly from neighbors (noise spikes)
      dst[i] = Math.abs(src[i] - med) > 16 ? med : Math.round(src[i] * 0.75 + med * 0.25);
    }
  }
  return dst;
}

/**
 * Percentile contrast stretching (1.5th to 98.5th) + optional adaptive boost for glossy/uneven lighting.
 */
function enhanceContrast(
  src: Uint8Array,
  width: number,
  height: number,
  mode: OcrEnhancementMode
): Uint8Array {
  const hist = new Uint32Array(256);
  for (let i = 0; i < src.length; i += 1) {
    hist[src[i]] += 1;
  }

  const total = src.length;
  const lowTarget = Math.floor(total * 0.015);
  const highTarget = Math.floor(total * 0.985);

  let cum = 0;
  let minVal = 0;
  for (let v = 0; v < 256; v += 1) {
    cum += hist[v];
    if (cum >= lowTarget) {
      minVal = v;
      break;
    }
  }

  cum = 0;
  let maxVal = 255;
  for (let v = 255; v >= 0; v -= 1) {
    cum += hist[v];
    if (total - cum <= highTarget) {
      maxVal = v;
      break;
    }
  }

  const range = Math.max(12, maxVal - minVal);
  const stretched = new Uint8Array(total);
  for (let i = 0; i < total; i += 1) {
    const norm = ((src[i] - minVal) * 255) / range;
    stretched[i] = norm < 0 ? 0 : norm > 255 ? 255 : Math.round(norm);
  }

  if (mode !== 'high-contrast') {
    return stretched;
  }

  // Local block adaptive normalization for glossy foil / shadow gradients
  const blockSize = Math.max(24, Math.round(Math.min(width, height) / 14));
  const half = Math.floor(blockSize / 2);
  // Integral image for O(1) local mean calculation
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    const srcRow = (y - 1) * width;
    const intRow = y * (width + 1);
    const prevIntRow = (y - 1) * (width + 1);
    for (let x = 1; x <= width; x += 1) {
      rowSum += stretched[srcRow + (x - 1)];
      integral[intRow + x] = integral[prevIntRow + x] + rowSum;
    }
  }

  const out = new Uint8Array(total);
  const stride = width + 1;
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height - 1, y + half);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width - 1, x + half);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const sum =
        integral[(y1 + 1) * stride + (x1 + 1)] -
        integral[y0 * stride + (x1 + 1)] -
        integral[(y1 + 1) * stride + x0] +
        integral[y0 * stride + x0];
      const localMean = sum / area;
      const val = stretched[y * width + x];
      // Boost pixels darker than local neighborhood vs lighter background
      const delta = val - localMean;
      const boosted = localMean + delta * 1.65;
      out[y * width + x] = boosted < 0 ? 0 : boosted > 255 ? 255 : Math.round(boosted);
    }
  }
  return out;
}

/**
 * Controlled 3x3 sharpening filter to crisp slightly blurry text glyphs.
 */
function sharpenGrayscale(
  src: Uint8Array,
  width: number,
  height: number,
  amount: number
): Uint8Array {
  const dst = new Uint8Array(src.length);
  dst.set(src);

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x;
      const laplacian =
        4 * src[i] - src[i - 1] - src[i + 1] - src[i - width] - src[i + width];
      const sharpened = src[i] + amount * laplacian;
      dst[i] = sharpened < 0 ? 0 : sharpened > 255 ? 255 : Math.round(sharpened);
    }
  }
  return dst;
}

/**
 * Estimates small tilt angle (-6 deg to +6 deg) using horizontal row-projection variance.
 * Properly leveled text lines produce maximum peak-to-valley variance across horizontal rows.
 */
function estimateFineDeskewDeg(canvas: HTMLCanvasElement): number {
  const probeMax = 360;
  const scale = Math.min(1, probeMax / Math.max(canvas.width, canvas.height));
  const pw = Math.max(40, Math.round(canvas.width * scale));
  const ph = Math.max(40, Math.round(canvas.height * scale));

  const probe = document.createElement('canvas');
  probe.width = pw;
  probe.height = ph;
  const pCtx = probe.getContext('2d');
  if (!pCtx) return 0;

  const scoreAngle = (deg: number): number => {
    pCtx.fillStyle = '#ffffff';
    pCtx.fillRect(0, 0, pw, ph);
    pCtx.save();
    pCtx.translate(pw / 2, ph / 2);
    pCtx.rotate((deg * Math.PI) / 180);
    pCtx.drawImage(canvas, -pw / 2, -ph / 2, pw, ph);
    pCtx.restore();

    const data = pCtx.getImageData(0, 0, pw, ph).data;
    const rowSums = new Float64Array(ph);
    let totalMean = 0;

    for (let y = 0; y < ph; y += 1) {
      let darkScore = 0;
      const rowOffset = y * pw * 4;
      for (let x = 0; x < pw; x += 1) {
        const lum = data[rowOffset + x * 4];
        darkScore += 255 - lum;
      }
      rowSums[y] = darkScore / pw;
      totalMean += rowSums[y];
    }
    totalMean /= ph;

    let variance = 0;
    for (let y = 0; y < ph; y += 1) {
      const diff = rowSums[y] - totalMean;
      variance += diff * diff;
    }
    return variance / ph;
  };

  const zeroScore = scoreAngle(0);
  let bestAngle = 0;
  let bestScore = zeroScore;

  for (const deg of [-6, -4.5, -3, -1.5, 1.5, 3, 4.5, 6]) {
    const s = scoreAngle(deg);
    if (s > bestScore) {
      bestScore = s;
      bestAngle = deg;
    }
  }

  // Only apply deskew if it improves row-line contrast meaningfully (> 8%)
  if (bestAngle !== 0 && bestScore > zeroScore * 1.08) {
    return bestAngle;
  }
  return 0;
}

export async function preprocessImageForOcr(
  originalDataUrl: string,
  options: OcrPreprocessOptions = {}
): Promise<OcrPreprocessResult> {
  validateImageDataUrl(originalDataUrl);
  const img = await loadImageElement(originalDataUrl);
  const warnings: string[] = [];

  const crop = normalizeCrop(options.crop);
  const rotationDeg: 0 | 90 | 180 | 270 = options.rotationDeg ?? 0;
  const mode: OcrEnhancementMode = options.mode ?? 'auto';
  const autoRotate = options.autoRotate ?? true;

  // 1. Crop from original untouched image
  const sx = Math.round(crop.x * img.width);
  const sy = Math.round(crop.y * img.height);
  const sw = Math.max(40, Math.round(crop.width * img.width));
  const sh = Math.max(40, Math.round(crop.height * img.height));

  // 2. Compute resized target dimensions (upscale small labels, cap huge photos)
  const swapAxes = rotationDeg === 90 || rotationDeg === 270;
  const rawRotW = swapAxes ? sh : sw;
  const rawRotH = swapAxes ? sw : sh;
  const maxDim = Math.max(rawRotW, rawRotH);

  let scale = 1;
  if (maxDim < 1400) {
    scale = Math.min(2.5, 1600 / maxDim);
    warnings.push('Low-resolution photo upscaled automatically for small-print legibility.');
  } else if (maxDim > 2200) {
    scale = 2200 / maxDim;
  }

  const targetW = Math.max(40, Math.round(rawRotW * scale));
  const targetH = Math.max(40, Math.round(rawRotH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = targetW;
  workCanvas.height = targetH;
  const ctx = workCanvas.getContext('2d');
  if (!ctx) {
    return {
      originalDataUrl,
      processedDataUrl: originalDataUrl,
      width: img.width,
      height: img.height,
      appliedRotationDeg: rotationDeg,
      fineDeskewDeg: 0,
      warnings,
    };
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const drawW = swapAxes ? targetH : targetW;
  const drawH = swapAxes ? targetW : targetH;

  ctx.save();
  ctx.translate(targetW / 2, targetH / 2);
  ctx.rotate((rotationDeg * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (mode === 'original') {
    return {
      originalDataUrl,
      processedDataUrl: workCanvas.toDataURL('image/png'),
      width: targetW,
      height: targetH,
      appliedRotationDeg: rotationDeg,
      fineDeskewDeg: 0,
      warnings,
    };
  }

  // 3. Grayscale + Denoise + Contrast + Sharpen on pixel buffer
  const imgData = ctx.getImageData(0, 0, targetW, targetH);
  const pixelCount = targetW * targetH;

  const gray = toGrayscaleBuffer(imgData.data, pixelCount);
  const denoised = denoiseGrayscale(gray, targetW, targetH);
  const contrasted = enhanceContrast(denoised, targetW, targetH, mode);
  const sharpAmount = mode === 'high-contrast' ? 0.55 : 0.35;
  const sharpened = sharpenGrayscale(contrasted, targetW, targetH, sharpAmount);

  for (let i = 0; i < pixelCount; i += 1) {
    const v = sharpened[i];
    const idx = i * 4;
    imgData.data[idx] = v;
    imgData.data[idx + 1] = v;
    imgData.data[idx + 2] = v;
    imgData.data[idx + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);

  // 4. Optional fine deskew (-6 to +6 deg) for slight handheld tilt
  let fineDeskewDeg = 0;
  if (autoRotate) {
    fineDeskewDeg = estimateFineDeskewDeg(workCanvas);
    if (fineDeskewDeg !== 0) {
      const deskewed = document.createElement('canvas');
      deskewed.width = targetW;
      deskewed.height = targetH;
      const dCtx = deskewed.getContext('2d');
      if (dCtx) {
        dCtx.fillStyle = '#ffffff';
        dCtx.fillRect(0, 0, targetW, targetH);
        dCtx.imageSmoothingEnabled = true;
        dCtx.imageSmoothingQuality = 'high';
        dCtx.translate(targetW / 2, targetH / 2);
        dCtx.rotate((fineDeskewDeg * Math.PI) / 180);
        dCtx.drawImage(workCanvas, -targetW / 2, -targetH / 2);
        return {
          originalDataUrl,
          processedDataUrl: deskewed.toDataURL('image/png'),
          width: targetW,
          height: targetH,
          appliedRotationDeg: rotationDeg,
          fineDeskewDeg,
          warnings,
        };
      }
    }
  }

  return {
    originalDataUrl,
    processedDataUrl: workCanvas.toDataURL('image/png'),
    width: targetW,
    height: targetH,
    appliedRotationDeg: rotationDeg,
    fineDeskewDeg,
    warnings,
  };
}

export async function downscaleDataUrlForVision(
  dataUrl: string,
  maxDim = 1024
): Promise<string> {
  try {
    const img = await loadImageElement(dataUrl);
    let w = img.naturalWidth || img.width;
    let h = img.naturalHeight || img.height;
    if (w <= maxDim && h <= maxDim && dataUrl.length < 350_000) {
      return dataUrl;
    }
    const scale = Math.min(1, maxDim / Math.max(w, h));
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.82);
  } catch {
    return dataUrl;
  }
}

