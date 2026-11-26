import React, { useMemo } from 'react';
import { ChevronRight, Clock, Trash2 } from 'lucide-react';
import type { AppLanguage, DailyTrackingData, HistoryItem } from '../types';
import { getEstimatedServingNutrition } from '../utils/nutrition';

interface HistoryViewProps {
  history: HistoryItem[];
  dailyTracking?: DailyTrackingData | null;
  language: AppLanguage;
  onSelectItem: (item: HistoryItem) => void;
  onClearHistory: () => void;
  onGoScan: () => void;
}

const DAILY_SUGAR_LIMIT_G = 50;
const DAILY_SODIUM_LIMIT_MG = 2000;

export const HistoryView: React.FC<HistoryViewProps> = ({
  history,
  dailyTracking,
  onSelectItem,
  onClearHistory,
  onGoScan,
}) => {
  const dailyTotals = useMemo(() => {
    if (dailyTracking) {
      return {
        sugar_g: Math.round(dailyTracking.totalSugarG * 10) / 10,
        sodium_mg: Math.round(dailyTracking.totalSodiumMg),
        count: dailyTracking.scanCount,
      };
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayTs = startOfToday.getTime();

    const todaysItems = history.filter((item) => item.timestamp >= todayTs);
    return todaysItems.reduce(
      (acc, item) => {
        const est = getEstimatedServingNutrition(item.result);
        return {
          sugar_g: Math.round((acc.sugar_g + est.sugar_g) * 10) / 10,
          sodium_mg: Math.round(acc.sodium_mg + est.sodium_mg),
          count: acc.count + 1,
        };
      },
      { sugar_g: 0, sodium_mg: 0, count: 0 }
    );
  }, [history, dailyTracking]);

  const sugarPct = Math.min(100, Math.round((dailyTotals.sugar_g / DAILY_SUGAR_LIMIT_G) * 100));
  const sodiumPct = Math.min(100, Math.round((dailyTotals.sodium_mg / DAILY_SODIUM_LIMIT_MG) * 100));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
            Scan History & Daily Tracker
          </h2>
          <p className="text-sm text-slate-600 hc-muted">
            Cumulative sugar and sodium across items scanned today (estimated per serving).
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={onClearHistory}
            className="min-h-[44px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 hover:text-rose-800 text-xs font-bold text-slate-700 flex items-center gap-1.5"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            Clear all
          </button>
        )}
      </div>

      {/* Daily Sugar & Sodium Tracker */}
      <section className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900">Today's Intake Tracker</h3>
          <span className="text-xs font-semibold text-slate-500">
            {dailyTotals.count} {dailyTotals.count === 1 ? 'item' : 'items'} today
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800">Total Sugar</span>
              <span className="font-mono-num text-sm font-extrabold text-slate-900">
                {dailyTotals.sugar_g}g / {DAILY_SUGAR_LIMIT_G}g
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  sugarPct >= 85
                    ? 'bg-rose-500'
                    : sugarPct >= 50
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${dailyTotals.sugar_g > 0 ? Math.max(4, sugarPct) : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-600">
              {sugarPct}% of WHO daily sugar ceiling (50g)
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-slate-800">Total Sodium</span>
              <span className="font-mono-num text-sm font-extrabold text-slate-900">
                {dailyTotals.sodium_mg}mg / {DAILY_SODIUM_LIMIT_MG}mg
              </span>
            </div>
            <div className="h-3 w-full rounded-full bg-slate-200 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  sodiumPct >= 85
                    ? 'bg-rose-500'
                    : sodiumPct >= 50
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${dailyTotals.sodium_mg > 0 ? Math.max(4, sodiumPct) : 0}%` }}
              />
            </div>
            <p className="text-xs text-slate-600">
              {sodiumPct}% of WHO daily sodium limit (2,000mg)
            </p>
          </div>
        </div>
      </section>

      {/* Scanned Items List */}
      {history.length === 0 ? (
        <div className="hc-surface rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <Clock className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
          <h3 className="text-base font-bold text-slate-900">No scans recorded yet</h3>
          <p className="text-sm text-slate-600 max-w-sm mx-auto">
            Scan a food label or load one of the sample labels to track scores, sugar, and sodium.
          </p>
          <button
            type="button"
            onClick={onGoScan}
            className="min-h-[48px] px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold inline-flex items-center justify-center"
          >
            Scan your first label
          </button>
        </div>
      ) : (
        <div className="hc-surface rounded-3xl border border-slate-200 bg-white divide-y divide-slate-100 overflow-hidden">
          {history.map((item) => {
            const reportAssessment = item.healthReport?.overall_assessment.assessment;
            const badgeStyle =
              reportAssessment === 'Good everyday option' || (!reportAssessment && item.result.verdict === 'Safe')
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : reportAssessment === 'Better consumed occasionally' || (!reportAssessment && item.result.verdict === 'Caution')
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-rose-50 text-rose-800 border-rose-200';

            const est = getEstimatedServingNutrition(item.result);

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectItem(item)}
                className="w-full min-h-[68px] px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 truncate">
                      {item.healthReport?.overall_assessment.product_name ||
                        item.result.product_name ||
                        'Packaged Food Label'}
                    </span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-md border ${badgeStyle}`}
                    >
                      {reportAssessment || item.result.verdict}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-slate-500 flex flex-wrap items-center gap-2">
                    <span className="font-mono-num">Sugar: {est.sugar_g}g</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">Sodium: {est.sodium_mg}mg</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {new Date(item.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {!item.healthReport && (
                    <div className="text-right">
                      <div className="text-lg font-extrabold font-mono-num text-slate-900">
                        {item.result.health_score}
                      </div>
                      <div className="text-[10px] text-slate-500">/100</div>
                    </div>
                  )}
                  <ChevronRight className="w-4 h-4 text-slate-400" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
