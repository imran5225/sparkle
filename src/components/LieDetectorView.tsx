import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  FileText,
  Flame,
  HelpCircle,
  Info,
  Loader2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppLanguage,
  FrontPackParsedOcr,
  HealthProfileOption,
  LieDetectorAuditReport,
  LieDetectorResult,
  OcrExtractionResult,
  ProductVerificationResult,
} from '../types';
import { UI_COPY } from '../i18n';
import { SAMPLE_LIE_DETECTOR_PRESETS } from '../data/samples';
import { speakText, stopSpeech } from '../utils/nutrition';
import { runFoodLabelOcr } from '../utils/ocrService';
import { downscaleDataUrlForVision } from '../utils/imagePreprocessing';
import { parseFrontPackOcrText } from '../utils/frontClaimParser';
import {
  evaluateMultiSignalProductMatch,
  fuseMultimodalVerification,
  type ServerMultimodalVerifyResponse,
} from '../utils/productIdentity';
import { buildOfflineLieDetectorAudit } from '../utils/lieDetectorBuilder';
import { ScannerBox } from './ScannerBox';
import { ScoreGauge } from './ScoreGauge';
import { ProfileBar } from './ProfileBar';
import { LieDetectorAuditView } from './LieDetectorAuditView';
import { parseSafeJson } from '../api-diagnostic';

interface LieDetectorViewProps {
  profiles: HealthProfileOption[];
  language: AppLanguage;
  onEditProfile: () => void;
}

const ANALYSIS_STAGES = [
  '1. Reading front-pack claims.',
  '2. Extracting back-pack ingredients.',
  '3. Reading nutritional information.',
  '4. Comparing claims using Gemini.',
  '5. Generating the final report.',
] as const;

const SugarCubeIcon: React.FC<{ half?: boolean }> = ({ half = false }) => (
  <span
    className={`inline-flex items-center justify-center w-6 h-6 rounded-md border text-[10px] font-bold ${
      half
        ? 'border-amber-400 bg-amber-100 text-amber-900'
        : 'border-rose-300 bg-white text-rose-700 shadow-2xs'
    }`}
    title={half ? '0.5 tsp sugar' : '1 tsp (4g) sugar'}
    aria-hidden="true"
  >
    {half ? '½' : '1'}
  </span>
);

export const LieDetectorView: React.FC<LieDetectorViewProps> = ({
  profiles,
  language,
  onEditProfile,
}) => {
  const copy = UI_COPY[language];
  const [frontImage, setFrontImage] = useState<string | null>(null);
  const [backImage, setBackImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  // Sample Demo state (preserved)
  const [result, setResult] = useState<LieDetectorResult | null>(null);
  const [selectedSampleId, setSelectedSampleId] = useState<string | null>(null);
  const [showSamplePicker, setShowSamplePicker] = useState(true);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [isRevealing, setIsRevealing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Real OCR + Multimodal Product Verification + Audit state
  const [auditReport, setAuditReport] = useState<LieDetectorAuditReport | null>(null);
  const [frontOcr, setFrontOcr] = useState<OcrExtractionResult | null>(null);
  const [frontParsed, setFrontParsed] = useState<FrontPackParsedOcr | null>(null);
  const [backOcr, setBackOcr] = useState<OcrExtractionResult | null>(null);
  const [isVerifyingProduct, setIsVerifyingProduct] = useState(false);
  const [verification, setVerification] = useState<ProductVerificationResult | null>(null);
  const [manualConfirmed, setManualConfirmed] = useState(false);
  const [isGeminiRunning, setIsGeminiRunning] = useState(false);
  const [geminiError, setGeminiError] = useState<{ code: string; message: string } | null>(null);
  const [mismatchInspectOpen, setMismatchInspectOpen] = useState(false);

  const timersRef = useRef<number[]>([]);
  const isAnalyzingRef = useRef(false);
  const ocrAbortControllerRef = useRef<AbortController | null>(null);
  const verifyAbortControllerRef = useRef<AbortController | null>(null);
  const verifiedPairSignatureRef = useRef<string | null>(null);
  const lastAuditSignatureRef = useRef<string | null>(null);
  const inFlightSignatureRef = useRef<string | null>(null);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => {
      clearTimers();
      stopSpeech();
      ocrAbortControllerRef.current?.abort();
      verifyAbortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!selectedSampleId) return;
    const found = SAMPLE_LIE_DETECTOR_PRESETS.find((p) => p.id === selectedSampleId);
    if (found) {
      setResult(found.results[language]);
    }
  }, [language, selectedSampleId]);

  const clearOcrAuditCache = () => {
    verifyAbortControllerRef.current?.abort();
    verifyAbortControllerRef.current = null;
    setIsVerifyingProduct(false);
    setVerification(null);
    setManualConfirmed(false);
    setAuditReport(null);
    setFrontOcr(null);
    setFrontParsed(null);
    setBackOcr(null);
    setGeminiError(null);
    setMismatchInspectOpen(false);
    verifiedPairSignatureRef.current = null;
    lastAuditSignatureRef.current = null;
  };

  const handleFrontImageChange = (dataUrl: string | null) => {
    setError(null);
    setFrontImage(dataUrl);
    clearOcrAuditCache();
  };

  const handleBackImageChange = (dataUrl: string | null) => {
    setError(null);
    setBackImage(dataUrl);
    clearOcrAuditCache();
  };

  const runProductVerification = async (frontImg: string, backImg: string) => {
    const pairSignature = `${frontImg.length}:${frontImg.slice(0, 64)}|${backImg.length}:${backImg.slice(0, 64)}`;
    if (verifiedPairSignatureRef.current === pairSignature) {
      return;
    }

    verifyAbortControllerRef.current?.abort();
    const controller = new AbortController();
    verifyAbortControllerRef.current = controller;
    verifiedPairSignatureRef.current = pairSignature;

    setIsVerifyingProduct(true);
    setError(null);
    setManualConfirmed(false);

    try {
      const frontRes = await runFoodLabelOcr({
        originalDataUrl: frontImg,
        language: 'eng',
        preprocessOptions: { autoRotate: true, mode: 'auto' },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      const parsedFront = parseFrontPackOcrText(frontRes.rawText);
      setFrontOcr(frontRes);
      setFrontParsed(parsedFront);

      const backRes = await runFoodLabelOcr({
        originalDataUrl: backImg,
        language: 'eng',
        preprocessOptions: { autoRotate: true, mode: 'auto' },
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setBackOcr(backRes);

      // Stage 2-4: OCR Classification -> Product Identification -> Multi-Signal Matching
      const ocrBaseline = evaluateMultiSignalProductMatch(frontRes, parsedFront, backRes);
      console.info('[LieDetector MultiSignal Baseline]', {
        status: ocrBaseline.status,
        front: {
          brand: ocrBaseline.frontIdentity.brandName,
          product: ocrBaseline.frontIdentity.productName,
          variant: ocrBaseline.frontIdentity.variant,
          category: ocrBaseline.frontIdentity.category,
        },
        back: {
          brand: ocrBaseline.backIdentity.brandName,
          product: ocrBaseline.backIdentity.productName,
          variant: ocrBaseline.backIdentity.variant,
          category: ocrBaseline.backIdentity.category,
        },
        matchedSignals: ocrBaseline.matchedSignals,
        conflictingSignals: ocrBaseline.conflictingSignals,
      });
      setVerification(ocrBaseline);

      // Stage 5: Multimodal Gemini visual packaging + logo verification
      try {
        const [visionFront, visionBack] = await Promise.all([
          downscaleDataUrlForVision(frontImg, 1024),
          downscaleDataUrlForVision(backImg, 1024),
        ]);
        if (controller.signal.aborted) return;

        const res = await fetch('/api/verify-product-match', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          signal: controller.signal,
          body: JSON.stringify({
            frontImage: visionFront,
            backImage: visionBack,
            frontOcrText: frontRes.rawText,
            backOcrText: backRes.rawText,
          }),
        });
        if (controller.signal.aborted) return;

        const contentType = (res.headers.get('content-type') || '').toLowerCase();
        const rawText = await res.text();
        const trimmed = rawText.trim();
        const strippedJson = trimmed
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();
        const data = parseSafeJson(strippedJson);

        const isHtmlResponse =
          contentType.includes('text/html') ||
          trimmed.startsWith('<!') ||
          trimmed.startsWith('<html');

        const rawStatus = typeof data?.status === 'string'
          ? data.status.trim().toUpperCase().replace(/[\s\-]+/g, '_')
          : null;
        const frontIdObj = (data?.front_identity ?? data?.frontIdentity) as Record<string, unknown> | undefined;
        const backIdObj = (data?.back_identity ?? data?.backIdentity) as Record<string, unknown> | undefined;

        const isValidVerify =
          data !== null &&
          (rawStatus === 'MATCH_CONFIRMED' ||
            rawStatus === 'POSSIBLE_MATCH' ||
            rawStatus === 'MISMATCH_CONFIRMED' ||
            rawStatus === 'INSUFFICIENT_INFORMATION') &&
          typeof frontIdObj === 'object' &&
          frontIdObj !== null &&
          typeof backIdObj === 'object' &&
          backIdObj !== null;

        console.info('[LieDetector VisualVerify]', {
          httpStatus: res.status,
          contentType,
          isHtmlResponse,
          parsedJson: Boolean(data),
          isValidVerify,
          status: rawStatus,
          errorCode: typeof data?.error === 'string' ? data.error : null,
        });

        if (res.ok && isValidVerify && rawStatus && frontIdObj && backIdObj) {
          const normalizedPayload: ServerMultimodalVerifyResponse = {
            status: rawStatus as ServerMultimodalVerifyResponse['status'],
            front_identity: {
              brand_name: (frontIdObj.brand_name ?? frontIdObj.brandName ?? null) as string | null,
              product_name: (frontIdObj.product_name ?? frontIdObj.productName ?? null) as string | null,
              variant: (frontIdObj.variant ?? null) as string | null,
              category: (frontIdObj.category ?? null) as string | null,
              recognizable_logos: Array.isArray(frontIdObj.recognizable_logos ?? frontIdObj.recognizableLogos)
                ? ((frontIdObj.recognizable_logos ?? frontIdObj.recognizableLogos) as string[])
                : [],
              packaging_text: Array.isArray(frontIdObj.packaging_text ?? frontIdObj.packagingText)
                ? ((frontIdObj.packaging_text ?? frontIdObj.packagingText) as string[])
                : [],
              confidence: (frontIdObj.confidence as 'high' | 'medium' | 'low') || 'medium',
            },
            back_identity: {
              brand_name: (backIdObj.brand_name ?? backIdObj.brandName ?? null) as string | null,
              product_name: (backIdObj.product_name ?? backIdObj.productName ?? null) as string | null,
              variant: (backIdObj.variant ?? null) as string | null,
              category: (backIdObj.category ?? null) as string | null,
              packaging_text: Array.isArray(backIdObj.packaging_text ?? backIdObj.packagingText)
                ? ((backIdObj.packaging_text ?? backIdObj.packagingText) as string[])
                : [],
              confidence: (backIdObj.confidence as 'high' | 'medium' | 'low') || 'medium',
            },
            matched_signals: Array.isArray(data.matched_signals ?? data.matchedSignals)
              ? ((data.matched_signals ?? data.matchedSignals) as string[])
              : [],
            conflicting_signals: Array.isArray(data.conflicting_signals ?? data.conflictingSignals)
              ? ((data.conflicting_signals ?? data.conflictingSignals) as string[])
              : [],
            reason:
              typeof data.reason === 'string' && data.reason.trim()
                ? data.reason.trim()
                : 'Visual and OCR product verification completed.',
          };

          const fused = fuseMultimodalVerification(ocrBaseline, normalizedPayload);
          setVerification(fused);
        } else {
          const fallbackNote =
            typeof data?.message === 'string' && data.message.trim()
              ? data.message
              : isHtmlResponse
              ? `Visual verification route returned HTML instead of JSON (HTTP ${res.status}); using multi-signal OCR matching.`
              : res.ok
              ? `Gemini visual response format was incomplete (HTTP ${res.status}); using multi-signal OCR matching.`
              : `Gemini visual verification unavailable (HTTP ${res.status}); using multi-signal OCR matching.`;
          setVerification({
            ...ocrBaseline,
            geminiWarning: fallbackNote,
          });
        }
      } catch (visionErr) {
        if (visionErr instanceof DOMException && visionErr.name === 'AbortError') return;
        console.warn('[LieDetector VisualVerify Exception]', visionErr);
        setVerification({
          ...ocrBaseline,
          geminiWarning:
            'Could not reach Gemini visual verification; using local multi-signal OCR matching.',
        });
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      verifiedPairSignatureRef.current = null;
      setVerification(null);
      setError({
        code: 'OCR_FAILED',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Could not inspect the uploaded label photos. Please try clearer photos.',
      });
    } finally {
      if (verifyAbortControllerRef.current === controller) {
        verifyAbortControllerRef.current = null;
      }
      if (!controller.signal.aborted) {
        setIsVerifyingProduct(false);
      }
    }
  };

  // Automatically verify front + back product match whenever both images are uploaded
  useEffect(() => {
    if (!frontImage || !backImage || auditReport || result) return;
    void runProductVerification(frontImage, backImage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frontImage, backImage]);

  const cancelAnalysis = () => {
    ocrAbortControllerRef.current?.abort();
    ocrAbortControllerRef.current = null;
    isAnalyzingRef.current = false;
    setIsAnalyzing(false);
    setAnalysisStage(0);
    setIsGeminiRunning(false);
  };

  const requestGeminiVerification = async (
    frontRes: OcrExtractionResult,
    parsedFront: FrontPackParsedOcr,
    backRes: OcrExtractionResult,
    offlineFallback: LieDetectorAuditReport,
    forceRetry = false,
    activeVerification: ProductVerificationResult | null = verification,
    isManuallyConfirmed = manualConfirmed
  ): Promise<{ report: LieDetectorAuditReport | null; mismatchReason: string | null }> => {
    const signature = `${frontRes.rawText}|${backRes.rawText}|${profiles.join(',')}|${language}|${isManuallyConfirmed}`;
    if (!forceRetry && inFlightSignatureRef.current === signature) {
      return { report: offlineFallback, mismatchReason: null };
    }
    if (!forceRetry && lastAuditSignatureRef.current === signature && auditReport?.source === 'gemini_from_ocr') {
      return { report: auditReport, mismatchReason: null };
    }

    inFlightSignatureRef.current = signature;
    setIsGeminiRunning(true);
    setGeminiError(null);

    try {
      const res = await fetch('/api/lie-detector-ocr', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          frontOcrText: frontRes.rawText,
          backOcrText: backRes.rawText,
          frontParsed: parsedFront,
          backSections: backRes.sections,
          verifiedIdentity: activeVerification
            ? {
                status: activeVerification.status,
                front: activeVerification.frontIdentity,
                back: activeVerification.backIdentity,
              }
            : null,
          manualConfirmed: isManuallyConfirmed,
          profiles,
          language,
        }),
      });
      const rawText = await res.text();
      const trimmed = rawText.trim();
      const data = parseSafeJson(trimmed);
      const isValidAudit =
        data !== null &&
        typeof data.product_match === 'object' &&
        data.product_match !== null &&
        typeof data.overall_assessment === 'object' &&
        data.overall_assessment !== null &&
        Array.isArray(data.claims) &&
        typeof data.nutrition_section === 'object' &&
        data.nutrition_section !== null;

      if (!res.ok || !isValidAudit) {
        setGeminiError({
          code: typeof data?.error === 'string' ? data.error : `HTTP_${res.status}`,
          message:
            typeof data?.message === 'string'
              ? data.message
              : trimmed.startsWith('<')
              ? `Server returned an unexpected HTML page (HTTP ${res.status}).`
              : `Gemini claim verification failed (HTTP ${res.status}).`,
        });
        lastAuditSignatureRef.current = signature;
        return { report: offlineFallback, mismatchReason: null };
      }

      const geminiReport = data as unknown as LieDetectorAuditReport;
      if (!geminiReport.product_match.is_match && !isManuallyConfirmed) {
        return {
          report: null,
          mismatchReason:
            geminiReport.product_match.mismatch_reason ||
            'The front and back labels appear to belong to different products. Please verify and upload matching images.',
        };
      }

      // Preserve clean verified product name and client OCR quality warnings
      const mergedWarnings = Array.from(
        new Set([...(offlineFallback.ocr_warnings || []), ...(geminiReport.ocr_warnings || [])])
      );
      const finalReport: LieDetectorAuditReport = {
        ...geminiReport,
        product_match: {
          ...geminiReport.product_match,
          is_match: true,
        },
        overall_assessment: {
          ...geminiReport.overall_assessment,
          product_name:
            geminiReport.overall_assessment.product_name &&
            !/trade\s*mark|american style fill/i.test(geminiReport.overall_assessment.product_name)
              ? geminiReport.overall_assessment.product_name
              : offlineFallback.overall_assessment.product_name,
        },
        ocr_warnings: mergedWarnings,
      };
      lastAuditSignatureRef.current = signature;
      return { report: finalReport, mismatchReason: null };
    } catch {
      setGeminiError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach the Gemini verification service. Offline OCR results are preserved.',
      });
      return { report: offlineFallback, mismatchReason: null };
    } finally {
      if (inFlightSignatureRef.current === signature) {
        inFlightSignatureRef.current = null;
      }
      setIsGeminiRunning(false);
    }
  };

  const canAnalyzeProduct =
    Boolean(frontImage && backImage) &&
    !isVerifyingProduct &&
    !isAnalyzing &&
    verification !== null &&
    (verification.status === 'MATCH_CONFIRMED' ||
      ((verification.status === 'POSSIBLE_MATCH' ||
        verification.status === 'INSUFFICIENT_INFORMATION') &&
        manualConfirmed));

  const runLieDetector = async () => {
    if (!frontImage || !backImage || isAnalyzing || isAnalyzingRef.current || !canAnalyzeProduct) {
      return;
    }
    isAnalyzingRef.current = true;
    setIsAnalyzing(true);
    setError(null);
    setGeminiError(null);
    setSelectedSampleId(null);
    setResult(null);
    setAuditReport(null);
    setMismatchInspectOpen(false);
    clearTimers();
    setRevealedCount(0);
    setIsRevealing(false);

    ocrAbortControllerRef.current?.abort();
    const controller = new AbortController();
    ocrAbortControllerRef.current = controller;

    try {
      // Stage 1: Reading front-pack claims (reuse cached OCR if already scanned)
      setAnalysisStage(1);
      const frontRes =
        frontOcr ??
        (await runFoodLabelOcr({
          originalDataUrl: frontImage,
          language: 'eng',
          preprocessOptions: { autoRotate: true, mode: 'auto' },
          signal: controller.signal,
        }));
      if (controller.signal.aborted) return;
      const parsedFront = frontParsed ?? parseFrontPackOcrText(frontRes.rawText);
      if (!frontOcr) setFrontOcr(frontRes);
      if (!frontParsed) setFrontParsed(parsedFront);

      // Stage 2: Extracting back-pack ingredients
      setAnalysisStage(2);
      const backRes =
        backOcr ??
        (await runFoodLabelOcr({
          originalDataUrl: backImage,
          language: 'eng',
          preprocessOptions: { autoRotate: true, mode: 'auto' },
          signal: controller.signal,
        }));
      if (controller.signal.aborted) return;
      if (!backOcr) setBackOcr(backRes);

      // Stage 3: Reading nutritional information + confirming product verification
      setAnalysisStage(3);
      const activeVerification =
        verification ?? evaluateMultiSignalProductMatch(frontRes, parsedFront, backRes);
      if (activeVerification.status === 'MISMATCH_CONFIRMED') {
        setVerification(activeVerification);
        return;
      }

      const offlineAudit = buildOfflineLieDetectorAudit(
        frontRes,
        parsedFront,
        backRes,
        profiles,
        activeVerification,
        manualConfirmed
      );

      // Stage 4: Comparing claims using Gemini
      setAnalysisStage(4);
      const { report: verifiedReport, mismatchReason } = await requestGeminiVerification(
        frontRes,
        parsedFront,
        backRes,
        offlineAudit,
        false,
        activeVerification,
        manualConfirmed
      );
      if (controller.signal.aborted) return;

      if (mismatchReason) {
        setVerification({
          ...activeVerification,
          status: 'MISMATCH_CONFIRMED',
          reason: mismatchReason,
          requiresManualConfirmation: false,
          canProceedToClaimAnalysis: false,
        });
        return;
      }

      // Stage 5: Generating the final report
      setAnalysisStage(5);
      setAuditReport(verifiedReport ?? offlineAudit);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setError({
        code: 'OCR_FAILED',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Could not read text from the uploaded label photos. Please try clearer photos.',
      });
    } finally {
      if (ocrAbortControllerRef.current === controller) {
        ocrAbortControllerRef.current = null;
      }
      isAnalyzingRef.current = false;
      setIsAnalyzing(false);
      setAnalysisStage(0);
    }
  };

  const handleRetryGemini = async () => {
    if (!frontOcr || !frontParsed || !backOcr || isGeminiRunning) return;
    const offlineFallback =
      auditReport ??
      buildOfflineLieDetectorAudit(
        frontOcr,
        frontParsed,
        backOcr,
        profiles,
        verification,
        manualConfirmed
      );
    const { report: verifiedReport, mismatchReason } = await requestGeminiVerification(
      frontOcr,
      frontParsed,
      backOcr,
      offlineFallback,
      true,
      verification,
      manualConfirmed
    );
    if (mismatchReason) {
      setAuditReport(null);
      if (verification) {
        setVerification({
          ...verification,
          status: 'MISMATCH_CONFIRMED',
          reason: mismatchReason,
          requiresManualConfirmation: false,
          canProceedToClaimAnalysis: false,
        });
      }
      return;
    }
    if (verifiedReport) {
      setAuditReport(verifiedReport);
    }
  };

  const loadSampleLieDetector = (presetId: string = SAMPLE_LIE_DETECTOR_PRESETS[0].id) => {
    const found =
      SAMPLE_LIE_DETECTOR_PRESETS.find((p) => p.id === presetId) ??
      SAMPLE_LIE_DETECTOR_PRESETS[0];
    clearTimers();
    stopSpeech();
    setIsSpeaking(false);
    setError(null);
    setFrontImage(null);
    setBackImage(null);
    clearOcrAuditCache();
    setSelectedSampleId(found.id);
    setResult(found.results[language]);
    setRevealedCount(0);
    setIsRevealing(false);
  };

  const startRevealAnimation = () => {
    if (!result) return;
    clearTimers();
    setRevealedCount(0);
    setIsRevealing(true);

    result.claims.forEach((_, idx) => {
      const t = window.setTimeout(() => {
        setRevealedCount(idx + 1);
        if (idx === result.claims.length - 1) {
          setIsRevealing(false);
        }
      }, (idx + 1) * 800);
      timersRef.current.push(t);
    });
  };

  const toggleSpeak = () => {
    if (!result) return;
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    const text = `Honesty score ${result.honesty_score} out of 100. ${result.summary} Full pack contains ${result.sugar_teaspoons_per_pack} teaspoons of sugar and ${result.full_pack_nutrition.energy_kcal} calories.`;
    speakText(
      text,
      language,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false)
    );
  };

  const renderSugarCubes = (teaspoons: number) => {
    const whole = Math.floor(teaspoons);
    const hasHalf = teaspoons - whole >= 0.35;
    const cappedWhole = Math.min(whole, 18);
    const cubes = Array.from({ length: cappedWhole }, (_, i) => (
      <SugarCubeIcon key={i} />
    ));
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {cubes}
        {hasHalf && <SugarCubeIcon half />}
        {whole > 18 && (
          <span className="text-xs font-bold text-rose-700 ml-1">+{whole - 18} more</span>
        )}
        {teaspoons === 0 && (
          <span className="text-xs font-semibold text-emerald-700">0 teaspoons</span>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <ProfileBar profiles={profiles} language={language} onEdit={onEditProfile} />

      {auditReport ? (
        <LieDetectorAuditView
          report={auditReport}
          frontOcr={frontOcr}
          frontParsed={frontParsed}
          backOcr={backOcr}
          isGeminiRunning={isGeminiRunning}
          geminiError={geminiError}
          onRetryGemini={() => void handleRetryGemini()}
          onNewCheck={() => {
            clearTimers();
            stopSpeech();
            setIsSpeaking(false);
            setSelectedSampleId(null);
            setResult(null);
            setError(null);
            clearOcrAuditCache();
          }}
        />
      ) : !result ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {copy.lieDetectorBtn}
              </h2>
              <p className="text-sm text-slate-600 hc-muted">
                Upload the front marketing side and back nutrition side, or choose a packaged food product below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowSamplePicker((prev) => !prev)}
              aria-expanded={showSamplePicker}
              className="min-h-[44px] px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              {showSamplePicker ? 'Hide Sample Products' : 'Choose Sample Product'}
            </button>
          </div>

          {showSamplePicker && (
            <section className="hc-surface rounded-3xl border border-emerald-200 bg-white p-4 sm:p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-slate-900">
                  Choose a Sample Product to Inspect
                </h3>
                <span className="text-xs text-slate-500">
                  Instant claim audit without uploading photos
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {SAMPLE_LIE_DETECTOR_PRESETS.map((preset) => {
                  const tone =
                    preset.badge === 'Honest'
                      ? 'border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-950'
                      : preset.badge === 'Mixed'
                      ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-100/70 text-amber-950'
                      : 'border-rose-300 bg-rose-50/70 hover:bg-rose-100/70 text-rose-950';
                  const tag =
                    preset.badge === 'Honest'
                      ? 'bg-emerald-600 text-white'
                      : preset.badge === 'Mixed'
                      ? 'bg-amber-600 text-white'
                      : 'bg-rose-600 text-white';

                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => loadSampleLieDetector(preset.id)}
                      className={`rounded-2xl border p-3.5 text-left transition-colors ${tone}`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className={`text-xs font-extrabold px-2 py-0.5 rounded-md ${tag}`}>
                          {preset.badge}
                        </span>
                        <span className="text-xs font-mono-num font-bold">
                          {preset.results[language].honesty_score}/100
                        </span>
                      </div>
                      <div className="font-extrabold text-sm">{preset.label}</div>
                      <div className="text-xs opacity-80 mt-1">{preset.subtitle}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ScannerBox
              title="Step 1 · Front of Pack"
              subtitle="Capture marketing claims, badges, and front headlines"
              image={frontImage}
              onImageChange={handleFrontImageChange}
              isScanning={isVerifyingProduct || (isAnalyzing && analysisStage === 1)}
              scanningMessages={[
                'Identifying brand & logo...',
                'Reading front-pack claims...',
                'Detecting variant & category...',
              ]}
              compact
              preserveOriginal
            />

            <ScannerBox
              title="Step 2 · Back of Pack"
              subtitle="Capture ingredients list and nutrition table"
              image={backImage}
              onImageChange={handleBackImageChange}
              isScanning={isVerifyingProduct || (isAnalyzing && analysisStage >= 2)}
              scanningMessages={[
                'Extracting brand & category...',
                'Filtering trademark boilerplate...',
                'Reading ingredients & nutrition...',
              ]}
              error={error}
              onRetry={() => {
                if (frontImage && backImage) {
                  verifiedPairSignatureRef.current = null;
                  void runProductVerification(frontImage, backImage);
                }
              }}
              onUseSamples={() => {
                setShowSamplePicker(true);
                loadSampleLieDetector(SAMPLE_LIE_DETECTOR_PRESETS[0].id);
              }}
              compact
              preserveOriginal
            />
          </div>

          {frontImage && backImage && isVerifyingProduct && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 flex items-center gap-3 text-sm font-semibold text-emerald-950"
            >
              <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />
              <span>
                Verifying whether both photos belong to the same food packet (OCR + visual identification)...
              </span>
            </div>
          )}

          {frontImage && backImage && !isVerifyingProduct && verification && (
            <section
              aria-label="Product Verification Status"
              className={`hc-surface rounded-2xl border p-4 sm:p-5 space-y-3 ${
                verification.status === 'MATCH_CONFIRMED'
                  ? 'border-emerald-300 bg-emerald-50/60 text-emerald-950'
                  : verification.status === 'MISMATCH_CONFIRMED'
                  ? 'border-rose-300 bg-rose-50 text-rose-950'
                  : 'border-amber-300 bg-amber-50/70 text-amber-950'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  {verification.status === 'MATCH_CONFIRMED' ? (
                    <ShieldCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : verification.status === 'MISMATCH_CONFIRMED' ? (
                    <XCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : verification.status === 'POSSIBLE_MATCH' ? (
                    <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  ) : (
                    <HelpCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm sm:text-base font-extrabold">
                        {verification.status === 'MATCH_CONFIRMED'
                          ? 'Match Confirmed'
                          : verification.status === 'MISMATCH_CONFIRMED'
                          ? 'Mismatch Confirmed — Verification Stopped'
                          : verification.status === 'POSSIBLE_MATCH'
                          ? 'Possible Match — Confirmation Required'
                          : 'Insufficient Information — Upload Clearer Images or Confirm'}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-white/80 border border-black/10">
                        {verification.geminiUsed ? 'OCR + Visual AI' : 'Multi-signal OCR'}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm leading-relaxed opacity-90">
                      {verification.reason}
                    </p>
                  </div>
                </div>

                {(frontOcr || backOcr) && (
                  <button
                    type="button"
                    onClick={() => setMismatchInspectOpen((prev) => !prev)}
                    className="min-h-[36px] px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{mismatchInspectOpen ? 'Hide Extracted Text' : 'View Extracted Text'}</span>
                  </button>
                )}
              </div>

              {/* Identified Product Signals (Front vs Back) */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-white/90 border border-black/10 p-3 space-y-1">
                  <div className="font-extrabold text-slate-900">Front Image Identified</div>
                  <div>
                    <span className="text-slate-500">Brand: </span>
                    <strong className="text-slate-900">
                      {verification.frontIdentity.brandName ?? 'Not clearly read'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Product: </span>
                    <strong className="text-slate-900">
                      {verification.frontIdentity.productName ?? 'Not clearly read'}
                    </strong>
                  </div>
                  {verification.frontIdentity.variant && (
                    <div>
                      <span className="text-slate-500">Variant: </span>
                      <strong className="text-slate-900">{verification.frontIdentity.variant}</strong>
                    </div>
                  )}
                  {verification.frontIdentity.recognizableLogos.length > 0 && (
                    <div>
                      <span className="text-slate-500">Logos: </span>
                      <span className="text-slate-800">
                        {verification.frontIdentity.recognizableLogos.join(', ')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-xl bg-white/90 border border-black/10 p-3 space-y-1">
                  <div className="font-extrabold text-slate-900">Back Image Identified</div>
                  <div>
                    <span className="text-slate-500">Brand: </span>
                    <strong className="text-slate-900">
                      {verification.backIdentity.brandName ?? 'Not clearly read'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500">Product: </span>
                    <strong className="text-slate-900">
                      {verification.backIdentity.productName ?? 'Not clearly read'}
                    </strong>
                  </div>
                  {verification.backIdentity.variant && (
                    <div>
                      <span className="text-slate-500">Variant: </span>
                      <strong className="text-slate-900">{verification.backIdentity.variant}</strong>
                    </div>
                  )}
                </div>
              </div>

              {verification.geminiWarning && (
                <p className="text-xs text-slate-600">{verification.geminiWarning}</p>
              )}

              {/* Manual confirmation prompt ONLY when uncertain (never on confirmed mismatch) */}
              {verification.status !== 'MISMATCH_CONFIRMED' &&
                verification.requiresManualConfirmation && (
                  <div className="rounded-xl bg-white border border-amber-300 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs sm:text-sm font-bold text-slate-900">
                      Are these the front and back images of the same food packet?
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setManualConfirmed((prev) => !prev)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition-colors ${
                          manualConfirmed
                            ? 'bg-emerald-600 border-emerald-600 text-white'
                            : 'bg-amber-600 hover:bg-amber-700 border-amber-600 text-white'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{manualConfirmed ? 'Confirmed Same Packet' : 'Confirm Same Packet'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFrontImage(null);
                          setBackImage(null);
                          clearOcrAuditCache();
                        }}
                        className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                      >
                        Replace Images
                      </button>
                    </div>
                  </div>
                )}

              {verification.status === 'MISMATCH_CONFIRMED' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setFrontImage(null);
                      setBackImage(null);
                      clearOcrAuditCache();
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Upload Matching Photos</span>
                  </button>
                </div>
              )}

              {mismatchInspectOpen && (frontOcr || backOcr) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-black/10">
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Front OCR ({frontOcr?.confidence ?? 0}% confidence)
                    </div>
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-2.5 font-mono-num text-xs text-slate-800">
                      {frontOcr?.rawText || '(No text extracted)'}
                    </pre>
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900 mb-1">
                      Back OCR ({backOcr?.confidence ?? 0}% confidence)
                    </div>
                    <pre className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white p-2.5 font-mono-num text-xs text-slate-800">
                      {backOcr?.rawText || '(No text extracted)'}
                    </pre>
                  </div>
                </div>
              )}
            </section>
          )}

          <button
            type="button"
            disabled={!canAnalyzeProduct}
            onClick={() => void runLieDetector()}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-600 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            {isAnalyzing || isVerifyingProduct ? (
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
            ) : (
              <Eye className="w-5 h-5" aria-hidden="true" />
            )}
            {isVerifyingProduct
              ? 'Verifying Product Match...'
              : isAnalyzing
              ? 'Analyzing Product Claims...'
              : verification?.status === 'MISMATCH_CONFIRMED'
              ? 'Analyze Product Disabled — Mismatch Detected'
              : (verification?.status === 'POSSIBLE_MATCH' ||
                  verification?.status === 'INSUFFICIENT_INFORMATION') &&
                !manualConfirmed
              ? 'Confirm Same Packet Above to Analyze'
              : 'Analyze Product'}
          </button>

          {isAnalyzing && (
            <section
              role="status"
              aria-live="polite"
              aria-label="Product Claim Analysis Progress"
              className="hc-surface rounded-2xl border border-emerald-200 bg-white p-4 sm:p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-slate-900">
                  Verification Progress
                </span>
                <button
                  type="button"
                  onClick={cancelAnalysis}
                  className="min-h-[34px] px-3 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>
              <ol className="space-y-2">
                {ANALYSIS_STAGES.map((label, idx) => {
                  const stepNum = idx + 1;
                  const isDone = analysisStage > stepNum;
                  const isCurrent = analysisStage === stepNum;
                  return (
                    <li
                      key={label}
                      className={`flex items-center gap-2.5 text-sm rounded-xl px-3 py-2 border ${
                        isCurrent
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-950 font-bold'
                          : isDone
                          ? 'border-emerald-100 bg-emerald-50/40 text-emerald-800 font-semibold'
                          : 'border-slate-100 bg-slate-50/60 text-slate-400'
                      }`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                      ) : isCurrent ? (
                        <Loader2 className="w-4 h-4 text-emerald-600 animate-spin shrink-0" aria-hidden="true" />
                      ) : (
                        <span className="w-4 h-4 rounded-full border border-slate-300 shrink-0" aria-hidden="true" />
                      )}
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ol>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Honesty Score Header */}
          <div className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
            <div className="space-y-3 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                  Claim vs. Label Audit
                </span>
                {selectedSampleId && (
                  <>
                    <span className="text-xs font-bold text-slate-700 bg-slate-100 border border-slate-300 px-2.5 py-1 rounded-lg">
                      Sample Demo Data
                    </span>
                    <select
                      aria-label="Switch sample product in Lie Detector"
                      value={selectedSampleId}
                      onChange={(e) => loadSampleLieDetector(e.target.value)}
                      className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-bold text-slate-800"
                    >
                      {SAMPLE_LIE_DETECTOR_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          Product: {preset.label}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {result.summary}
              </h2>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={startRevealAnimation}
                  disabled={isRevealing}
                  className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm flex items-center gap-2 transition-colors shadow-sm"
                >
                  <Flame className="w-4 h-4" aria-hidden="true" />
                  {revealedCount === 0
                    ? copy.revealTruth
                    : isRevealing
                    ? 'Revealing...'
                    : 'Replay truth reveal'}
                </button>
                <button
                  type="button"
                  onClick={toggleSpeak}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 font-semibold text-sm flex items-center gap-2"
                >
                  {isSpeaking ? (
                    <VolumeX className="w-4 h-4 text-rose-600" aria-hidden="true" />
                  ) : (
                    <Volume2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  )}
                  {isSpeaking ? copy.stopReading : copy.readAloud}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearTimers();
                    stopSpeech();
                    setIsSpeaking(false);
                    setSelectedSampleId(null);
                    setResult(null);
                  }}
                  className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm flex items-center gap-1.5"
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  New Check
                </button>
              </div>
            </div>

            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 flex items-center justify-center">
              <ScoreGauge score={result.honesty_score} label="Honesty Score" />
            </div>
          </div>

          {/* Claims Cards with Stamp-Slam Reveal */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-slate-900">
                Front-of-Pack Claims ({result.claims.length})
              </h3>
              {revealedCount < result.claims.length && !isRevealing && (
                <button
                  type="button"
                  onClick={() => setRevealedCount(result.claims.length)}
                  className="text-xs font-bold text-emerald-700 hover:underline min-h-[36px] px-2"
                >
                  Show all now
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {result.claims.map((item, idx) => {
                const isStamped = idx < revealedCount;
                const styles =
                  item.verdict === 'True'
                    ? {
                        card: 'border-emerald-300 bg-emerald-50/70',
                        stamp: 'border-emerald-700 text-emerald-800 bg-emerald-100',
                        Icon: CheckCircle2,
                      }
                    : item.verdict === 'Misleading'
                    ? {
                        card: 'border-amber-300 bg-amber-50/70',
                        stamp: 'border-amber-700 text-amber-800 bg-amber-100',
                        Icon: AlertTriangle,
                      }
                    : {
                        card: 'border-rose-300 bg-rose-50/70',
                        stamp: 'border-rose-700 text-rose-800 bg-rose-100',
                        Icon: XCircle,
                      };
                const StampIcon = styles.Icon;

                return (
                  <div
                    key={idx}
                    className={`relative rounded-2xl border p-4 transition-colors duration-200 ${
                      isStamped ? styles.card : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold text-slate-500">
                          Front claim #{idx + 1}
                        </span>
                        <h4 className="text-base font-extrabold text-slate-900 mt-0.5">
                          "{item.claim}"
                        </h4>
                      </div>

                      {isStamped ? (
                        <div
                          className={`animate-stamp-slam shrink-0 border-2 rounded-lg px-2.5 py-1 text-xs font-black tracking-wider uppercase flex items-center gap-1 shadow-xs ${styles.stamp}`}
                        >
                          <StampIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          {item.verdict.toUpperCase()}
                        </div>
                      ) : (
                        <span className="shrink-0 rounded-lg border border-dashed border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-400">
                          Pending reveal
                        </span>
                      )}
                    </div>

                    <p
                      className={`mt-3 text-sm leading-relaxed transition-opacity duration-200 ${
                        isStamped ? 'text-slate-800 opacity-100' : 'text-slate-400 opacity-60'
                      }`}
                    >
                      {isStamped
                        ? item.evidence
                        : 'Click "Reveal the truth" to stamp this claim against the back label.'}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>

          {/* SUGAR SPLITTING DETECTOR + SERVING-SIZE TRAP */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Sugar Splitting */}
            <section className="hc-surface rounded-3xl border border-rose-200 bg-rose-50/40 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-slate-900">
                  Sugar Splitting Detector
                </h3>
                <span className="font-mono-num text-xs font-bold text-rose-800 bg-rose-100 px-2.5 py-1 rounded-lg">
                  {result.sugar_names_found.length} aliases found
                </span>
              </div>

              {result.sugar_names_found.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {result.sugar_names_found.map((sugarName, idx) => (
                    <span
                      key={idx}
                      className="rounded-xl border border-rose-200 bg-white px-3 py-1.5 text-xs font-bold text-rose-900"
                    >
                      {sugarName}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-emerald-800 font-medium">
                  No hidden sugar aliases detected.
                </p>
              )}

              <div className="space-y-3 pt-1">
                <div className="rounded-2xl bg-white border border-rose-100 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                    <span>Per Serving (1 cube = 1 tsp / 4g)</span>
                    <span className="font-mono-num text-rose-700">
                      {result.sugar_teaspoons_per_serving} tsp
                    </span>
                  </div>
                  {renderSugarCubes(result.sugar_teaspoons_per_serving)}
                </div>

                <div className="rounded-2xl bg-white border border-rose-200 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-900">
                    <span>Full Pack Total Sugar</span>
                    <span className="font-mono-num text-rose-700">
                      {result.sugar_teaspoons_per_pack} tsp ({result.full_pack_nutrition.sugar_g}g)
                    </span>
                  </div>
                  {renderSugarCubes(result.sugar_teaspoons_per_pack)}
                </div>
              </div>
            </section>

            {/* Serving-Size Trap */}
            <section className="hc-surface rounded-3xl border border-amber-200 bg-amber-50/40 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-amber-700" aria-hidden="true" />
                <h3 className="text-base font-extrabold text-slate-900">Serving-Size Trap</h3>
              </div>

              <div className="rounded-2xl bg-white border border-amber-200 p-4 text-sm text-slate-800 leading-relaxed">
                Front labels highlight small single-serving numbers, but if you finish the whole pack you actually consume{' '}
                <strong className="font-mono-num text-amber-900">
                  {result.full_pack_nutrition.energy_kcal} kcal
                </strong>{' '}
                and{' '}
                <strong className="font-mono-num text-rose-700">
                  {result.full_pack_nutrition.sugar_g}g sugar
                </strong>
                .
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
                  <div className="text-xs font-semibold text-slate-500">Full Pack Calories</div>
                  <div className="text-xl font-extrabold font-mono-num text-slate-900 mt-1">
                    {result.full_pack_nutrition.energy_kcal} kcal
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
                  <div className="text-xs font-semibold text-slate-500">Full Pack Sugar</div>
                  <div className="text-xl font-extrabold font-mono-num text-rose-700 mt-1">
                    {result.full_pack_nutrition.sugar_g} g
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
                  <div className="text-xs font-semibold text-slate-500">Full Pack Sodium</div>
                  <div className="text-xl font-extrabold font-mono-num text-slate-900 mt-1">
                    {result.full_pack_nutrition.sodium_mg} mg
                  </div>
                </div>
                <div className="rounded-2xl bg-white border border-slate-200 p-3.5">
                  <div className="text-xs font-semibold text-slate-500">Full Pack Fat</div>
                  <div className="text-xl font-extrabold font-mono-num text-slate-900 mt-1">
                    {result.full_pack_nutrition.fat_g} g
                  </div>
                </div>
              </div>
            </section>
          </div>

          <p className="text-xs text-slate-500 flex items-center gap-1.5 justify-center pt-1">
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{copy.disclaimer}</span>
          </p>
        </div>
      )}
    </div>
  );
};
