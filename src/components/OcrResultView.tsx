import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Crop,
  Download,
  Edit3,
  Eye,
  FileText,
  Loader2,
  RotateCcw,
  RotateCw,
  ScanText,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  OcrCropRect,
  OcrEnhancementMode,
  OcrExtractionResult,
  OcrLanguageCode,
  OcrPreprocessOptions,
  OcrStructuredSections,
} from '../types';
import { OCR_LANGUAGES, type OcrProgressUpdate } from '../utils/ocrService';
import { parseFoodLabelOcrText } from '../utils/ocrParser';

interface OcrResultViewProps {
  originalImage: string;
  ocrResult: OcrExtractionResult | null;
  isOcrRunning: boolean;
  ocrProgress: OcrProgressUpdate | null;
  ocrError: string | null;
  ocrLanguage: OcrLanguageCode;
  preprocessOptions: OcrPreprocessOptions;
  onChangeLanguage: (lang: OcrLanguageCode) => void;
  onChangePreprocessOptions: (next: OcrPreprocessOptions) => void;
  onRescan: (overrideOptions?: OcrPreprocessOptions, overrideLang?: OcrLanguageCode) => void;
  onCancelOcr: () => void;
  editedText: string;
  onEditedTextChange: (nextText: string) => void;
  isGeminiRunning: boolean;
  geminiError: { code: string; message: string } | null;
  onAnalyzeTextWithGemini: (textToAnalyze: string, sections: OcrStructuredSections) => void;
  onAnalyzePhotoWithGemini: () => void;
}

function formatDownloadDocument(
  rawText: string,
  sections: OcrStructuredSections
): string {
  const nutritionLines = sections.nutrition.rows.map(
    (r) =>
      `- ${r.label}: ${r.valueDisplay}${r.percentDv ? ` (${r.percentDv} DV)` : ''}`
  );

  return [
    'SMARTPACK OCR FOOD LABEL REPORT',
    `Generated: ${new Date().toISOString()}`,
    '',
    '1. PRODUCT INFORMATION',
    `Product Name: ${sections.productInfo.productName ?? 'Unclear / not detected'}`,
    `Net Weight: ${sections.productInfo.netWeight ?? 'Unclear / not detected'}`,
    `Dietary Info: ${sections.productInfo.dietaryMark ?? 'Unclear / not detected'}`,
    '',
    '2. INGREDIENTS',
    sections.ingredients.unclear
      ? 'Unclear / not detected'
      : sections.ingredients.items.join(', '),
    '',
    '3. NUTRITIONAL INFORMATION',
    `Serving Size: ${sections.nutrition.servingSize ?? 'Unclear / not detected'}`,
    `Servings Per Pack: ${sections.nutrition.servingsPerPack ?? 'Unclear / not detected'}`,
    ...nutritionLines,
    '',
    '4. ALLERGENS',
    sections.allergens.unclear
      ? 'Unclear / not detected'
      : sections.allergens.rawLines.join(' | '),
    '',
    '5. MANUFACTURING INFORMATION',
    sections.manufacturing.unclear
      ? 'Unclear / not detected'
      : sections.manufacturing.lines.join('\n'),
    '',
    '6. EXPIRY & BEST BEFORE INFORMATION',
    sections.expiry.unclear
      ? 'Unclear / not detected'
      : sections.expiry.lines.join('\n'),
    '',
    '7. OTHER DETECTED TEXT',
    sections.otherText.length > 0 ? sections.otherText.join('\n') : 'None',
    '',
    '--- RAW EXTRACTED TEXT ---',
    rawText || '(No text detected)',
  ].join('\n');
}

export const OcrResultView: React.FC<OcrResultViewProps> = ({
  originalImage,
  ocrResult,
  isOcrRunning,
  ocrProgress,
  ocrError,
  ocrLanguage,
  preprocessOptions,
  onChangeLanguage,
  onChangePreprocessOptions,
  onRescan,
  onCancelOcr,
  editedText,
  onEditedTextChange,
  isGeminiRunning,
  geminiError,
  onAnalyzeTextWithGemini,
  onAnalyzePhotoWithGemini,
}) => {
  const [imagePreviewMode, setImagePreviewMode] = useState<'original' | 'processed'>('original');
  const [isEditingText, setIsEditingText] = useState(false);
  const [copied, setCopied] = useState(false);
  const [cropMode, setCropMode] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [draftCrop, setDraftCrop] = useState<OcrCropRect | null>(preprocessOptions.crop ?? null);
  const imageWrapRef = useRef<HTMLDivElement>(null);

  const isTextModified = Boolean(ocrResult && editedText.trim() !== ocrResult.rawText.trim());

  const activeSections: OcrStructuredSections | null = useMemo(() => {
    if (!ocrResult) return null;
    if (!isTextModified) return ocrResult.sections;
    return parseFoodLabelOcrText(editedText, []);
  }, [ocrResult, editedText, isTextModified]);

  const rotationDeg = preprocessOptions.rotationDeg ?? 0;
  const enhancementMode: OcrEnhancementMode = preprocessOptions.mode ?? 'auto';
  const autoRotate = preprocessOptions.autoRotate ?? true;

  const rotateBy = (delta: -90 | 90) => {
    const nextRot = (((rotationDeg + delta + 360) % 360) as 0 | 90 | 180 | 270);
    const nextOpts: OcrPreprocessOptions = {
      ...preprocessOptions,
      rotationDeg: nextRot,
    };
    onChangePreprocessOptions(nextOpts);
    onRescan(nextOpts);
  };

  const handleEnhancementChange = (mode: OcrEnhancementMode) => {
    const nextOpts: OcrPreprocessOptions = { ...preprocessOptions, mode };
    onChangePreprocessOptions(nextOpts);
    onRescan(nextOpts);
  };

  const handleCopy = async () => {
    const payload = editedText.trim() || ocrResult?.rawText || '';
    if (!payload) return;
    try {
      await navigator.clipboard.writeText(payload);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback selection copy
      const area = document.createElement('textarea');
      area.value = payload;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleDownload = () => {
    if (!activeSections) return;
    const content = formatDownloadDocument(editedText, activeSections);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `smartpack-ocr-label-${Date.now()}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const getRelativePointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = imageWrapRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handleCropPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getRelativePointer(e);
    setDragStart(pt);
    setDraftCrop({ x: pt.x, y: pt.y, width: 0.02, height: 0.02 });
  };

  const handleCropPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!cropMode || !dragStart) return;
    const pt = getRelativePointer(e);
    const x = Math.min(dragStart.x, pt.x);
    const y = Math.min(dragStart.y, pt.y);
    const width = Math.max(0.05, Math.abs(pt.x - dragStart.x));
    const height = Math.max(0.05, Math.abs(pt.y - dragStart.y));
    setDraftCrop({
      x,
      y,
      width: Math.min(1 - x, width),
      height: Math.min(1 - y, height),
    });
  };

  const handleCropPointerUp = () => {
    if (!cropMode || !dragStart) return;
    setDragStart(null);
  };

  const applyCropAndRescan = () => {
    const nextOpts: OcrPreprocessOptions = {
      ...preprocessOptions,
      crop: draftCrop,
    };
    setCropMode(false);
    onChangePreprocessOptions(nextOpts);
    onRescan(nextOpts);
  };

  const clearCropAndRescan = () => {
    setDraftCrop(null);
    setCropMode(false);
    const nextOpts: OcrPreprocessOptions = {
      ...preprocessOptions,
      crop: null,
    };
    onChangePreprocessOptions(nextOpts);
    onRescan(nextOpts);
  };

  const previewSrc =
    imagePreviewMode === 'processed' && ocrResult?.processedImageUrl
      ? ocrResult.processedImageUrl
      : originalImage;

  return (
    <section className="space-y-5" aria-label="OCR text extraction results">
      {/* Stage 1 Header & Preprocessing Controls */}
      <div className="hc-surface rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-emerald-700 font-extrabold text-sm">
              <ScanText className="w-4 h-4" aria-hidden="true" />
              <span>Offline OCR Label Reader (Tesseract.js)</span>
            </div>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5">
              Extracted Food Label Text
            </h3>
            {ocrResult && (
              <p className="text-xs text-slate-500 mt-0.5">
                {ocrResult.hasText
                  ? `OCR confidence ${ocrResult.confidence}% · ${(ocrResult.durationMs / 1000).toFixed(1)}s · Language: ${
                      OCR_LANGUAGES.find((l) => l.code === ocrResult.language)?.label ?? ocrResult.language
                    }`
                  : 'Completed scan — no readable text detected'}
                {ocrResult.fineDeskewDeg !== 0 && ` · Auto-deskewed ${ocrResult.fineDeskewDeg}°`}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="ocr-lang-select" className="sr-only">
              OCR Language
            </label>
            <select
              id="ocr-lang-select"
              value={ocrLanguage}
              disabled={isOcrRunning}
              onChange={(e) => {
                const nextLang = e.target.value as OcrLanguageCode;
                onChangeLanguage(nextLang);
                onRescan(undefined, nextLang);
              }}
              className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm font-semibold text-slate-800"
            >
              {OCR_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  OCR: {lang.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={isOcrRunning}
              onClick={() => onRescan()}
              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              {isOcrRunning ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <RotateCw className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{isOcrRunning ? 'Scanning...' : 'Re-scan Image'}</span>
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        {isOcrRunning && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3 text-sm font-bold text-emerald-950">
              <div className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-600 shrink-0" aria-hidden="true" />
                <span>{ocrProgress?.statusText || 'Running OCR on your label...'}</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono-num text-xs text-emerald-800">
                  {ocrProgress?.progressPct ?? 10}%
                </span>
                <button
                  type="button"
                  onClick={onCancelOcr}
                  className="text-xs font-bold text-rose-700 hover:text-rose-900 underline"
                >
                  Cancel
                </button>
              </div>
            </div>
            <div className="h-2 w-full rounded-full bg-emerald-200/70 overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-200"
                style={{ width: `${Math.max(5, ocrProgress?.progressPct ?? 10)}%` }}
              />
            </div>
          </div>
        )}

        {/* OCR Error */}
        {ocrError && !isOcrRunning && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="text-sm font-bold">OCR processing could not complete</p>
                <p className="text-sm text-rose-800 mt-0.5">{ocrError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onRescan()}
              className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shrink-0"
            >
              Retry OCR
            </button>
          </div>
        )}

        {/* Image Preview + Preprocessing Toolbar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Original / Preprocessed Image + Crop/Rotate */}
          <div className="lg:col-span-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setImagePreviewMode('original');
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors ${
                    imagePreviewMode === 'original'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Original Image
                </button>
                <button
                  type="button"
                  disabled={!ocrResult?.processedImageUrl}
                  onClick={() => {
                    setCropMode(false);
                    setImagePreviewMode('processed');
                  }}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors disabled:opacity-50 ${
                    imagePreviewMode === 'processed'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Preprocessed
                </button>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isOcrRunning}
                  onClick={() => rotateBy(-90)}
                  aria-label="Rotate image 90 degrees left"
                  title="Rotate -90°"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>-90°</span>
                </button>
                <button
                  type="button"
                  disabled={isOcrRunning}
                  onClick={() => rotateBy(90)}
                  aria-label="Rotate image 90 degrees right"
                  title="Rotate +90°"
                  className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1"
                >
                  <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>+90°</span>
                </button>
                <button
                  type="button"
                  disabled={isOcrRunning}
                  onClick={() => {
                    setImagePreviewMode('original');
                    setCropMode((prev) => !prev);
                  }}
                  aria-pressed={cropMode}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1 ${
                    cropMode
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <Crop className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Crop</span>
                </button>
              </div>
            </div>

            <div
              ref={imageWrapRef}
              onPointerDown={handleCropPointerDown}
              onPointerMove={handleCropPointerMove}
              onPointerUp={handleCropPointerUp}
              className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 select-none ${
                cropMode ? 'cursor-crosshair touch-none' : ''
              }`}
            >
              <img
                src={previewSrc}
                alt={
                  imagePreviewMode === 'processed'
                    ? 'Preprocessed food label for OCR'
                    : 'Original uploaded food label'
                }
                referrerPolicy="no-referrer"
                className="w-full max-h-80 object-contain mx-auto pointer-events-none"
              />
              {cropMode && draftCrop && (
                <div
                  className="absolute border-2 border-emerald-400 bg-emerald-400/20 pointer-events-none"
                  style={{
                    left: `${draftCrop.x * 100}%`,
                    top: `${draftCrop.y * 100}%`,
                    width: `${draftCrop.width * 100}%`,
                    height: `${draftCrop.height * 100}%`,
                  }}
                />
              )}
            </div>

            {cropMode && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-emerald-950">
                  Drag across the nutrition table or ingredients box, then apply.
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={clearCropAndRescan}
                    className="min-h-[36px] px-3 rounded-lg border border-slate-300 bg-white text-slate-800 font-bold flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    Reset Crop
                  </button>
                  <button
                    type="button"
                    disabled={!draftCrop}
                    onClick={applyCropAndRescan}
                    className="min-h-[36px] px-3 rounded-lg bg-emerald-600 text-white font-bold disabled:opacity-50"
                  >
                    Apply & Re-scan
                  </button>
                </div>
              </div>
            )}

            {/* Enhancement Presets & Auto-Rotate */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">Preprocessing Filter</span>
                <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5">
                  {(
                    [
                      { id: 'auto', label: 'Auto' },
                      { id: 'high-contrast', label: 'High Contrast' },
                      { id: 'original', label: 'Raw' },
                    ] as Array<{ id: OcrEnhancementMode; label: string }>
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={isOcrRunning}
                      onClick={() => handleEnhancementChange(opt.id)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-bold transition-colors ${
                        enhancementMode === opt.id
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <span>Auto-straighten tilted text (deskew)</span>
                <input
                  type="checkbox"
                  checked={autoRotate}
                  disabled={isOcrRunning}
                  onChange={(e) => {
                    const nextOpts: OcrPreprocessOptions = {
                      ...preprocessOptions,
                      autoRotate: e.target.checked,
                    };
                    onChangePreprocessOptions(nextOpts);
                    onRescan(nextOpts);
                  }}
                  className="w-4 h-4 accent-emerald-600"
                />
              </label>
            </div>
          </div>

          {/* Right: Raw Extracted Text (Selectable & Editable) + Export Actions */}
          <div className="lg:col-span-7 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <h4 className="text-sm font-extrabold text-slate-900">
                  Raw Extracted Text {isTextModified ? '(Edited)' : ''}
                </h4>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsEditingText((prev) => !prev)}
                  className={`min-h-[40px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors ${
                    isEditingText
                      ? 'border-emerald-600 bg-emerald-600 text-white'
                      : 'border-slate-300 bg-white hover:bg-slate-50 text-slate-800'
                  }`}
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isEditingText ? 'Done Editing' : 'Edit Extracted Text'}</span>
                </button>

                <button
                  type="button"
                  disabled={!editedText.trim()}
                  onClick={() => void handleCopy()}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  {copied ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy Text'}</span>
                </button>

                <button
                  type="button"
                  disabled={!activeSections}
                  onClick={handleDownload}
                  className="min-h-[40px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 text-slate-800 text-xs font-bold flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Download Text</span>
                </button>
              </div>
            </div>

            {!isOcrRunning && ocrResult && !ocrResult.hasText && !isTextModified ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 space-y-2">
                <p className="font-bold">No readable text was detected in this image.</p>
                <p className="text-amber-900">
                  Try rotating the image, switching the Preprocessing Filter to High Contrast, cropping tightly around the ingredients or nutrition table, or uploading a sharper photo. You can also click Edit Extracted Text to type or paste text manually.
                </p>
              </div>
            ) : null}

            {isEditingText ? (
              <div className="space-y-2">
                <textarea
                  value={editedText}
                  onChange={(e) => onEditedTextChange(e.target.value)}
                  rows={12}
                  aria-label="Editable OCR extracted text"
                  placeholder="OCR text appears here. You can edit any words or numbers directly, and the food label sections below will update automatically."
                  className="w-full rounded-2xl border border-emerald-400 bg-white p-4 font-mono-num text-xs sm:text-sm text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {isTextModified && ocrResult && (
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Sections below updated live from your edits.</span>
                    <button
                      type="button"
                      onClick={() => onEditedTextChange(ocrResult.rawText)}
                      className="font-bold text-emerald-700 hover:underline"
                    >
                      Revert to original OCR text
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <pre className="w-full min-h-[220px] max-h-80 overflow-y-auto whitespace-pre-wrap break-words select-text rounded-2xl border border-slate-200 bg-slate-50 p-4 font-mono-num text-xs sm:text-sm text-slate-800 leading-relaxed">
                {editedText || (isOcrRunning ? 'Extracting text from image...' : 'No text detected.')}
              </pre>
            )}

            {/* Stage 2: Optional Gemini AI Analysis Bar */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-extrabold text-slate-900 flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-emerald-600" aria-hidden="true" />
                    <span>Optional Stage 2: Gemini AI Health Analysis</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">
                    OCR above runs offline without Gemini. Run Gemini only when you want health scoring, red-flag analysis, or swaps.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isGeminiRunning || isOcrRunning || !editedText.trim() || !activeSections}
                    onClick={() => {
                      if (activeSections) {
                        onAnalyzeTextWithGemini(editedText, activeSections);
                      }
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-55 text-white text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
                  >
                    {isGeminiRunning ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>{isGeminiRunning ? 'Analyzing...' : 'Analyze OCR Text with Gemini'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={isGeminiRunning || isOcrRunning}
                    onClick={onAnalyzePhotoWithGemini}
                    className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-55 text-slate-800 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Eye className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                    <span>Visual AI Scan</span>
                  </button>
                </div>
              </div>

              {geminiError && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <div className="space-y-1">
                    <p className="font-bold">
                      Gemini AI unavailable ({geminiError.code}) — your OCR extracted text is preserved below.
                    </p>
                    <p className="text-amber-900">{geminiError.message}</p>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Organized 7 Food Label Sections */}
      {activeSections && (
        <div className="space-y-5">
          {/* Nutrition Facts Table Recognition */}
          <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-slate-900">
                  3. Nutritional Information (OCR Table)
                </h4>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
                  <span>
                    Serving size:{' '}
                    <strong className="text-slate-900">
                      {activeSections.nutrition.servingSize ?? 'Unclear / not detected'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Servings/pack:{' '}
                    <strong className="text-slate-900">
                      {activeSections.nutrition.servingsPerPack ?? 'Unclear / not detected'}
                    </strong>
                  </span>
                  {activeSections.nutrition.columnsDetected.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        Columns: {activeSections.nutrition.columnsDetected.join(' / ')}
                      </span>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                    <th className="py-2.5 px-3.5">Nutrient</th>
                    <th className="py-2.5 px-3.5">Per 100g / Primary</th>
                    <th className="py-2.5 px-3.5">Per Serving</th>
                    <th className="py-2.5 px-3.5">% RDA / DV</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeSections.nutrition.rows.map((row) => (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-2.5 px-3.5 font-semibold text-slate-900">{row.label}</td>
                      <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                        {row.per100g ? (
                          <span className="font-bold text-slate-900">{row.per100g}</span>
                        ) : (
                          <span className="text-slate-400">
                            {row.unclear ? 'Unclear' : '—'}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                        {row.perServing ? (
                          <span className="font-semibold text-slate-800">{row.perServing}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                        {row.percentDv ? (
                          <span className="text-slate-700">{row.percentDv}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Remaining 6 Structured Sections */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* 1. Product Information */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">1. Product Information</h4>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Product Name</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {activeSections.productInfo.productName ?? 'Unclear / not detected'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Net Weight / Qty</dt>
                  <dd className="font-mono-num font-semibold text-slate-900 text-right">
                    {activeSections.productInfo.netWeight ?? 'Unclear / not detected'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Dietary Mark</dt>
                  <dd className="font-semibold text-slate-900 text-right">
                    {activeSections.productInfo.dietaryMark ?? 'Unclear / not detected'}
                  </dd>
                </div>
              </dl>
            </section>

            {/* 2. Ingredients */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">2. Ingredients</h4>
              {activeSections.ingredients.unclear ? (
                <p className="text-sm text-slate-500">
                  Unclear / not detected — try cropping directly around the Ingredients section and clicking Re-scan Image.
                </p>
              ) : (
                <ol className="list-decimal list-inside space-y-1 text-sm text-slate-800 select-text">
                  {activeSections.ingredients.items.map((item, idx) => (
                    <li key={idx} className={idx === 0 ? 'font-semibold text-slate-900' : ''}>
                      {item}
                    </li>
                  ))}
                </ol>
              )}
            </section>

            {/* 4. Allergens */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">4. Allergens & Warnings</h4>
              {activeSections.allergens.unclear ? (
                <p className="text-sm text-slate-500">Unclear / no explicit allergen line detected.</p>
              ) : (
                <ul className="space-y-1.5 text-sm text-slate-800 select-text">
                  {activeSections.allergens.rawLines.map((line, idx) => (
                    <li key={idx} className="rounded-xl bg-amber-50/70 border border-amber-200 px-3 py-2">
                      {line}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* 5. Manufacturing Information */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">
                5. Manufacturing Information
              </h4>
              {activeSections.manufacturing.unclear ? (
                <p className="text-sm text-slate-500">Unclear / not detected.</p>
              ) : (
                <div className="space-y-1.5 text-sm text-slate-800 select-text">
                  {activeSections.manufacturing.fssaiOrLicense && (
                    <p className="font-mono-num font-bold text-emerald-800">
                      License / FSSAI: {activeSections.manufacturing.fssaiOrLicense}
                    </p>
                  )}
                  {activeSections.manufacturing.lines.map((line, idx) => (
                    <p key={idx}>{line}</p>
                  ))}
                </div>
              )}
            </section>

            {/* 6. Expiry and Best Before Information */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">
                6. Expiry & Best Before Information
              </h4>
              {activeSections.expiry.unclear ? (
                <p className="text-sm text-slate-500">Unclear / not detected.</p>
              ) : (
                <div className="space-y-1.5 text-sm text-slate-800 select-text">
                  {activeSections.expiry.lines.map((line, idx) => (
                    <p key={idx} className="font-mono-num">
                      {line}
                    </p>
                  ))}
                </div>
              )}
            </section>

            {/* 7. Other Detected Text */}
            <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-2.5">
              <h4 className="text-base font-extrabold text-slate-900">7. Other Detected Text</h4>
              {activeSections.otherText.length === 0 ? (
                <p className="text-sm text-slate-500">No additional uncategorized lines detected.</p>
              ) : (
                <ul className="space-y-1 text-xs sm:text-sm text-slate-700 select-text max-h-48 overflow-y-auto">
                  {activeSections.otherText.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </section>
  );
};
