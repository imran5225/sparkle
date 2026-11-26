import React, { useMemo, useRef, useState } from 'react';
import { Award, CheckCircle2, Scale, Sparkles } from 'lucide-react';
import type { AppLanguage, HealthProfileOption, HistoryItem, ScanResult } from '../types';
import { SAMPLE_LABELS } from '../data/samples';
import { detectProfileAllergenConflicts } from '../utils/nutrition';
import { parseSafeJson } from '../api-diagnostic';
import { ScannerBox } from './ScannerBox';
import { ProfileBar } from './ProfileBar';

interface CompareViewProps {
  profiles: HealthProfileOption[];
  language: AppLanguage;
  history: HistoryItem[];
  initialLeft: ScanResult | null;
  initialRight: ScanResult | null;
  onSaveScan: (result: ScanResult, thumbnail?: string) => void;
  onEditProfile: () => void;
}

export const CompareView: React.FC<CompareViewProps> = ({
  profiles,
  language,
  history,
  initialLeft,
  initialRight,
  onSaveScan,
  onEditProfile,
}) => {
  const [leftProduct, setLeftProduct] = useState<ScanResult | null>(
    initialLeft || SAMPLE_LABELS[0].results[language]
  );
  const [rightProduct, setRightProduct] = useState<ScanResult | null>(
    initialRight || SAMPLE_LABELS[2].results[language]
  );

  const [scanningSlot, setScanningSlot] = useState<'left' | 'right' | null>(null);
  const [slotImage, setSlotImage] = useState<string | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<{ code: string; message: string } | null>(null);
  const isScanningRef = useRef(false);

  const allChoices = useMemo(() => {
    const sampleItems = SAMPLE_LABELS.map((s) => ({
      id: s.id,
      label: `${s.results[language].product_name} (Sample)`,
      result: s.results[language],
    }));
    const histItems = history.map((h) => ({
      id: h.id,
      label: h.result.product_name || 'Scanned product',
      result: h.result,
    }));
    return [...histItems, ...sampleItems];
  }, [history, language]);

  const handleScanIntoSlot = async (imgData: string | null) => {
    setSlotImage(imgData);
    setScanError(null);
    if (!imgData || !scanningSlot || isScanningRef.current) return;

    isScanningRef.current = true;
    setIsScanning(true);
    try {
      const res = await fetch('/api/scan-label', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ image: imgData, profiles, language }),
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
        setScanError({
          code: typeof data?.error === 'string' ? data.error : 'ANALYSIS_FAILED',
          message:
            typeof data?.message === 'string'
              ? data.message
              : trimmed.startsWith('<')
              ? `Server returned an unexpected HTML page (HTTP ${res.status}). Please refresh and retry.`
              : `Unable to scan this label (HTTP ${res.status}).`,
        });
        return;
      }
      const scanned = data as unknown as ScanResult;
      onSaveScan(scanned, imgData);
      if (scanningSlot === 'left') setLeftProduct(scanned);
      else setRightProduct(scanned);
      setScanningSlot(null);
      setSlotImage(null);
    } catch {
      setScanError({
        code: 'NETWORK_ERROR',
        message: 'Could not reach analyzer. You can pick from saved or sample labels instead.',
      });
    } finally {
      isScanningRef.current = false;
      setIsScanning(false);
    }
  };

  const comparison = useMemo(() => {
    if (!leftProduct || !rightProduct) return null;

    const leftConflicts = detectProfileAllergenConflicts(leftProduct, profiles);
    const rightConflicts = detectProfileAllergenConflicts(rightProduct, profiles);

    const leftEffective = leftConflicts.length > 0 ? -50 : leftProduct.health_score;
    const rightEffective = rightConflicts.length > 0 ? -50 : rightProduct.health_score;

    const winner: 'left' | 'right' | 'tie' =
      leftEffective > rightEffective
        ? 'left'
        : rightEffective > leftEffective
        ? 'right'
        : 'tie';

    const reasons: string[] = [];
    if (leftConflicts.length > 0 && rightConflicts.length === 0) {
      reasons.push(`${rightProduct.product_name || 'Product B'} avoids your profile allergen conflict.`);
    } else if (rightConflicts.length > 0 && leftConflicts.length === 0) {
      reasons.push(`${leftProduct.product_name || 'Product A'} avoids your profile allergen conflict.`);
    }

    const scoreDiff = Math.abs(leftProduct.health_score - rightProduct.health_score);
    if (scoreDiff > 0 && winner !== 'tie') {
      const winName =
        winner === 'left'
          ? leftProduct.product_name || 'Product A'
          : rightProduct.product_name || 'Product B';
      reasons.push(`${winName} scores ${scoreDiff} points higher overall (${Math.max(leftProduct.health_score, rightProduct.health_score)} vs ${Math.min(leftProduct.health_score, rightProduct.health_score)}).`);
    }

    const ls = leftProduct.nutrition_per_100g.total_sugar_g;
    const rs = rightProduct.nutrition_per_100g.total_sugar_g;
    if (ls !== null && rs !== null && ls !== rs) {
      reasons.push(
        ls < rs
          ? `${leftProduct.product_name || 'Product A'} has less sugar (${ls}g vs ${rs}g per 100g).`
          : `${rightProduct.product_name || 'Product B'} has less sugar (${rs}g vs ${ls}g per 100g).`
      );
    }

    const lNa = leftProduct.nutrition_per_100g.sodium_mg;
    const rNa = rightProduct.nutrition_per_100g.sodium_mg;
    if (lNa !== null && rNa !== null && lNa !== rNa) {
      reasons.push(
        lNa < rNa
          ? `${leftProduct.product_name || 'Product A'} is lower in sodium (${lNa}mg vs ${rNa}mg per 100g).`
          : `${rightProduct.product_name || 'Product B'} is lower in sodium (${rNa}mg vs ${lNa}mg per 100g).`
      );
    }

    if (leftProduct.red_flags.length !== rightProduct.red_flags.length) {
      reasons.push(
        leftProduct.red_flags.length < rightProduct.red_flags.length
          ? `${leftProduct.product_name || 'Product A'} has fewer red-flag ingredients (${leftProduct.red_flags.length} vs ${rightProduct.red_flags.length}).`
          : `${rightProduct.product_name || 'Product B'} has fewer red-flag ingredients (${rightProduct.red_flags.length} vs ${leftProduct.red_flags.length}).`
      );
    }

    return { winner, reasons };
  }, [leftProduct, rightProduct, profiles]);

  const metricRows: Array<{
    label: string;
    getVal: (p: ScanResult) => string;
    better?: 'lower' | 'higher';
    num?: (p: ScanResult) => number | null;
  }> = [
    {
      label: 'Health Score',
      getVal: (p) => `${p.health_score} / 100`,
      better: 'higher',
      num: (p) => p.health_score,
    },
    {
      label: 'Calories / 100g',
      getVal: (p) => (p.nutrition_per_100g.energy_kcal !== null ? `${p.nutrition_per_100g.energy_kcal} kcal` : '—'),
      better: 'lower',
      num: (p) => p.nutrition_per_100g.energy_kcal,
    },
    {
      label: 'Total Sugar / 100g',
      getVal: (p) => (p.nutrition_per_100g.total_sugar_g !== null ? `${p.nutrition_per_100g.total_sugar_g} g` : '—'),
      better: 'lower',
      num: (p) => p.nutrition_per_100g.total_sugar_g,
    },
    {
      label: 'Sodium / 100g',
      getVal: (p) => (p.nutrition_per_100g.sodium_mg !== null ? `${p.nutrition_per_100g.sodium_mg} mg` : '—'),
      better: 'lower',
      num: (p) => p.nutrition_per_100g.sodium_mg,
    },
    {
      label: 'Saturated Fat / 100g',
      getVal: (p) => (p.nutrition_per_100g.saturated_fat_g !== null ? `${p.nutrition_per_100g.saturated_fat_g} g` : '—'),
      better: 'lower',
      num: (p) => p.nutrition_per_100g.saturated_fat_g,
    },
    {
      label: 'Protein / 100g',
      getVal: (p) => (p.nutrition_per_100g.protein_g !== null ? `${p.nutrition_per_100g.protein_g} g` : '—'),
      better: 'higher',
      num: (p) => p.nutrition_per_100g.protein_g,
    },
    {
      label: 'Fiber / 100g',
      getVal: (p) => (p.nutrition_per_100g.fiber_g !== null ? `${p.nutrition_per_100g.fiber_g} g` : '—'),
      better: 'higher',
      num: (p) => p.nutrition_per_100g.fiber_g,
    },
    {
      label: 'Red Flags',
      getVal: (p) => `${p.red_flags.length}`,
      better: 'lower',
      num: (p) => p.red_flags.length,
    },
  ];

  return (
    <div className="space-y-5">
      <ProfileBar profiles={profiles} language={language} onEdit={onEditProfile} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
            <Scale className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            Compare Two Products
          </h2>
          <p className="text-sm text-slate-600 hc-muted">
            Pick from your scans or snap two labels side by side.
          </p>
        </div>
      </div>

      {scanningSlot && (
        <div className="space-y-3">
          <ScannerBox
            title={`Scan Label for Product ${scanningSlot === 'left' ? 'A' : 'B'}`}
            subtitle="Take or upload a clear back-of-pack photo"
            image={slotImage}
            onImageChange={(img) => void handleScanIntoSlot(img)}
            isScanning={isScanning}
            error={scanError}
            onRetry={() => {
              if (slotImage) void handleScanIntoSlot(slotImage);
              else setScanError(null);
            }}
            onUseSamples={() => setScanningSlot(null)}
            compact
          />
          <button
            type="button"
            onClick={() => {
              setScanningSlot(null);
              setSlotImage(null);
              setScanError(null);
            }}
            className="min-h-[44px] px-4 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700"
          >
            Cancel scan
          </button>
        </div>
      )}

      {/* Product Pickers */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {(['left', 'right'] as const).map((slot) => {
          const current = slot === 'left' ? leftProduct : rightProduct;
          const isWinner = comparison?.winner === slot;
          const verdictColor =
            current?.verdict === 'Safe'
              ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
              : current?.verdict === 'Caution'
              ? 'text-amber-700 bg-amber-50 border-amber-200'
              : 'text-rose-700 bg-rose-50 border-rose-200';

          return (
            <div
              key={slot}
              className={`hc-surface rounded-3xl border p-4 space-y-3 ${
                isWinner
                  ? 'border-emerald-500 bg-emerald-50/40 shadow-xs'
                  : 'border-slate-200 bg-white'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-500">
                  Product {slot === 'left' ? 'A' : 'B'}
                </span>
                {isWinner && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 text-white px-2.5 py-1 text-xs font-bold">
                    <Award className="w-3.5 h-3.5" aria-hidden="true" />
                    Healthier choice
                  </span>
                )}
              </div>

              <div className="flex gap-2">
                <select
                  aria-label={`Select Product ${slot === 'left' ? 'A' : 'B'}`}
                  value={
                    allChoices.find((c) => c.result.product_name === current?.product_name)?.id || ''
                  }
                  onChange={(e) => {
                    const found = allChoices.find((c) => c.id === e.target.value);
                    if (found) {
                      if (slot === 'left') setLeftProduct(found.result);
                      else setRightProduct(found.result);
                    }
                  }}
                  className="flex-1 min-h-[44px] rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900"
                >
                  {allChoices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    setScanningSlot(slot);
                    setSlotImage(null);
                    setScanError(null);
                  }}
                  className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  Scan new
                </button>
              </div>

              {current && (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="min-w-0">
                    <div className="font-extrabold text-slate-900 truncate">
                      {current.product_name || 'Food Label'}
                    </div>
                    <span
                      className={`inline-block mt-1 text-xs font-bold px-2.5 py-0.5 rounded-md border ${verdictColor}`}
                    >
                      {current.verdict}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-2xl font-extrabold font-mono-num text-slate-900">
                      {current.health_score}
                    </div>
                    <div className="text-[11px] text-slate-500">Score</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Winner Summary Reasons */}
      {comparison && leftProduct && rightProduct && (
        <section className="hc-surface rounded-3xl border border-emerald-200 bg-emerald-50/50 p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-emerald-900">
            <Sparkles className="w-5 h-5 text-emerald-600" aria-hidden="true" />
            <h3 className="text-base font-extrabold">
              {comparison.winner === 'tie'
                ? 'Both products score evenly for your profile'
                : `Winner: ${
                    comparison.winner === 'left'
                      ? leftProduct.product_name || 'Product A'
                      : rightProduct.product_name || 'Product B'
                  }`}
            </h3>
          </div>
          <ul className="space-y-1.5 text-sm text-slate-800">
            {comparison.reasons.map((r, i) => (
              <li key={i} className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{r}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Side-by-side Nutrition & Flag Table */}
      {leftProduct && rightProduct && (
        <div className="hc-surface rounded-3xl border border-slate-200 bg-white overflow-hidden">
          <div className="grid grid-cols-3 bg-slate-50 border-b border-slate-200 px-4 py-3 text-xs font-bold text-slate-600">
            <span>Metric</span>
            <span className="text-right truncate">
              {leftProduct.product_name || 'Product A'}
            </span>
            <span className="text-right truncate">
              {rightProduct.product_name || 'Product B'}
            </span>
          </div>
          <div className="divide-y divide-slate-100">
            {metricRows.map((row) => {
              const lNum = row.num?.(leftProduct) ?? null;
              const rNum = row.num?.(rightProduct) ?? null;
              let lWin = false;
              let rWin = false;
              if (lNum !== null && rNum !== null && lNum !== rNum && row.better) {
                if (row.better === 'higher') {
                  lWin = lNum > rNum;
                  rWin = rNum > lNum;
                } else {
                  lWin = lNum < rNum;
                  rWin = rNum < lNum;
                }
              }

              return (
                <div
                  key={row.label}
                  className="grid grid-cols-3 items-center px-4 py-3 text-sm"
                >
                  <span className="font-semibold text-slate-700">{row.label}</span>
                  <span
                    className={`text-right font-mono-num font-bold ${
                      lWin ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {row.getVal(leftProduct)}
                  </span>
                  <span
                    className={`text-right font-mono-num font-bold ${
                      rWin ? 'text-emerald-700' : 'text-slate-900'
                    }`}
                  >
                    {row.getVal(rightProduct)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
