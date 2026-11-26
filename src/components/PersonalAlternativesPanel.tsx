import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AppLanguage,
  DailyTrackingData,
  HealthProfileOption,
  PersonalAlternativesResponse,
  ScanResult,
} from '../types';
import { PROFILE_LABELS } from '../i18n';
import { speakText, stopSpeech } from '../utils/nutrition';
import { parseSafeJson, runPersonalAiDiagnostic } from '../api-diagnostic';

interface PersonalAlternativesPanelProps {
  product: ScanResult;
  profiles: HealthProfileOption[];
  language: AppLanguage;
  dailyTracking?: DailyTrackingData | null;
}

const QUICK_PREFERENCES = [
  'Similar crunch & taste',
  'Lower sugar',
  'Lower sodium',
  'Higher protein',
  '5-min homemade',
];

export const PersonalAlternativesPanel: React.FC<PersonalAlternativesPanelProps> = ({
  product,
  profiles,
  language,
  dailyTracking,
}) => {
  const [preference, setPreference] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [aiResponse, setAiResponse] = useState<PersonalAlternativesResponse | null>(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const isRequestingRef = useRef(false);

  useEffect(() => {
    setAiResponse(null);
    setErrorMsg(null);
    stopSpeech();
    setIsSpeaking(false);
  }, [product]);

  useEffect(() => {
    return () => stopSpeech();
  }, []);

  const fetchPersonalSwaps = async (customPref?: string) => {
    if (isLoading || isRequestingRef.current) return;
    isRequestingRef.current = true;
    const activePref = (customPref !== undefined ? customPref : preference).trim();
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const compactTracking = dailyTracking
        ? {
            totalSugarG: Number(dailyTracking.totalSugarG) || 0,
            totalSodiumMg: Number(dailyTracking.totalSodiumMg) || 0,
            scanCount: Number(dailyTracking.scanCount) || 0,
          }
        : null;

      const res = await fetch('/api/personal-alternatives', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          product,
          profiles,
          language,
          dailyTracking: compactTracking,
          preference: activePref,
        }),
      });
      const rawText = await res.text();
      const trimmed = rawText.trim();
      const data = parseSafeJson(trimmed);
      const isValidShape =
        data !== null &&
        typeof data.coach_summary === 'string' &&
        Array.isArray(data.alternatives);

      if (!res.ok || !isValidShape) {
        void runPersonalAiDiagnostic({
          originalStatus: res.status,
          originalResponse: trimmed.slice(0, 400),
        });
        if (trimmed.startsWith('<')) {
          setErrorMsg(
            `The server returned an HTML page instead of Personal AI data (HTTP ${res.status}). Please hard-refresh the app and try again.`
          );
        } else {
          setErrorMsg(
            typeof data?.message === 'string'
              ? data.message
              : `Unable to generate personalized swaps right now (HTTP ${res.status}).`
          );
        }
        return;
      }

      const normalized: PersonalAlternativesResponse = {
        coach_summary: data.coach_summary as string,
        alternatives: (data.alternatives as Array<Record<string, unknown>>).map((item) => ({
          name: typeof item?.name === 'string' ? item.name : 'Healthier swap',
          why_better: typeof item?.why_better === 'string' ? item.why_better : '',
          what_to_check: typeof item?.what_to_check === 'string' ? item.what_to_check : '',
          estimated_sugar_saving_g: Math.max(0, Number(item?.estimated_sugar_saving_g) || 0),
          estimated_sodium_saving_mg: Math.max(0, Number(item?.estimated_sodium_saving_mg) || 0),
          prep_type: item?.prep_type === 'Quick swap' ? 'Quick swap' : 'Ready-to-buy',
        })),
      };
      setAiResponse(normalized);
    } catch (err) {
      void runPersonalAiDiagnostic({ originalError: err });
      setErrorMsg('Could not reach the Personal AI service. Please check your connection and try again.');
    } finally {
      isRequestingRef.current = false;
      setIsLoading(false);
    }
  };

  const toggleSpeak = () => {
    if (!aiResponse) return;
    if (isSpeaking) {
      stopSpeech();
      setIsSpeaking(false);
      return;
    }
    const summary = `${aiResponse.coach_summary} ${aiResponse.alternatives
      .map((a, idx) => `Option ${idx + 1}: ${a.name}. ${a.why_better}`)
      .join(' ')}`;
    speakText(
      summary,
      language,
      () => setIsSpeaking(true),
      () => setIsSpeaking(false)
    );
  };

  return (
    <section className="hc-surface rounded-3xl border border-emerald-200 bg-white p-5 sm:p-6 space-y-4 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-emerald-800">
            <Sparkles className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
            <h3 className="text-lg font-extrabold text-slate-900">
              Personal AI · Similar Healthier Swaps
            </h3>
          </div>
          <p className="text-sm text-slate-600 hc-muted">
            Tailored to{' '}
            <strong className="text-slate-800">
              {profiles.map((p) => PROFILE_LABELS[language][p]).join(' · ')}
            </strong>
            {dailyTracking ? (
              <>
                {' '}
                · Today's intake:{' '}
                <span className="font-mono-num font-semibold text-slate-800">
                  {Math.round(dailyTracking.totalSugarG * 10) / 10}g sugar,{' '}
                  {Math.round(dailyTracking.totalSodiumMg)}mg sodium
                </span>
              </>
            ) : null}
          </p>
        </div>

        {aiResponse && (
          <button
            type="button"
            onClick={toggleSpeak}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-900 flex items-center gap-2 self-start sm:self-auto whitespace-nowrap shrink-0"
          >
            {isSpeaking ? (
              <VolumeX className="w-4 h-4 text-rose-600" aria-hidden="true" />
            ) : (
              <Volume2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            )}
            {isSpeaking ? 'Stop reading' : 'Read swaps aloud'}
          </button>
        )}
      </div>

      {/* Quick Preference Buttons */}
      <div className="flex flex-wrap gap-2" role="group" aria-label="Swap preference">
        {QUICK_PREFERENCES.map((chip) => {
          const active = preference === chip;
          return (
            <button
              key={chip}
              type="button"
              onClick={() => {
                const next = active ? '' : chip;
                setPreference(next);
              }}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap ${
                active
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-emerald-400'
              }`}
            >
              {chip}
            </button>
          );
        })}
      </div>

      {/* Custom Preference Input + Generate CTA */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void fetchPersonalSwaps();
        }}
        className="flex flex-col sm:flex-row gap-2.5"
      >
        <input
          type="text"
          value={preference}
          onChange={(e) => setPreference(e.target.value)}
          maxLength={180}
          placeholder="Optional: e.g. budget-friendly, tea-time snack, kid-approved..."
          aria-label="Custom preference for healthier alternatives"
          className="flex-1 min-h-[48px] rounded-xl border border-slate-300 bg-slate-50 focus:bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-2 focus:outline-emerald-600"
        />
        <button
          type="submit"
          disabled={isLoading}
          className="min-h-[48px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              Finding similar swaps...
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              {aiResponse ? 'Refresh AI Swaps' : 'Get Personal AI Swaps'}
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900 flex items-start gap-2.5"
        >
          <AlertCircle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {aiResponse && (
        <div className="space-y-4 pt-2 border-t border-slate-100">
          <p className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 text-sm font-medium text-emerald-950 leading-relaxed">
            {aiResponse.coach_summary}
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {aiResponse.alternatives.map((alt, idx) => (
              <article
                key={idx}
                className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-2.5 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-base font-extrabold text-slate-900">{alt.name}</h4>
                    <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md whitespace-nowrap shrink-0">
                      {alt.prep_type}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 leading-relaxed">{alt.why_better}</p>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-200/70">
                  <div className="flex items-start gap-2 text-xs text-slate-700">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      <strong>Label check:</strong> {alt.what_to_check}
                    </span>
                  </div>
                  {(alt.estimated_sugar_saving_g > 0 || alt.estimated_sodium_saving_mg > 0) && (
                    <div className="text-xs font-mono-num font-bold text-emerald-700 flex flex-wrap items-center gap-2">
                      {alt.estimated_sugar_saving_g > 0 && (
                        <span>-{alt.estimated_sugar_saving_g}g sugar</span>
                      )}
                      {alt.estimated_sugar_saving_g > 0 && alt.estimated_sodium_saving_mg > 0 && (
                        <span aria-hidden="true">·</span>
                      )}
                      {alt.estimated_sodium_saving_mg > 0 && (
                        <span>-{alt.estimated_sodium_saving_mg}mg sodium</span>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
