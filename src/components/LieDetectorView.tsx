import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  Flame,
  Info,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import type { AppLanguage, HealthProfileOption, LieDetectorResult } from '../types';
import { UI_COPY } from '../i18n';
import { SAMPLE_LIE_DETECTOR } from '../data/samples';
import { speakText, stopSpeech } from '../utils/nutrition';
import { ScannerBox } from './ScannerBox';
import { ScoreGauge } from './ScoreGauge';
import { ProfileBar } from './ProfileBar';
import { parseSafeJson } from '../api-diagnostic';

interface LieDetectorViewProps {
  profiles: HealthProfileOption[];
  language: AppLanguage;
  onEditProfile: () => void;
}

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
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [result, setResult] = useState<LieDetectorResult | null>(null);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [isRevealing, setIsRevealing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  const runLieDetector = async () => {
    if (!frontImage || !backImage) return;
    setIsAnalyzing(true);
    setError(null);
    clearTimers();
    setRevealedCount(0);
    setIsRevealing(false);

    try {
      const res = await fetch('/api/lie-detector', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ frontImage, backImage, profiles, language }),
      });
      const rawText = await res.text();
      const data = parseSafeJson(rawText);
      if (!res.ok || !data) {
        setError({
          code: typeof data?.error === 'string' ? data.error : 'ANALYSIS_FAILED',
          message:
            typeof data?.message === 'string'
              ? data.message
              : `Could not verify the front and back labels (HTTP ${res.status}).`,
        });
        return;
      }
      setResult(data as unknown as LieDetectorResult);
      setRevealedCount(0);
    } catch {
      setError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach the SmartPack analyzer. Try the sample Lie Detector below.',
      });
    } finally {
      setIsAnalyzing(false);
    }
  };

  const loadSampleLieDetector = () => {
    clearTimers();
    setError(null);
    setFrontImage(null);
    setBackImage(null);
    setResult(SAMPLE_LIE_DETECTOR[language]);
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

      {!result ? (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {copy.lieDetectorBtn}
              </h2>
              <p className="text-sm text-slate-600 hc-muted">
                Upload the front marketing side and back nutrition side to catch exaggerated claims.
              </p>
            </div>
            <button
              type="button"
              onClick={loadSampleLieDetector}
              className="min-h-[44px] px-4 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-sm font-bold flex items-center gap-2 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              Try Sample Demo
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <ScannerBox
              title="Step 1 · Front of Pack"
              subtitle="Capture marketing claims, badges, and front headlines"
              image={frontImage}
              onImageChange={setFrontImage}
              isScanning={isAnalyzing}
              scanningMessages={[
                'Reading front claims...',
                'Spotting health buzzwords...',
                'Comparing against ingredients...',
              ]}
              compact
            />

            <ScannerBox
              title="Step 2 · Back of Pack"
              subtitle="Capture ingredients list and nutrition table"
              image={backImage}
              onImageChange={setBackImage}
              isScanning={isAnalyzing}
              scanningMessages={[
                'Checking back nutrition...',
                'Detecting hidden sugar aliases...',
                'Calculating full-pack trap...',
              ]}
              error={error}
              onRetry={() => void runLieDetector()}
              onUseSamples={loadSampleLieDetector}
              compact
            />
          </div>

          <button
            type="button"
            disabled={!frontImage || !backImage || isAnalyzing}
            onClick={() => void runLieDetector()}
            className="w-full min-h-[52px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white font-bold text-base flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <Eye className="w-5 h-5" aria-hidden="true" />
            {isAnalyzing ? 'Cross-checking front vs. back...' : 'Analyze Claims vs. Reality'}
          </button>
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
