import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Scale,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import type {
  AppLanguage,
  DailyTrackingData,
  HealthProfileOption,
  ScanResult,
} from '../types';
import { UI_COPY } from '../i18n';
import {
  computePerServing,
  detectProfileAllergenConflicts,
  speakText,
  stopSpeech,
} from '../utils/nutrition';
import { ScoreGauge } from './ScoreGauge';
import { ProfileBar } from './ProfileBar';
import { PersonalAlternativesPanel } from './PersonalAlternativesPanel';

interface ScanResultViewProps {
  result: ScanResult;
  profiles: HealthProfileOption[];
  language: AppLanguage;
  dailyTracking?: DailyTrackingData | null;
  isSample?: boolean;
  onScanAnother: () => void;
  onCompare: (result: ScanResult) => void;
  onEditProfile: () => void;
}

const DAILY_LIMITS = {
  sugar_g: 50,
  sodium_mg: 2000,
  saturated_fat_g: 20,
  protein_g: 50,
};

export const ScanResultView: React.FC<ScanResultViewProps> = ({
  result,
  profiles,
  language,
  dailyTracking,
  isSample = false,
  onScanAnother,
  onCompare,
  onEditProfile,
}) => {
  const copy = UI_COPY[language];
  const [whyOpen, setWhyOpen] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [unitMode, setUnitMode] = useState<'100g' | 'serving'>('100g');

  const conflicts = useMemo(
    () => detectProfileAllergenConflicts(result, profiles),
    [result, profiles]
  );

  // Escalate verdict visually if an explicit profile allergen conflict exists
  const effectiveVerdict = conflicts.length > 0 ? 'Avoid' : result.verdict;
  const effectiveReason =
    conflicts.length > 0
      ? `${conflicts[0]} ${result.verdict_reason}`
      : result.verdict_reason;

  const perServing = useMemo(
    () => computePerServing(result.nutrition_per_100g, result.serving_size_g),
    [result.nutrition_per_100g, result.serving_size_g]
  );

  const activeNutrition =
    unitMode === 'serving' && perServing ? perServing : result.nutrition_per_100g;

  const verdictStyle =
    effectiveVerdict === 'Safe'
      ? {
          wrap: 'border-emerald-300 bg-emerald-50 text-emerald-950',
          badge: 'bg-emerald-600 text-white',
          label: copy.verdictSafe,
          Icon: CheckCircle2,
        }
      : effectiveVerdict === 'Caution'
      ? {
          wrap: 'border-amber-300 bg-amber-50 text-amber-950',
          badge: 'bg-amber-600 text-white',
          label: copy.verdictCaution,
          Icon: AlertTriangle,
        }
      : {
          wrap: 'border-rose-300 bg-rose-50 text-rose-950',
          badge: 'bg-rose-600 text-white',
          label: copy.verdictAvoid,
          Icon: AlertOctagon,
        };

  const VerdictIcon = verdictStyle.Icon;

  const toggleSpeak = () => {
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    const product = result.product_name || 'This food product';
    const text = `${product}. ${verdictStyle.label}. Health score ${result.health_score} out of 100. ${effectiveReason}`;
    const started = speakText(
      text,
      language,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false)
    );
    if (!started) setIsSpeaking(false);
  };

  const summaryBars = [
    {
      label: 'Total Sugar',
      value: activeNutrition.total_sugar_g,
      unit: 'g',
      limit: DAILY_LIMITS.sugar_g,
      inverseGood: false,
    },
    {
      label: 'Sodium',
      value: activeNutrition.sodium_mg,
      unit: 'mg',
      limit: DAILY_LIMITS.sodium_mg,
      inverseGood: false,
    },
    {
      label: 'Saturated Fat',
      value: activeNutrition.saturated_fat_g,
      unit: 'g',
      limit: DAILY_LIMITS.saturated_fat_g,
      inverseGood: false,
    },
    {
      label: 'Protein',
      value: activeNutrition.protein_g,
      unit: 'g',
      limit: DAILY_LIMITS.protein_g,
      inverseGood: true,
    },
  ];

  return (
    <div className="space-y-5">
      <ProfileBar profiles={profiles} language={language} onEdit={onEditProfile} />

      {/* c) ALLERGEN BANNER if conflict exists */}
      {conflicts.length > 0 && (
        <div
          role="alert"
          className="rounded-2xl border-2 border-rose-600 bg-rose-600 text-white p-4 shadow-sm"
        >
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-6 h-6 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="text-base font-extrabold">{copy.allergenAlert}</h2>
              <ul className="mt-1 space-y-1 text-sm font-medium text-rose-50">
                {conflicts.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* a) VERDICT BANNER + b) HEALTH SCORE */}
      <div className={`hc-surface rounded-3xl border p-5 sm:p-6 ${verdictStyle.wrap}`}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="space-y-3 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-sm font-bold ${verdictStyle.badge}`}
              >
                <VerdictIcon className="w-4 h-4" aria-hidden="true" />
                {verdictStyle.label}
              </span>

              {isSample && (
                <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-700 bg-white/90 px-2.5 py-1 rounded-lg border border-slate-300">
                  Sample Demo Data · Not AI-analyzed
                </span>
              )}

              {result.veg_nonveg_mark !== 'unknown' && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 bg-white/80 px-2.5 py-1 rounded-lg border border-slate-200">
                  <span
                    className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center ${
                      result.veg_nonveg_mark === 'veg'
                        ? 'border-emerald-700'
                        : 'border-rose-700'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        result.veg_nonveg_mark === 'veg' ? 'bg-emerald-600' : 'bg-rose-600'
                      }`}
                    />
                  </span>
                  {result.veg_nonveg_mark === 'veg' ? 'Veg' : 'Non-Veg'}
                </span>
              )}
            </div>

            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                {result.product_name || 'Packaged Food Label'}
              </h2>
              <p className="mt-1 text-sm sm:text-base font-medium text-slate-800 leading-relaxed">
                {effectiveReason}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {result.serving_size_g && (
                <span>Serving: {result.serving_size_g}g</span>
              )}
              {result.servings_per_pack && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{result.servings_per_pack} servings/pack</span>
                </>
              )}
              {result.expiry_or_best_before && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{result.expiry_or_best_before}</span>
                </>
              )}
            </div>

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={toggleSpeak}
                className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-semibold flex items-center gap-2 transition-colors"
                aria-label={isSpeaking ? copy.stopReading : copy.readAloud}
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
                onClick={() => onCompare(result)}
                className="min-h-[44px] px-4 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-900 text-sm font-semibold flex items-center gap-2 transition-colors"
              >
                <Scale className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                Compare
              </button>
            </div>
          </div>

          <div className="flex flex-col items-center bg-white/90 rounded-2xl p-4 border border-slate-200/80">
            <ScoreGauge score={result.health_score} label="Health Score" />
          </div>
        </div>

        {/* Expandable "Why this score?" */}
        <div className="mt-4 pt-3 border-t border-slate-900/10">
          <button
            type="button"
            onClick={() => setWhyOpen((prev) => !prev)}
            aria-expanded={whyOpen}
            className="w-full min-h-[44px] flex items-center justify-between text-sm font-bold text-slate-900 hover:text-emerald-800"
          >
            <span>{copy.whyScore}</span>
            {whyOpen ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
          </button>
          {whyOpen && (
            <p className="mt-2 text-sm text-slate-800 leading-relaxed bg-white/80 rounded-xl p-3.5 border border-slate-200">
              {result.score_explanation}
            </p>
          )}
        </div>
      </div>

      {/* Main 2-column desktop / stacked mobile breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* d) RED-FLAG INGREDIENTS */}
        <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-3">
          <h3 className="text-base font-extrabold text-slate-900">{copy.redFlagsTitle}</h3>
          {result.red_flags.length === 0 ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 font-medium flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>No concerning red-flag ingredients detected on this label.</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {result.red_flags.map((flag, idx) => {
                const sev =
                  flag.severity === 3
                    ? 'border-rose-200 bg-rose-50/70 text-rose-950'
                    : flag.severity === 2
                    ? 'border-amber-200 bg-amber-50/70 text-amber-950'
                    : 'border-slate-200 bg-slate-50 text-slate-900';
                const sevTag =
                  flag.severity === 3
                    ? 'High concern'
                    : flag.severity === 2
                    ? 'Moderate'
                    : 'Mild note';
                const sevColor =
                  flag.severity === 3
                    ? 'text-rose-700'
                    : flag.severity === 2
                    ? 'text-amber-700'
                    : 'text-slate-600';

                return (
                  <div key={idx} className={`rounded-2xl border p-3.5 ${sev}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sm">{flag.ingredient}</span>
                      <span className={`text-xs font-bold whitespace-nowrap ${sevColor}`}>
                        {sevTag}
                      </span>
                    </div>
                    <p className="mt-1 text-sm opacity-90 leading-relaxed">{flag.reason}</p>
                  </div>
                );
              })}
            </div>
          )}

          {/* Allergens declared/implied */}
          <div className="pt-2">
            <h4 className="text-xs font-bold text-slate-500 mb-1.5">
              Declared & Implied Allergens
            </h4>
            <p className="text-sm font-medium text-slate-800">
              {result.allergens.length > 0 ? result.allergens.join(' · ') : 'None listed'}
            </p>
          </div>
        </section>

        {/* e) NUTRITION SUMMARY */}
        <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-extrabold text-slate-900">{copy.nutritionTitle}</h3>
            {perServing && (
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setUnitMode('100g')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors ${
                    unitMode === '100g'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per 100g
                </button>
                <button
                  type="button"
                  onClick={() => setUnitMode('serving')}
                  className={`min-h-[36px] px-3 rounded-lg text-xs font-bold transition-colors ${
                    unitMode === 'serving'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Per Serving ({result.serving_size_g}g)
                </button>
              </div>
            )}
          </div>

          <div className="space-y-3">
            {summaryBars.map((bar) => {
              const val = bar.value;
              const pct = val !== null ? Math.min(100, Math.round((val / bar.limit) * 100)) : 0;
              let barColor = 'bg-emerald-500';
              if (bar.inverseGood) {
                barColor = val !== null && val >= 10 ? 'bg-emerald-600' : 'bg-slate-400';
              } else if (pct >= 40) {
                barColor = 'bg-rose-500';
              } else if (pct >= 20) {
                barColor = 'bg-amber-500';
              }

              return (
                <div key={bar.label} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-800">{bar.label}</span>
                    <span className="font-mono-num text-xs font-bold text-slate-700">
                      {val !== null ? `${val}${bar.unit}` : 'Not listed'} · Daily limit {bar.limit}
                      {bar.unit}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${val !== null ? Math.max(4, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Full nutrition numbers grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100 text-xs">
            {[
              ['Calories', activeNutrition.energy_kcal, 'kcal'],
              ['Carbs', activeNutrition.carbs_g, 'g'],
              ['Added Sugar', activeNutrition.added_sugar_g, 'g'],
              ['Total Fat', activeNutrition.fat_g, 'g'],
              ['Trans Fat', activeNutrition.trans_fat_g, 'g'],
              ['Fiber', activeNutrition.fiber_g, 'g'],
            ].map(([name, val, unit]) => (
              <div key={String(name)} className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-slate-500">{name}</div>
                <div className="font-mono-num font-bold text-slate-900 mt-0.5">
                  {val !== null && val !== undefined ? `${val} ${unit}` : '—'}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Ingredients + Additives + Healthier Alternatives */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 mb-2">
              {copy.ingredientsTitle}
            </h3>
            {result.ingredients.length > 0 ? (
              <ol className="list-decimal list-inside space-y-1 text-sm text-slate-700">
                {result.ingredients.map((item, idx) => (
                  <li key={idx} className={idx === 0 ? 'font-semibold text-slate-900' : ''}>
                    {item}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-500">Ingredients were not clearly readable.</p>
            )}
          </div>

          {result.additives.length > 0 && (
            <div className="pt-3 border-t border-slate-100">
              <h4 className="text-sm font-extrabold text-slate-900 mb-2">
                {copy.additivesTitle}
              </h4>
              <div className="space-y-2">
                {result.additives.map((add, idx) => (
                  <div key={idx} className="rounded-xl bg-slate-50 p-3 text-sm">
                    <div className="font-bold text-slate-900">
                      <span className="font-mono-num text-emerald-700">{add.code}</span> · {add.name}
                    </div>
                    <p className="text-slate-600 mt-0.5">{add.note}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* f) HEALTHIER ALTERNATIVE */}
        <section className="hc-surface rounded-3xl border border-emerald-200 bg-emerald-50/50 p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-emerald-900">
              <Sparkles className="w-5 h-5 text-emerald-600" aria-hidden="true" />
              <h3 className="text-base font-extrabold">{copy.alternativesTitle}</h3>
            </div>
            <ul className="space-y-2">
              {result.healthier_alternatives.map((alt, idx) => (
                <li
                  key={idx}
                  className="rounded-2xl bg-white border border-emerald-200 p-3.5 text-sm font-medium text-slate-800"
                >
                  {alt}
                </li>
              ))}
            </ul>
          </div>

          <button
            type="button"
            onClick={onScanAnother}
            className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Scan another label
          </button>
        </section>
      </div>

      {/* Personal AI Coach for similar healthier alternatives */}
      <PersonalAlternativesPanel
        product={result}
        profiles={profiles}
        language={language}
        dailyTracking={dailyTracking}
      />
    </div>
  );
};
