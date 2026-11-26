import { createWorker, PSM, type Worker } from 'tesseract.js';
import type {
  AppLanguage,
  OcrExtractionResult,
  OcrLanguageCode,
  OcrLineBox,
  OcrPreprocessOptions,
} from '../types';
import { preprocessImageForOcr } from './imagePreprocessing';
import { parseFoodLabelOcrText } from './ocrParser';

export interface OcrLanguageConfig {
  code: OcrLanguageCode;
  label: string;
  appLanguage: AppLanguage;
}

export const OCR_LANGUAGES: OcrLanguageConfig[] = [
  { code: 'eng', label: 'English', appLanguage: 'English' },
  { code: 'tam', label: 'Tamil (தமிழ்)', appLanguage: 'Tamil' },
  { code: 'hin', label: 'Hindi (हिन्दी)', appLanguage: 'Hindi' },
];

export interface OcrProgressUpdate {
  stage: 'preprocessing' | 'initializing' | 'recognizing' | 'parsing';
  statusText: string;
  progressPct: number;
}

export interface RunOcrParams {
  originalDataUrl: string;
  language?: OcrLanguageCode;
  preprocessOptions?: OcrPreprocessOptions;
  onProgress?: (update: OcrProgressUpdate) => void;
  signal?: AbortSignal;
}

let sharedWorker: Worker | null = null;
let sharedWorkerLang: string | null = null;
let workerInitPromise: Promise<Worker> | null = null;
let activeProgressCallback: ((update: OcrProgressUpdate) => void) | null = null;

export async function terminateOcrWorker(): Promise<void> {
  const toTerminate = sharedWorker;
  sharedWorker = null;
  sharedWorkerLang = null;
  workerInitPromise = null;
  activeProgressCallback = null;
  if (toTerminate) {
    try {
      await toTerminate.terminate();
    } catch {
      // Ignore cleanup errors on already-terminated workers
    }
  }
}

async function getOcrWorker(lang: OcrLanguageCode): Promise<Worker> {
  if (sharedWorker && sharedWorkerLang === lang) {
    return sharedWorker;
  }

  if (sharedWorker && sharedWorkerLang !== lang) {
    activeProgressCallback?.({
      stage: 'initializing',
      statusText: `Switching OCR language (${lang})...`,
      progressPct: 18,
    });
    await sharedWorker.reinitialize(lang);
    sharedWorkerLang = lang;
    await sharedWorker.setParameters({
      tessedit_pageseg_mode: PSM.AUTO,
      preserve_interword_spaces: '1',
      user_defined_dpi: '300',
    });
    return sharedWorker;
  }

  if (!workerInitPromise) {
    workerInitPromise = (async () => {
      const worker = await createWorker(lang, 1, {
        logger: (msg) => {
          const pct = typeof msg.progress === 'number' ? Math.round(msg.progress * 100) : 0;
          if (msg.status === 'recognizing text') {
            activeProgressCallback?.({
              stage: 'recognizing',
              statusText: 'Reading text from food label...',
              progressPct: Math.min(92, Math.max(25, 25 + Math.round(pct * 0.67))),
            });
          } else if (msg.status) {
            activeProgressCallback?.({
              stage: 'initializing',
              statusText: `Preparing OCR engine (${msg.status})...`,
              progressPct: Math.min(25, Math.max(10, Math.round(pct * 0.25))),
            });
          }
        },
        errorHandler: (err) => {
          console.error('[SmartPack OCR Worker Error]', err);
        },
      });
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.AUTO,
        preserve_interword_spaces: '1',
        user_defined_dpi: '300',
      });
      sharedWorker = worker;
      sharedWorkerLang = lang;
      workerInitPromise = null;
      return worker;
    })().catch(async (err) => {
      workerInitPromise = null;
      await terminateOcrWorker();
      throw err;
    });
  }

  return workerInitPromise;
}

export async function runFoodLabelOcr({
  originalDataUrl,
  language = 'eng',
  preprocessOptions = {},
  onProgress,
  signal,
}: RunOcrParams): Promise<OcrExtractionResult> {
  const startedAt = performance.now();

  const checkAborted = () => {
    if (signal?.aborted) {
      throw new DOMException('OCR scan cancelled', 'AbortError');
    }
  };

  checkAborted();
  onProgress?.({
    stage: 'preprocessing',
    statusText: 'Enhancing contrast, sharpening & checking orientation...',
    progressPct: 8,
  });

  const preprocessed = await preprocessImageForOcr(originalDataUrl, preprocessOptions);
  checkAborted();

  activeProgressCallback = onProgress ?? null;
  onProgress?.({
    stage: 'initializing',
    statusText: 'Starting offline OCR engine (Tesseract.js)...',
    progressPct: 16,
  });

  const worker = await getOcrWorker(language);
  checkAborted();

  onProgress?.({
    stage: 'recognizing',
    statusText: 'Reading text from food label...',
    progressPct: 26,
  });

  const recognizeResult = await worker.recognize(
    preprocessed.processedDataUrl,
    { rotateAuto: true },
    { text: true, blocks: true }
  );
  activeProgressCallback = null;
  checkAborted();

  onProgress?.({
    stage: 'parsing',
    statusText: 'Organizing ingredients & nutrition table...',
    progressPct: 95,
  });

  const rawText = (recognizeResult.data.text || '').trim();
  const confidence = Number.isFinite(recognizeResult.data.confidence)
    ? Math.max(0, Math.min(100, Math.round(recognizeResult.data.confidence)))
    : 0;

  const lines: OcrLineBox[] = [];
  for (const block of recognizeResult.data.blocks ?? []) {
    for (const para of block.paragraphs ?? []) {
      for (const line of para.lines ?? []) {
        const text = (line.text || '').trim();
        if (!text) continue;
        lines.push({
          text,
          confidence: Number.isFinite(line.confidence) ? Math.round(line.confidence) : 0,
          bbox: line.bbox,
          words: (line.words ?? []).map((w) => ({
            text: w.text,
            confidence: Number.isFinite(w.confidence) ? Math.round(w.confidence) : 0,
            bbox: w.bbox,
          })),
        });
      }
    }
  }

  const hasText = rawText.replace(/[^a-zA-Z0-9\u0900-\u097F\u0B80-\u0BFF]/g, '').length >= 3;
  const sections = parseFoodLabelOcrText(rawText, lines);

  onProgress?.({
    stage: 'parsing',
    statusText: hasText ? 'OCR complete' : 'No readable text detected',
    progressPct: 100,
  });

  return {
    rawText,
    confidence,
    language,
    hasText,
    lines,
    sections,
    processedImageUrl: preprocessed.processedDataUrl,
    appliedRotationDeg: preprocessed.appliedRotationDeg,
    fineDeskewDeg: preprocessed.fineDeskewDeg,
    durationMs: Math.round(performance.now() - startedAt),
  };
}
