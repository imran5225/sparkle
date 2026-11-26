import React, { useEffect, useRef, useState } from 'react';
import { onIdTokenChanged, type User } from 'firebase/auth';
import {
  AlertCircle,
  Camera,
  Check,
  Contrast,
  Eye,
  History,
  Home,
  Languages,
  LogIn,
  LogOut,
  Scale,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AppLanguage,
  DailyTrackingData,
  FoodHealthReport,
  HealthProfileOption,
  HistoryItem,
  OcrExtractionResult,
  OcrLanguageCode,
  OcrPreprocessOptions,
  OcrStructuredSections,
  ScanResult,
} from './types';
import { LANGUAGES, PROFILE_LABELS, PROFILE_OPTIONS, UI_COPY } from './i18n';
import { SAMPLE_LABELS } from './data/samples';
import {
  auth,
  clearUserScansInFirestore,
  ensureDailyTrackingInitialized,
  getTodayDateKey,
  saveScanWithDailyTracking,
  signOutUser,
  subscribeDailyTracking,
  subscribeUserPreferences,
  subscribeUserScans,
  syncUserPreferences,
} from './firebase';
import { compressImageFile, getEstimatedServingNutrition } from './utils/nutrition';
import { runFoodLabelOcr, terminateOcrWorker, type OcrProgressUpdate } from './utils/ocrService';
import {
  buildOfflineFoodHealthReport,
  foodHealthReportToScanResult,
} from './utils/foodHealthBuilder';
import { parseSafeJson, runScanEndpointDiagnostic } from './api-diagnostic';
import { LoginPage } from './components/LoginPage';
import { ScannerBox } from './components/ScannerBox';
import { OcrResultView } from './components/OcrResultView';
import { FoodHealthReportView } from './components/FoodHealthReportView';
import { ScanResultView } from './components/ScanResultView';
import { LieDetectorView } from './components/LieDetectorView';
import { CompareView } from './components/CompareView';
import { HistoryView } from './components/HistoryView';

const GUEST_PROFILES_KEY = 'smartpack_guest_profiles_v1';
const GUEST_HISTORY_KEY = 'smartpack_guest_history_v1';
const GUEST_LANG_KEY = 'smartpack_guest_language_v1';

function readGuestLanguage(): AppLanguage {
  const saved = localStorage.getItem(GUEST_LANG_KEY);
  return saved === 'Tamil' || saved === 'Hindi' || saved === 'English' ? saved : 'English';
}

function readGuestProfiles(): HealthProfileOption[] {
  try {
    const raw = localStorage.getItem(GUEST_PROFILES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return ['None'];
}

function readGuestHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(GUEST_HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [asyncError, setAsyncError] = useState<Error | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [language, setLanguage] = useState<AppLanguage>(readGuestLanguage);
  const [profiles, setProfiles] = useState<HealthProfileOption[]>(readGuestProfiles);
  const [highContrast, setHighContrast] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>(readGuestHistory);

  // Scan tab state (Stage 1: OCR, Stage 2: Gemini Food Health Interpretation)
  const [scanImage, setScanImage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<{ code: string; message: string } | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [foodHealthReport, setFoodHealthReport] = useState<FoodHealthReport | null>(null);
  const [isSampleResult, setIsSampleResult] = useState(false);
  const [showSamplePicker, setShowSamplePicker] = useState(false);
  const [showExtractedText, setShowExtractedText] = useState(false);

  const [ocrLanguage, setOcrLanguage] = useState<OcrLanguageCode>('eng');
  const [ocrPreprocessOptions, setOcrPreprocessOptions] = useState<OcrPreprocessOptions>({
    crop: null,
    rotationDeg: 0,
    autoRotate: true,
    mode: 'auto',
  });
  const [isOcrRunning, setIsOcrRunning] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<OcrProgressUpdate | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrResult, setOcrResult] = useState<OcrExtractionResult | null>(null);
  const [ocrEditedText, setOcrEditedText] = useState('');

  const isScanningRef = useRef(false);
  const isOcrRunningRef = useRef(false);
  const ocrAbortControllerRef = useRef<AbortController | null>(null);
  const lastAnalyzedSignatureRef = useRef<string | null>(null);
  const scanSavedForCurrentImageRef = useRef(false);
  const prevUidRef = useRef<string | null>(null);

  // Compare initial pair
  const [compareLeft, setCompareLeft] = useState<ScanResult | null>(null);
  const [dailyTracking, setDailyTracking] = useState<DailyTrackingData | null>(null);

  useEffect(() => {
    return () => {
      ocrAbortControllerRef.current?.abort();
      void terminateOcrWorker();
    };
  }, []);

  if (asyncError) {
    throw asyncError;
  }

  useEffect(() => {
    console.log('[SmartPack Auth] Subscribing to onIdTokenChanged...');
    const unsub = onIdTokenChanged(auth, (firebaseUser) => {
      const nextUid = firebaseUser?.uid ?? null;
      const prevUid = prevUidRef.current;
      prevUidRef.current = nextUid;

      console.log(
        '[SmartPack Auth] Auth state updated:',
        firebaseUser
          ? {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName,
              email: firebaseUser.email,
              emailVerified: firebaseUser.emailVerified,
            }
          : 'null (unauthenticated)'
      );

      setUser(firebaseUser);
      if (firebaseUser) {
        setGuestMode(false);
        setAuthNotice(null);
        setAsyncError(null);
        if (prevUid !== nextUid) {
          setHistory([]);
          setScanResult(null);
          setFoodHealthReport(null);
          setIsSampleResult(false);
          setActiveTab('home');
        }
      } else {
        setDailyTracking(null);
        if (prevUid !== null) {
          // Clear authenticated user's cloud history when signing out, restore isolated guest data
          setHistory(readGuestHistory());
          setProfiles(readGuestProfiles());
          setLanguage(readGuestLanguage());
        }
      }
      setAuthReady(true);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!user && !guestMode) {
      if (window.location.pathname !== '/login') {
        console.log('[SmartPack Auth] Redirecting unauthenticated user to /login');
        window.history.replaceState(null, '', '/login');
      }
    } else if (window.location.pathname === '/login') {
      console.log('[SmartPack Auth] Redirecting authenticated user to main screen (/)');
      window.history.replaceState(null, '', '/');
    }
  }, [authReady, user, guestMode]);

  const handleFirestoreSyncError = (err: unknown) => {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[SmartPack Auth] Firestore sync warning:', msg);
    if (msg.toLowerCase().includes('permission')) {
      setAuthNotice(
        'Signed in, but cloud sync was denied by Firestore rules. Deploy the updated firestore.rules (or verify your email) to enable cloud sync; local mode remains active.'
      );
    } else {
      setAsyncError(err instanceof Error ? err : new Error(msg));
    }
  };

  useEffect(() => {
    if (!authReady || !user) return;
    let seeded = false;
    const todayKey = getTodayDateKey();

    void ensureDailyTrackingInitialized(user.uid, todayKey).catch(handleFirestoreSyncError);

    const unsubPrefs = subscribeUserPreferences(
      user.uid,
      (prefs) => {
        if (prefs) {
          setProfiles(prefs.profiles);
          setLanguage(prefs.language);
        } else if (!seeded) {
          seeded = true;
          void syncUserPreferences(user, profiles, language).catch(handleFirestoreSyncError);
        }
      },
      handleFirestoreSyncError
    );

    const unsubScans = subscribeUserScans(
      user.uid,
      (cloudHistory) => {
        setHistory(cloudHistory);
      },
      handleFirestoreSyncError
    );

    const unsubDaily = subscribeDailyTracking(
      user.uid,
      todayKey,
      (tracking) => {
        setDailyTracking(tracking);
      },
      handleFirestoreSyncError
    );

    return () => {
      unsubPrefs();
      unsubScans();
      unsubDaily();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(GUEST_PROFILES_KEY, JSON.stringify(profiles));
    }
  }, [profiles, user]);

  useEffect(() => {
    if (!user) {
      localStorage.setItem(GUEST_LANG_KEY, language);
    }
  }, [language, user]);

  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(GUEST_HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
      } catch {
        // ignore quota limits
      }
    }
  }, [history, user]);

  const copy = UI_COPY[language];

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (user) {
      void syncUserPreferences(user, profiles, nextLang).catch(handleFirestoreSyncError);
    }
  };

  const toggleProfile = (option: HealthProfileOption) => {
    setProfiles((prev) => {
      let next: HealthProfileOption[];
      if (option === 'None') {
        next = ['None'];
      } else {
        const withoutNone = prev.filter((p) => p !== 'None');
        if (withoutNone.includes(option)) {
          const filtered = withoutNone.filter((p) => p !== option);
          next = filtered.length > 0 ? filtered : ['None'];
        } else {
          next = [...withoutNone, option];
        }
      }
      if (user) {
        void syncUserPreferences(user, next, language).catch(handleFirestoreSyncError);
      }
      return next;
    });
  };

  const saveToHistory = (
    result: ScanResult,
    thumbnail?: string,
    report?: FoodHealthReport
  ) => {
    const newItem: HistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      result,
      healthReport: report,
      profiles,
      language,
      thumbnail,
    };
    setHistory((prev) => [newItem, ...prev]);

    if (user) {
      const est = getEstimatedServingNutrition(result);
      void saveScanWithDailyTracking(
        user.uid,
        newItem.id,
        result,
        est.sugar_g,
        est.sodium_mg,
        profiles,
        language,
        getTodayDateKey()
      ).catch(handleFirestoreSyncError);
    }
  };

  const getCompressedThumb = async (sourceImg: string | null): Promise<string | undefined> => {
    if (!sourceImg) return undefined;
    if (sourceImg.length <= 500_000) return sourceImg;
    try {
      const resp = await fetch(sourceImg);
      return await compressImageFile(await resp.blob());
    } catch {
      return undefined;
    }
  };

  const runGeminiFromOcrText = async (
    textToAnalyze: string,
    sections: OcrStructuredSections,
    extractedOcr?: OcrExtractionResult | null,
    fallbackReport?: FoodHealthReport,
    forceRetry = false,
    sourceImageParam?: string | null
  ) => {
    const signature = `${textToAnalyze.trim()}|${profiles.join(',')}|${language}`;
    if (!forceRetry && lastAnalyzedSignatureRef.current === signature) {
      return;
    }
    if (isScanning || isScanningRef.current) return;

    lastAnalyzedSignatureRef.current = signature;
    isScanningRef.current = true;
    setIsScanning(true);
    setScanError(null);

    try {
      const res = await fetch('/api/analyze-ocr-text', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          ocrText: textToAnalyze,
          sections,
          profiles,
          language,
        }),
      });
      const rawText = await res.text();
      const trimmed = rawText.trim();
      const data = parseSafeJson(trimmed);
      const isValidReportShape =
        data !== null &&
        typeof data.overall_assessment === 'object' &&
        data.overall_assessment !== null &&
        typeof data.ingredients_section === 'object' &&
        typeof data.nutrition_section === 'object' &&
        Array.isArray((data.nutrition_section as Record<string, unknown>)?.rows);

      if (!res.ok || !isValidReportShape) {
        if (trimmed.startsWith('<')) {
          setScanError({
            code: 'HTML_RESPONSE',
            message: `Server returned an unexpected HTML page (HTTP ${res.status}). Your offline OCR report remains available.`,
          });
        } else {
          setScanError({
            code: typeof data?.error === 'string' ? data.error : 'ANALYSIS_FAILED',
            message:
              typeof data?.message === 'string'
                ? data.message
                : `Unable to reach Gemini AI right now (HTTP ${res.status}).`,
          });
        }
        if (fallbackReport && !scanSavedForCurrentImageRef.current) {
          scanSavedForCurrentImageRef.current = true;
          const compat = foodHealthReportToScanResult(fallbackReport, extractedOcr);
          const thumb = await getCompressedThumb(sourceImageParam ?? scanImage);
          saveToHistory(compat, thumb, fallbackReport);
        }
        return;
      }

      const geminiReport = data as unknown as FoodHealthReport;
      const compat = foodHealthReportToScanResult(geminiReport, extractedOcr);
      setIsSampleResult(false);
      setFoodHealthReport(geminiReport);
      setScanResult(null);

      if (!scanSavedForCurrentImageRef.current) {
        scanSavedForCurrentImageRef.current = true;
        const thumb = await getCompressedThumb(sourceImageParam ?? scanImage);
        saveToHistory(compat, thumb, geminiReport);
      }
    } catch {
      setScanError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach Gemini AI right now. Your OCR-extracted text and offline analysis remain preserved.',
      });
      if (fallbackReport && !scanSavedForCurrentImageRef.current) {
        scanSavedForCurrentImageRef.current = true;
        const compat = foodHealthReportToScanResult(fallbackReport, extractedOcr);
        const thumb = await getCompressedThumb(sourceImageParam ?? scanImage);
        saveToHistory(compat, thumb, fallbackReport);
      }
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const runOcrExtraction = async (
    imageToRead: string,
    overrideOptions?: OcrPreprocessOptions,
    overrideLang?: OcrLanguageCode
  ) => {
    if (isOcrRunning || isOcrRunningRef.current) return;
    isOcrRunningRef.current = true;
    const controller = new AbortController();
    ocrAbortControllerRef.current = controller;
    setIsOcrRunning(true);
    setOcrError(null);
    setOcrProgress({
      stage: 'preprocessing',
      statusText: 'Preparing image & reading label text...',
      progressPct: 5,
    });

    try {
      const extracted = await runFoodLabelOcr({
        originalDataUrl: imageToRead,
        language: overrideLang ?? ocrLanguage,
        preprocessOptions: overrideOptions ?? ocrPreprocessOptions,
        onProgress: setOcrProgress,
        signal: controller.signal,
      });
      setOcrResult(extracted);
      setOcrEditedText(extracted.rawText);

      const offlineReport = buildOfflineFoodHealthReport(extracted, profiles);
      setFoodHealthReport(offlineReport);
      setScanResult(null);
      setIsSampleResult(false);

      if (extracted.hasText) {
        setShowExtractedText(false);
        void runGeminiFromOcrText(
          extracted.rawText,
          extracted.sections,
          extracted,
          offlineReport,
          false,
          imageToRead
        );
      } else {
        setShowExtractedText(true);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setOcrError('OCR scan was cancelled. Tap Retry OCR to run again.');
      } else {
        setOcrError(
          err instanceof Error
            ? err.message
            : 'Unable to extract text from this image. Please try again.'
        );
      }
    } finally {
      isOcrRunningRef.current = false;
      ocrAbortControllerRef.current = null;
      setIsOcrRunning(false);
    }
  };

  const cancelOcrExtraction = () => {
    ocrAbortControllerRef.current?.abort();
  };

  const runScanAnalysis = async (imageToScan: string) => {
    if (isScanning || isScanningRef.current) return;
    isScanningRef.current = true;
    setIsScanning(true);
    setScanError(null);
    try {
      let uploadImage = imageToScan;
      if (imageToScan.length > 900_000) {
        try {
          const resp = await fetch(imageToScan);
          const blob = await resp.blob();
          uploadImage = await compressImageFile(blob);
        } catch {
          uploadImage = imageToScan;
        }
      }

      const res = await fetch('/api/scan-label', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ image: uploadImage, profiles, language }),
      });
      const rawText = await res.text();
      const trimmed = rawText.trim();
      const data = parseSafeJson(trimmed);
      const isValidScanShape =
        data !== null &&
        Array.isArray(data.ingredients) &&
        typeof data.nutrition_per_100g === 'object' &&
        data.nutrition_per_100g !== null;

      if (!res.ok || !isValidScanShape) {
        void runScanEndpointDiagnostic({
          originalStatus: res.status,
          originalResponse: trimmed.slice(0, 400),
        });
        if (trimmed.startsWith('<')) {
          setScanError({
            code: 'HTML_RESPONSE',
            message: `Server returned an unexpected HTML page (HTTP ${res.status}). Please refresh the app and try again.`,
          });
        } else {
          setScanError({
            code: typeof data?.error === 'string' ? data.error : 'ANALYSIS_FAILED',
            message:
              typeof data?.message === 'string'
                ? data.message
                : `Unable to analyze this image right now (HTTP ${res.status}).`,
          });
        }
        return;
      }
      const parsed = data as unknown as ScanResult;
      setIsSampleResult(false);
      setFoodHealthReport(null);
      setShowExtractedText(false);
      setScanResult(parsed);
      saveToHistory(parsed, uploadImage);
    } catch (err) {
      void runScanEndpointDiagnostic({ originalError: err });
      setScanError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach the SmartPack analyzer. Try one of the sample labels below.',
      });
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const handleScanImageSelect = (dataUrl: string | null) => {
    ocrAbortControllerRef.current?.abort();
    lastAnalyzedSignatureRef.current = null;
    scanSavedForCurrentImageRef.current = false;
    setScanImage(dataUrl);
    setScanError(null);
    setScanResult(null);
    setFoodHealthReport(null);
    setShowExtractedText(false);
    setOcrError(null);
    setOcrResult(null);
    setOcrEditedText('');
    const resetOpts: OcrPreprocessOptions = {
      crop: null,
      rotationDeg: 0,
      autoRotate: ocrPreprocessOptions.autoRotate ?? true,
      mode: ocrPreprocessOptions.mode ?? 'auto',
    };
    setOcrPreprocessOptions(resetOpts);
    if (dataUrl) {
      void runOcrExtraction(dataUrl, resetOpts, ocrLanguage);
    }
  };

  const resetCurrentScan = () => {
    ocrAbortControllerRef.current?.abort();
    lastAnalyzedSignatureRef.current = null;
    scanSavedForCurrentImageRef.current = false;
    setIsSampleResult(false);
    setScanResult(null);
    setFoodHealthReport(null);
    setScanImage(null);
    setOcrResult(null);
    setOcrEditedText('');
    setOcrError(null);
    setShowExtractedText(false);
    setScanError(null);
  };

  const loadSamplePreset = (presetId: string) => {
    const found = SAMPLE_LABELS.find((s) => s.id === presetId);
    if (!found) return;
    const localized = found.results[language];
    setIsSampleResult(true);
    setFoodHealthReport(null);
    setScanResult(localized);
    setScanImage(null);
    setOcrResult(null);
    setOcrEditedText('');
    setShowExtractedText(false);
    setScanError(null);
    setShowSamplePicker(false);
    setActiveTab('scan');
  };

  const navItems: Array<{ id: ActiveTab; label: string; Icon: React.FC<{ className?: string }> }> = [
    { id: 'home', label: copy.navHome, Icon: Home },
    { id: 'scan', label: copy.navScan, Icon: Camera },
    { id: 'lie-detector', label: copy.navTruth, Icon: Eye },
    { id: 'compare', label: copy.navCompare, Icon: Scale },
    { id: 'history', label: copy.navHistory, Icon: History },
  ];

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <ScanLine className="w-8 h-8 text-emerald-600 animate-pulse" aria-hidden="true" />
          <p className="text-sm font-bold text-slate-700">Loading SmartPack...</p>
        </div>
      </div>
    );
  }

  if (!user && !guestMode) {
    return <LoginPage onContinueGuest={() => setGuestMode(true)} />;
  }

  return (
    <div className={`min-h-screen flex flex-col bg-slate-50 text-slate-900 ${highContrast ? 'hc-mode' : ''}`}>
      {/* Top Bar (3-zone on desktop, compact 52px on mobile) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 bg-white/95 backdrop-blur-md border-b border-slate-200 hc-surface">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4 md:gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="text-lg sm:text-xl font-extrabold tracking-tight text-emerald-700 whitespace-nowrap shrink-0 flex items-center gap-2 min-h-[44px]"
          >
            <ScanLine className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <span>SmartPack</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-semibold text-slate-600"
          >
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] px-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === item.id
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent hover:text-slate-900'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setHighContrast((prev) => !prev)}
              aria-pressed={highContrast}
              aria-label={`Toggle ${copy.highContrast}`}
              className={`min-h-[44px] px-3 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                highContrast
                  ? 'bg-slate-950 text-white border-slate-950'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
              }`}
            >
              <Contrast className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">{copy.highContrast}</span>
            </button>

            {user ? (
              <button
                type="button"
                disabled={isSigningOut}
                onClick={async () => {
                  if (isSigningOut) return;
                  console.log('[SmartPack Auth] Logout button clicked');
                  setIsSigningOut(true);
                  setAuthNotice(null);
                  try {
                    await signOutUser();
                    setGuestMode(false);
                    setActiveTab('home');
                    resetCurrentScan();
                    console.log('[SmartPack Auth] Logout complete; redirecting to login page');
                  } catch (err) {
                    const message = err instanceof Error ? err.message : String(err);
                    console.error('[SmartPack Auth] Logout failed:', err);
                    setAuthNotice(`Unable to sign out right now: ${message}`);
                  } finally {
                    setIsSigningOut(false);
                  }
                }}
                aria-label="Sign out"
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-xs font-bold text-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'User'}
                    referrerPolicy="no-referrer"
                    className="w-5 h-5 rounded-full object-cover"
                  />
                ) : null}
                <span className="hidden sm:inline max-w-[100px] truncate">
                  {isSigningOut
                    ? 'Signing out...'
                    : user.displayName?.split(' ')[0] || user.email?.split('@')[0] || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  console.log('[SmartPack Auth] Guest user clicked Sign in; redirecting to login page');
                  setGuestMode(false);
                }}
                className="min-h-[44px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 pb-24 md:pb-10">
        {authNotice && (
          <div
            role="alert"
            className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950 flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{authNotice}</span>
            </div>
            <button
              type="button"
              onClick={() => setAuthNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 text-amber-700 hover:text-amber-950 shrink-0"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {activeTab === 'home' && (
          <div className="space-y-8">
            {/* Hero + Language Toggle */}
            <section className="hc-surface rounded-3xl border border-emerald-200 bg-white p-5 sm:p-8 shadow-xs">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="space-y-3 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-emerald-700">
                    <span>Packaged Food Scanner</span>
                    <span aria-hidden="true">·</span>
                    <span>Claim Verifier</span>
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-slate-900 [text-wrap:balance]">
                    {copy.tagline}
                  </h1>
                  <p className="text-base sm:text-lg text-slate-600 hc-muted leading-relaxed">
                    {copy.problemStatement}
                  </p>
                </div>

                {/* Language Toggle */}
                <div className="shrink-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-500 mb-2">
                    <Languages className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                    <span>Explanation Language</span>
                  </div>
                  <div
                    role="group"
                    aria-label="Language selection"
                    className="inline-flex rounded-xl bg-slate-100 p-1 border border-slate-200"
                  >
                    {LANGUAGES.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => handleLanguageChange(lang)}
                        className={`min-h-[44px] px-3.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap ${
                          language === lang
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : 'text-slate-700 hover:text-slate-950'
                        }`}
                      >
                        {lang}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Health Profile Multi-Select */}
              <div className="mt-7 pt-6 border-t border-slate-100 space-y-3">
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">{copy.selectProfile}</h2>
                  <p className="text-sm text-slate-600 hc-muted">{copy.profileHint}</p>
                </div>
                <div className="flex flex-wrap gap-2.5" role="group" aria-label={copy.selectProfile}>
                  {PROFILE_OPTIONS.map((option) => {
                    const active = profiles.includes(option);
                    return (
                      <button
                        key={option}
                        type="button"
                        aria-pressed={active}
                        onClick={() => toggleProfile(option)}
                        className={`min-h-[44px] px-4 py-2 rounded-xl border text-sm font-bold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-xs'
                            : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-emerald-400 hover:bg-emerald-50/50'
                        }`}
                      >
                        {active && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                        <span>{PROFILE_LABELS[language][option]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Two Primary Action Buttons + Sample Button */}
              <div className="mt-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => {
                    resetCurrentScan();
                    setActiveTab('scan');
                  }}
                  className="min-h-[76px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white p-5 text-left flex items-center justify-between gap-4 transition-colors shadow-sm"
                >
                  <div>
                    <div className="text-lg font-extrabold">{copy.scanLabelBtn}</div>
                    <div className="text-sm text-emerald-50 mt-0.5">{copy.scanLabelSub}</div>
                  </div>
                  <div className="w-12 h-12 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                    <Camera className="w-6 h-6" aria-hidden="true" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('lie-detector')}
                  className="min-h-[76px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white p-5 text-left flex items-center justify-between gap-4 transition-colors shadow-sm"
                >
                  <div>
                    <div className="text-lg font-extrabold">{copy.lieDetectorBtn}</div>
                    <div className="text-sm text-slate-300 mt-0.5">{copy.lieDetectorSub}</div>
                  </div>
                  <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                    <Eye className="w-6 h-6" aria-hidden="true" />
                  </div>
                </button>
              </div>

              {/* Try Sample Label Toggle */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setShowSamplePicker((prev) => !prev)}
                  aria-expanded={showSamplePicker}
                  className="min-h-[44px] px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-sm font-bold flex items-center gap-2 transition-colors"
                >
                  <Sparkles className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                  {copy.trySampleBtn}
                </button>
                <span className="text-xs text-slate-500">
                  Works instantly without a camera — includes Safe, Caution, and Avoid examples
                </span>
              </div>

              {showSamplePicker && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-slate-100">
                  {SAMPLE_LABELS.map((sample) => {
                    const tone =
                      sample.badge === 'Safe'
                        ? 'border-emerald-300 bg-emerald-50/70 hover:bg-emerald-100/70 text-emerald-950'
                        : sample.badge === 'Caution'
                        ? 'border-amber-300 bg-amber-50/70 hover:bg-amber-100/70 text-amber-950'
                        : 'border-rose-300 bg-rose-50/70 hover:bg-rose-100/70 text-rose-950';
                    const tag =
                      sample.badge === 'Safe'
                        ? 'bg-emerald-600 text-white'
                        : sample.badge === 'Caution'
                        ? 'bg-amber-600 text-white'
                        : 'bg-rose-600 text-white';

                    return (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => loadSamplePreset(sample.id)}
                        className={`rounded-2xl border p-4 text-left transition-colors ${tone}`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1.5">
                          <span className={`text-xs font-extrabold px-2.5 py-0.5 rounded-md ${tag}`}>
                            {sample.badge}
                          </span>
                          <span className="text-xs font-mono-num font-bold">
                            {sample.results[language].health_score}/100
                          </span>
                        </div>
                        <div className="font-extrabold text-sm">
                          {sample.results[language].product_name}
                        </div>
                        <div className="text-xs opacity-80 mt-1">{sample.subtitle}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </section>

            {/* How It Works (3 steps) */}
            <section className="space-y-4">
              <h2 className="text-lg font-extrabold text-slate-900">{copy.howItWorks}</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  { title: copy.step1Title, desc: copy.step1Desc },
                  { title: copy.step2Title, desc: copy.step2Desc },
                  { title: copy.step3Title, desc: copy.step3Desc },
                ].map((step) => (
                  <div
                    key={step.title}
                    className="hc-surface rounded-2xl border border-slate-200 bg-white p-5 space-y-1.5"
                  >
                    <h3 className="text-base font-extrabold text-emerald-800">{step.title}</h3>
                    <p className="text-sm text-slate-600 hc-muted leading-relaxed">{step.desc}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {activeTab === 'scan' && (
          <div className="space-y-5">
            {foodHealthReport ? (
              <FoodHealthReportView
                report={foodHealthReport}
                ocrResult={ocrResult}
                profiles={profiles}
                isGeminiRunning={isScanning}
                geminiError={scanError}
                showExtractedText={showExtractedText}
                onToggleExtractedText={() => setShowExtractedText((prev) => !prev)}
                onRetryGemini={() => {
                  if (ocrResult) {
                    const text = ocrEditedText.trim() || ocrResult.rawText;
                    void runGeminiFromOcrText(
                      text,
                      ocrResult.sections,
                      ocrResult,
                      foodHealthReport,
                      true
                    );
                  }
                }}
                onScanAnother={resetCurrentScan}
                onCompare={(compat) => {
                  setCompareLeft(compat);
                  setActiveTab('compare');
                }}
                compatScanResult={foodHealthReportToScanResult(foodHealthReport, ocrResult)}
                extractedTextPanel={
                  scanImage ? (
                    <OcrResultView
                      originalImage={scanImage}
                      ocrResult={ocrResult}
                      isOcrRunning={isOcrRunning}
                      ocrProgress={ocrProgress}
                      ocrError={ocrError}
                      ocrLanguage={ocrLanguage}
                      preprocessOptions={ocrPreprocessOptions}
                      onChangeLanguage={setOcrLanguage}
                      onChangePreprocessOptions={setOcrPreprocessOptions}
                      onRescan={(overrideOpts, overrideLang) => {
                        if (scanImage) {
                          void runOcrExtraction(scanImage, overrideOpts, overrideLang);
                        }
                      }}
                      onCancelOcr={cancelOcrExtraction}
                      editedText={ocrEditedText}
                      onEditedTextChange={setOcrEditedText}
                      isGeminiRunning={isScanning}
                      geminiError={scanError}
                      onAnalyzeTextWithGemini={(text, sections) => {
                        void runGeminiFromOcrText(text, sections, ocrResult, foodHealthReport, true);
                      }}
                      onAnalyzePhotoWithGemini={() => {
                        if (scanImage) void runScanAnalysis(scanImage);
                      }}
                    />
                  ) : null
                }
              />
            ) : !scanResult ? (
              <div className="space-y-5 max-w-5xl mx-auto">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                      {copy.scanLabelBtn}
                    </h2>
                    <p className="text-sm text-slate-600 hc-muted">
                      Active profile: {profiles.map((p) => PROFILE_LABELS[language][p]).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSamplePicker(true);
                      setActiveTab('home');
                    }}
                    className="min-h-[44px] px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    {copy.trySampleBtn}
                  </button>
                </div>

                <ScannerBox
                  title="Back-of-Pack Label Photo"
                  subtitle="Upload or capture the ingredients and nutrition table (JPG, JPEG, PNG, WEBP up to 20 MB) for a complete Food Health Analysis."
                  image={scanImage}
                  onImageChange={handleScanImageSelect}
                  isScanning={isScanning || isOcrRunning}
                  scanningMessages={
                    isOcrRunning
                      ? [
                          ocrProgress?.statusText || 'Preprocessing label photo...',
                          'Reading ingredients, additives & nutrition values...',
                          'Preparing Food Health Analysis...',
                        ]
                      : undefined
                  }
                  error={
                    ocrError
                      ? { code: 'OCR_ERROR', message: ocrError }
                      : !scanImage
                      ? scanError
                      : null
                  }
                  onRetry={() => {
                    if (scanImage) void runOcrExtraction(scanImage);
                    else setScanError(null);
                  }}
                  onUseSamples={() => {
                    setShowSamplePicker(true);
                    setActiveTab('home');
                  }}
                  preserveOriginal
                />
              </div>
            ) : (
              <ScanResultView
                result={scanResult}
                profiles={profiles}
                language={language}
                dailyTracking={dailyTracking}
                isSample={isSampleResult}
                onScanAnother={resetCurrentScan}
                onCompare={(res) => {
                  setCompareLeft(res);
                  setActiveTab('compare');
                }}
                onEditProfile={() => setActiveTab('home')}
              />
            )}
          </div>
        )}

        {activeTab === 'lie-detector' && (
          <LieDetectorView
            profiles={profiles}
            language={language}
            onEditProfile={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'compare' && (
          <CompareView
            profiles={profiles}
            language={language}
            history={history}
            initialLeft={compareLeft}
            initialRight={null}
            onSaveScan={(res, thumb) => saveToHistory(res, thumb)}
            onEditProfile={() => setActiveTab('home')}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={history}
            dailyTracking={dailyTracking}
            language={language}
            onSelectItem={(item) => {
              setIsSampleResult(false);
              if (item.healthReport) {
                setFoodHealthReport(item.healthReport);
                setScanResult(null);
              } else {
                setFoodHealthReport(null);
                setScanResult(item.result);
              }
              setActiveTab('scan');
            }}
            onClearHistory={() => {
              const ids = history.map((h) => h.id);
              setHistory([]);
              if (user) {
                void clearUserScansInFirestore(user.uid, ids, getTodayDateKey()).catch(
                  handleFirestoreSyncError
                );
              }
            }}
            onGoScan={() => {
              resetCurrentScan();
              setActiveTab('scan');
            }}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-4 px-4 text-center text-xs text-slate-500 pb-20 md:pb-4">
        {copy.footerLine}
      </footer>

      {/* Mobile Bottom Tab Bar (Thumb Zone) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 items-center hc-surface"
      >
        {navItems.map((item) => {
          const Icon = item.Icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors ${
                isActive ? 'text-emerald-700 font-bold' : 'text-slate-500 font-medium'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[10px] leading-tight truncate max-w-full">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default App;
