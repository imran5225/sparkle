import React, { useEffect, useRef, useState } from 'react';
import { Camera, Upload, RotateCcw, AlertTriangle, Sparkles, X, Loader2 } from 'lucide-react';
import { compressImageFile } from '../utils/nutrition';
import { readOriginalImageFile } from '../utils/imagePreprocessing';

interface ScannerBoxProps {
  title: string;
  subtitle: string;
  image: string | null;
  onImageChange: (dataUrl: string | null) => void;
  isScanning?: boolean;
  scanningMessages?: string[];
  error?: { code: string; message: string } | null;
  onRetry?: () => void;
  onUseSamples?: () => void;
  compact?: boolean;
  preserveOriginal?: boolean;
}

const DEFAULT_SCAN_MESSAGES = [
  'Reading ingredients...',
  'Checking nutrition table...',
  'Checking additives & allergens...',
  'Scoring for your health profile...',
];

export const ScannerBox: React.FC<ScannerBoxProps> = ({
  title,
  subtitle,
  image,
  onImageChange,
  isScanning = false,
  scanningMessages = DEFAULT_SCAN_MESSAGES,
  error = null,
  onRetry,
  onUseSamples,
  compact = false,
  preserveOriginal = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [msgIndex, setMsgIndex] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [liveCameraOpen, setLiveCameraOpen] = useState(false);

  useEffect(() => {
    if (!isScanning) {
      setMsgIndex(0);
      return;
    }
    const timer = window.setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % scanningMessages.length);
    }, 1500);
    return () => window.clearInterval(timer);
  }, [isScanning, scanningMessages]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleFile = async (file?: File) => {
    if (!file) return;
    setLocalError(null);
    try {
      const dataUrl = preserveOriginal
        ? await readOriginalImageFile(file)
        : await compressImageFile(file);
      onImageChange(dataUrl);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to read that image.');
    }
  };

  const openCamera = async () => {
    setLocalError(null);
    if (navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function') {
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1080 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' } },
            audio: false,
          });
        }
        streamRef.current = stream;
        setLiveCameraOpen(true);
        window.setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
        }, 60);
        return;
      } catch {
        // Fallback cleanly to native file capture input on mobile/permission denial
      }
    }
    cameraInputRef.current?.click();
  };

  const closeLiveCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLiveCameraOpen(false);
  };

  const captureFromVideo = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      setLocalError('Camera is still warming up. Wait a second and tap Capture Label again.');
      return;
    }
    const maxDim = preserveOriginal ? 1920 : 1280;
    let width = video.videoWidth;
    let height = video.videoHeight;
    if (width > maxDim || height > maxDim) {
      const ratio = Math.min(maxDim / width, maxDim / height);
      width = Math.round(width * ratio);
      height = Math.round(height * ratio);
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(video, 0, 0, width, height);
      let dataUrl = canvas.toDataURL('image/jpeg', preserveOriginal ? 0.92 : 0.8);
      if (!preserveOriginal && dataUrl.length > 750_000) {
        dataUrl = canvas.toDataURL('image/jpeg', 0.68);
      }
      onImageChange(dataUrl);
    }
    closeLiveCamera();
  };

  return (
    <div className="hc-surface rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">{title}</h3>
          <p className="text-sm text-slate-600 hc-muted">{subtitle}</p>
        </div>
        {image && !isScanning && (
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onImageChange(null);
            }}
            className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            aria-label={`Retake or clear ${title}`}
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Change
          </button>
        )}
      </div>

      {/* Hidden inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          void handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {liveCameraOpen ? (
        <div className="relative overflow-hidden rounded-2xl bg-slate-950">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-72 object-cover"
          />
          <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={closeLiveCamera}
              className="min-h-[44px] px-4 rounded-xl bg-white/20 text-white text-sm font-semibold backdrop-blur-sm flex items-center gap-1.5"
              aria-label="Close camera"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void captureFromVideo()}
              className="min-h-[48px] px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-sm font-bold shadow-lg flex items-center gap-2"
              aria-label="Capture photo"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Capture Label
            </button>
          </div>
        </div>
      ) : image ? (
        <div className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900 ${compact ? 'h-48' : 'h-64 sm:h-72'}`}>
          <img
            src={image}
            alt={title}
            className={`w-full h-full object-contain transition-opacity duration-200 ${isScanning ? 'opacity-65' : 'opacity-100'}`}
          />
          {isScanning && (
            <>
              {/* Animated scanning laser line */}
              <div className="absolute inset-x-0 top-0 pointer-events-none">
                <div className="animate-scan-beam h-1 w-full bg-emerald-400 shadow-[0_0_18px_4px_rgba(52,211,153,0.9)]" />
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent flex flex-col items-center justify-end p-4 text-center">
                <div className="inline-flex items-center gap-2 rounded-xl bg-slate-900/90 border border-emerald-400/40 px-4 py-2 text-sm font-semibold text-white">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" aria-hidden="true" />
                  <span>{scanningMessages[msgIndex]}</span>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void handleFile(e.dataTransfer.files?.[0]);
          }}
          className={`rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 flex flex-col items-center justify-center text-center px-4 ${compact ? 'py-6' : 'py-8 sm:py-10'}`}
        >
          <p className="text-sm font-medium text-slate-700 mb-4 max-w-xs">
            Hold steady in good light so ingredients and numbers are sharp.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 w-full">
            <button
              type="button"
              onClick={() => void openCamera()}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              aria-label={`Take photo for ${title}`}
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              Take Photo
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              aria-label={`Upload image for ${title}`}
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              Upload Image
            </button>
          </div>
        </div>
      )}

      {(localError || error) && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-rose-950"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-2 flex-1">
              <p className="text-sm font-bold">
                {localError
                  ? 'Could not read that image file'
                  : error?.code === 'UNREADABLE_IMAGE'
                  ? 'Could not read that label clearly'
                  : error?.code === 'MODEL_BUSY'
                  ? 'AI service temporarily busy'
                  : error?.code === 'RATE_LIMITED'
                  ? 'Rate limit temporarily reached'
                  : error?.code === 'QUOTA_EXCEEDED'
                  ? 'Gemini API quota exhausted'
                  : error?.code === 'API_KEY_ERROR' || error?.code === 'API_KEY_MISSING'
                  ? 'Gemini API key needs configuration'
                  : error?.code === 'TIMEOUT'
                  ? 'Analysis timed out'
                  : 'Unable to analyze right now'}
              </p>
              <p className="text-sm text-rose-800">
                {localError || error?.message}
              </p>
              {error?.code === 'UNREADABLE_IMAGE' && (
                <p className="text-xs font-medium text-rose-700 bg-white/70 rounded-lg px-3 py-2">
                  Tip: Hold steady, use good light, fill the frame with the label.
                </p>
              )}
              <div className="flex flex-wrap gap-2 pt-1">
                {onRetry && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => {
                      if (isScanning) return;
                      setLocalError(null);
                      onRetry();
                    }}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center gap-1.5"
                  >
                    {isScanning ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    )}
                    {isScanning ? 'Retrying...' : 'Retry'}
                  </button>
                )}
                {onUseSamples && (
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={onUseSamples}
                    className="min-h-[44px] px-4 rounded-xl bg-white border border-rose-300 hover:bg-rose-100 disabled:opacity-60 text-rose-900 text-sm font-semibold flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    Try Sample Labels
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
