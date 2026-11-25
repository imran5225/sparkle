import React, { useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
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
  RotateCcw,
  Scale,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AppLanguage,
  DailyTrackingData,
  HealthProfileOption,
  HistoryItem,
  ScanResult,
} from './types';
import { LANGUAGES, PROFILE_LABELS, PROFILE_OPTIONS, UI_COPY } from './i18n';
import { SAMPLE_LABELS } from './data/samples';
import {
  auth,
  clearUserScansInFirestore,
  ensureDailyTrackingInitialized,
  getTodayDateKey,
  normalizeAppLanguage,
  normalizeHealthProfiles,
  saveScanWithDailyTracking,
  signOutUser,
  subscribeDailyTracking,
  subscribeUserPreferences,
  subscribeUserScans,
  syncUserPreferences,
} from './firebase';
import { getEstimatedServingNutrition } from './utils/nutrition';
import { parseSafeJson, runScanEndpointDiagnostic } from './api-diagnostic';
import { LoginPage } from './components/LoginPage';
import { ScannerBox } from './components/ScannerBox';
import { ScanResultView } from './components/ScanResultView';
import { LieDetectorView } from './components/LieDetectorView';
import { CompareView } from './components/CompareView';
import { HistoryView } from './components/HistoryView';

const STORAGE_PROFILES_KEY = 'smartpack_profiles_v1';
const STORAGE_HISTORY_KEY = 'smartpack_history_v1';
const STORAGE_LANG_KEY = 'smartpack_language_v1';

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncRetryKey, setSyncRetryKey] = useState(0);

  const [activeTab, setActiveTab] = useState<ActiveTab>('home');
  const [language, setLanguage] = useState<AppLanguage>(() => {
    return normalizeAppLanguage(localStorage.getItem(STORAGE_LANG_KEY));
  });
  const [profiles, setProfiles] = useState<HealthProfileOption[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_PROFILES_KEY);
      if (raw) {
        return normalizeHealthProfiles(JSON.parse(raw));
      }
    } catch {
      // ignore storage errors
    }
    return ['None'];
  });
  const [highContrast, setHighContrast] = useState(false);

  const [history, setHistory] = useState<HistoryItem[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  // Scan tab state
  const [scanImage, setScanImage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<{ code: string; message: string } | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [showSamplePicker, setShowSamplePicker] = useState(false);

  // Compare initial pair
  const [compareLeft, setCompareLeft] = useState<ScanResult | null>(null);
  const [dailyTracking, setDailyTracking] = useState<DailyTrackingData | null>(null);

  const formatSyncError = (err: unknown): string => {
    const raw = err instanceof Error ? err.message : String(err);
    let inner = raw;
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw) as { error?: string };
        if (typeof parsed.error === 'string') inner = parsed.error;
      } catch {
        // use raw
      }
    }
    const lower = inner.toLowerCase();
    if (lower.includes('permission') || lower.includes('insufficient')) {
      return 'Cloud sync permission was denied. Please sign out and sign back in, or continue using SmartPack locally.';
    }
    if (lower.includes('quota')) {
      return 'Cloud sync daily database quota was reached. You can continue scanning locally.';
    }
    if (lower.includes('offline') || lower.includes('network') || lower.includes('unavailable')) {
      return 'Cloud sync is temporarily offline. Your scans are still available on this device.';
    }
    return 'Unable to sync with your cloud account right now. You can retry or continue locally.';
  };

  useEffect(() => {
    let resolved = false;
    const timeoutId = window.setTimeout(() => {
      if (!resolved) {
        resolved = true;
        setAuthReady(true);
      }
    }, 5000);

    const unsub = onAuthStateChanged(
      auth,
      (firebaseUser) => {
        resolved = true;
        window.clearTimeout(timeoutId);
        setUser(firebaseUser);
        setSyncError(null);
        if (!firebaseUser) {
          setDailyTracking(null);
        } else {
          setGuestMode(false);
        }
        setAuthReady(true);
      },
      (err) => {
        resolved = true;
        window.clearTimeout(timeoutId);
        console.error('[SmartPack Auth Listener Error]', err);
        setUser(null);
        setDailyTracking(null);
        setAuthReady(true);
      }
    );
    return () => {
      window.clearTimeout(timeoutId);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    if (!user.emailVerified) {
      setSyncError(
        'Cloud sync requires a verified Google email address. You can still scan and compare labels locally.'
      );
      return;
    }

    let cancelled = false;
    let seeded = false;
    let unsubPrefs: (() => void) | null = null;
    let unsubScans: (() => void) | null = null;
    let unsubDaily: (() => void) | null = null;
    const todayKey = getTodayDateKey();

    void user
      .getIdToken()
      .then(() => {
        if (cancelled) return;

        void ensureDailyTrackingInitialized(user.uid, todayKey).catch((err) => {
          if (!cancelled) setSyncError(formatSyncError(err));
        });

        unsubPrefs = subscribeUserPreferences(
          user.uid,
          (prefs) => {
            if (cancelled) return;
            setSyncError(null);
            if (prefs) {
              setProfiles(normalizeHealthProfiles(prefs.profiles));
              setLanguage(normalizeAppLanguage(prefs.language));
            } else if (!seeded) {
              seeded = true;
              void syncUserPreferences(user, profiles, language).catch((err) => {
                if (!cancelled) setSyncError(formatSyncError(err));
              });
            }
          },
          (err) => {
            if (!cancelled) setSyncError(formatSyncError(err));
          }
        );

        unsubScans = subscribeUserScans(
          user.uid,
          (cloudHistory) => {
            if (cancelled) return;
            setSyncError(null);
            setHistory(cloudHistory);
          },
          (err) => {
            if (!cancelled) setSyncError(formatSyncError(err));
          }
        );

        unsubDaily = subscribeDailyTracking(
          user.uid,
          todayKey,
          (tracking) => {
            if (cancelled) return;
            setDailyTracking(tracking);
          },
          (err) => {
            if (!cancelled) setSyncError(formatSyncError(err));
          }
        );
      })
      .catch((err) => {
        if (!cancelled) {
          console.error('[SmartPack Token Refresh Error]', err);
          setSyncError(
            'Your sign-in session expired or could not be verified. Please sign out and sign back in.'
          );
        }
      });

    return () => {
      cancelled = true;
      unsubPrefs?.();
      unsubScans?.();
      unsubDaily?.();
    };
  }, [authReady, user, syncRetryKey]);

  useEffect(() => {
    localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(profiles));
  }, [profiles]);

  useEffect(() => {
    localStorage.setItem(STORAGE_LANG_KEY, language);
  }, [language]);

  useEffect(() => {
    if (user) return;
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(history.slice(0, 30)));
    } catch {
      // ignore quota limits
    }
  }, [history, user]);

  const copy = UI_COPY[language];

  const handleSignOut = async () => {
    setGuestMode(false);
    setSyncError(null);
    setDailyTracking(null);
    setHistory([]);
    setScanResult(null);
    setScanImage(null);
    setCompareLeft(null);
    setActiveTab('home');
    try {
      localStorage.removeItem(STORAGE_HISTORY_KEY);
    } catch {
      // ignore storage errors
    }
    try {
      await signOutUser();
    } catch (err) {
      console.error('[SmartPack Sign Out Error]', err);
    }
  };

  const handleLanguageChange = (nextLang: AppLanguage) => {
    setLanguage(nextLang);
    if (user && user.emailVerified) {
      void syncUserPreferences(user, profiles, nextLang).catch((err) => {
        setSyncError(formatSyncError(err));
      });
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
      if (user && user.emailVerified) {
        void syncUserPreferences(user, next, language).catch((err) => {
          setSyncError(formatSyncError(err));
        });
      }
      return next;
    });
  };

  const saveToHistory = (result: ScanResult, thumbnail?: string) => {
    const newItem: HistoryItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: Date.now(),
      result,
      profiles,
      language,
      thumbnail,
    };
    setHistory((prev) => [newItem, ...prev]);

    if (user && user.emailVerified) {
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
      ).catch((err) => {
        setSyncError(formatSyncError(err));
      });
    }
  };

  const runScanAnalysis = async (imageToScan: string) => {
    if (isScanning) return;
    setIsScanning(true);
    setScanError(null);
    try {
      const res = await fetch('/api/scan-label', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ image: imageToScan, profiles, language }),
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
      setScanResult(parsed);
      saveToHistory(parsed, imageToScan);
    } catch (err) {
      void runScanEndpointDiagnostic({ originalError: err });
      setScanError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach the SmartPack analyzer. Try one of the sample labels below.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleScanImageSelect = (dataUrl: string | null) => {
    setScanImage(dataUrl);
    setScanError(null);
    if (dataUrl) {
      void runScanAnalysis(dataUrl);
    }
  };

  const loadSamplePreset = (presetId: string) => {
    const found = SAMPLE_LABELS.find((s) => s.id === presetId);
    if (!found) return;
    const localized = found.results[language];
    setScanResult(localized);
    setScanImage(null);
    setScanError(null);
    setShowSamplePicker(false);
    saveToHistory(localized);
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
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                className="min-h-[44px] px-3 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-bold text-slate-800 flex items-center gap-2 whitespace-nowrap shrink-0"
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
                  {user.displayName?.split(' ')[0] || 'Account'}
                </span>
                <LogOut className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setGuestMode(false)}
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
        {syncError && (
          <div
            role="status"
            className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{syncError}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSyncError(null);
                  setSyncRetryKey((k) => k + 1);
                }}
                className="min-h-[36px] px-3 rounded-lg bg-amber-900 hover:bg-amber-950 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </button>
              {user && (
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="min-h-[36px] px-3 rounded-lg border border-amber-400 bg-white hover:bg-amber-100 text-amber-950 text-xs font-bold"
                >
                  Sign out
                </button>
              )}
              <button
                type="button"
                aria-label="Dismiss sync notice"
                onClick={() => setSyncError(null)}
                className="min-h-[36px] min-w-[36px] rounded-lg hover:bg-amber-100 text-amber-800 inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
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
                    setScanResult(null);
                    setScanError(null);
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
            {!scanResult ? (
              <div className="space-y-5 max-w-3xl mx-auto">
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
                  subtitle="Capture ingredients list and nutrition facts table"
                  image={scanImage}
                  onImageChange={handleScanImageSelect}
                  isScanning={isScanning}
                  error={scanError}
                  onRetry={() => {
                    if (scanImage) void runScanAnalysis(scanImage);
                    else setScanError(null);
                  }}
                  onUseSamples={() => {
                    setShowSamplePicker(true);
                    setActiveTab('home');
                  }}
                />

                {scanImage && !isScanning && !scanError && (
                  <button
                    type="button"
                    onClick={() => void runScanAnalysis(scanImage)}
                    className="w-full min-h-[50px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base"
                  >
                    Analyze Label Now
                  </button>
                )}
              </div>
            ) : (
              <ScanResultView
                result={scanResult}
                profiles={profiles}
                language={language}
                dailyTracking={dailyTracking}
                onScanAnother={() => {
                  setScanResult(null);
                  setScanImage(null);
                  setScanError(null);
                }}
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
              setScanResult(item.result);
              setActiveTab('scan');
            }}
            onClearHistory={() => {
              const ids = history.map((h) => h.id);
              setHistory([]);
              if (user && user.emailVerified) {
                void clearUserScansInFirestore(user.uid, ids, getTodayDateKey()).catch((err) => {
                  setSyncError(formatSyncError(err));
                });
              }
            }}
            onGoScan={() => {
              setScanResult(null);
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
