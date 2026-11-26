import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FlaskConical,
  Info,
  Loader2,
  RefreshCw,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import type {
  AttentionEvidenceLevel,
  FoodAssessmentLevel,
  FoodHealthReport,
  HealthProfileOption,
  OcrExtractionResult,
  ScanResult,
} from '../types';

interface FoodHealthReportViewProps {
  report: FoodHealthReport;
  ocrResult: OcrExtractionResult | null;
  profiles: HealthProfileOption[];
  isGeminiRunning: boolean;
  geminiError: { code: string; message: string } | null;
  showExtractedText: boolean;
  onToggleExtractedText: () => void;
  onRetryGemini: () => void;
  onScanAnother: () => void;
  onCompare: (compatResult: ScanResult) => void;
  compatScanResult: ScanResult;
  extractedTextPanel?: React.ReactNode;
}

type NutritionBasisFilter = 'all' | 'per_100g' | 'per_serving' | 'per_package';

function getAssessmentStyle(level: FoodAssessmentLevel) {
  switch (level) {
    case 'Good everyday option':
      return {
        border: 'border-emerald-300',
        bg: 'bg-emerald-50/80',
        badge: 'bg-emerald-700 text-white',
        text: 'text-emerald-950',
        Icon: CheckCircle2,
        iconColor: 'text-emerald-700',
      };
    case 'Better consumed occasionally':
      return {
        border: 'border-amber-300',
        bg: 'bg-amber-50/80',
        badge: 'bg-amber-700 text-white',
        text: 'text-amber-950',
        Icon: AlertCircle,
        iconColor: 'text-amber-700',
      };
    case 'Consider a healthier alternative':
    default:
      return {
        border: 'border-rose-300',
        bg: 'bg-rose-50/80',
        badge: 'bg-rose-700 text-white',
        text: 'text-rose-950',
        Icon: ShieldAlert,
        iconColor: 'text-rose-700',
      };
  }
}

function getEvidenceTone(level: AttentionEvidenceLevel): string {
  switch (level) {
    case 'High concern':
      return 'bg-rose-100 text-rose-900 border-rose-300';
    case 'Moderate concern':
      return 'bg-amber-100 text-amber-900 border-amber-300';
    case 'Low concern':
      return 'bg-emerald-50 text-emerald-900 border-emerald-200';
    case 'Insufficient information':
    default:
      return 'bg-slate-100 text-slate-800 border-slate-300';
  }
}

export const FoodHealthReportView: React.FC<FoodHealthReportViewProps> = ({
  report,
  ocrResult,
  profiles,
  isGeminiRunning,
  geminiError,
  showExtractedText,
  onToggleExtractedText,
  onRetryGemini,
  onScanAnother,
  onCompare,
  compatScanResult,
  extractedTextPanel,
}) => {
  const [basisFilter, setBasisFilter] = useState<NutritionBasisFilter>('all');
  const [showAllIngredients, setShowAllIngredients] = useState(false);

  const assessmentStyle = getAssessmentStyle(report.overall_assessment.assessment);
  const AssessmentIcon = assessmentStyle.Icon;

  const ingredients = report.ingredients_section.ingredients;
  const visibleIngredients = showAllIngredients ? ingredients : ingredients.slice(0, 8);

  const hasPer100g = report.nutrition_section.rows.some((r) => Boolean(r.per_100g));
  const hasPerServing = report.nutrition_section.rows.some((r) => Boolean(r.per_serving));
  const hasPerPackage = report.nutrition_section.rows.some((r) => Boolean(r.per_package));

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      {/* Gemini Live Interpretation / Fallback Status */}
      {isGeminiRunning && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center justify-between gap-3 text-sm text-emerald-950"
        >
          <div className="flex items-center gap-2.5 font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />
            <span>
              Interpreting extracted ingredients &amp; nutrition with Gemini AI (OCR analysis is already ready below)...
            </span>
          </div>
        </div>
      )}

      {!isGeminiRunning && geminiError && (
        <div
          role="alert"
          className="rounded-2xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="font-bold">
                Gemini AI unavailable ({geminiError.code}) — showing offline OCR Food Health Analysis
              </p>
              <p className="text-xs sm:text-sm text-amber-900">
                {geminiError.message} Your OCR-extracted text and nutrition data are preserved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryGemini}
            className="min-h-[42px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry AI Analysis</span>
          </button>
        </div>
      )}

      {/* Overall Food Assessment */}
      <section
        aria-label="Overall Food Assessment"
        className={`hc-surface rounded-3xl border bg-white p-5 sm:p-7 space-y-5 shadow-xs ${assessmentStyle.border}`}
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-500">
              <span className="text-emerald-700 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {report.source === 'gemini_from_ocr'
                  ? 'OCR + Gemini AI Food Health Analysis'
                  : 'Offline OCR Food Health Analysis'}
              </span>
              {profiles.length > 0 && profiles[0] !== 'None' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Profile: {profiles.join(', ')}</span>
                </>
              )}
              {ocrResult && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">OCR confidence {ocrResult.confidence}%</span>
                </>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {report.overall_assessment.product_name || 'Scanned Food Product'}
            </h2>
          </div>

          <div
            className={`rounded-2xl border px-4 py-3 flex items-center gap-3 shrink-0 ${assessmentStyle.border} ${assessmentStyle.bg}`}
          >
            <AssessmentIcon className={`w-6 h-6 shrink-0 ${assessmentStyle.iconColor}`} aria-hidden="true" />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Overall Food Assessment
              </div>
              <div className={`text-sm sm:text-base font-extrabold ${assessmentStyle.text}`}>
                {report.overall_assessment.assessment}
              </div>
            </div>
          </div>
        </div>

        {/* Allergens callout */}
        {report.allergens_detected.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <span className="font-bold">Allergens noticed: </span>
              <span>{report.allergens_detected.join(', ')}</span>
            </div>
          </div>
        )}

        {/* Uncertain OCR reading warnings */}
        {report.overall_assessment.uncertain_ocr_warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-xs sm:text-sm text-amber-950 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>Uncertain OCR Reading Notice</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-amber-900">
              {report.overall_assessment.uncertain_ocr_warnings.map((w, i) => (
                <li key={i}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {/* 3-Column Assessment Summary */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-1">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-600">
              Main Nutritional Observations
            </h3>
            <ul className="space-y-1.5 text-sm text-slate-800">
              {report.overall_assessment.nutritional_observations.map((obs, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-slate-400 font-bold">•</span>
                  <span>{obs}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-rose-700">
              Main Ingredient Concerns
            </h3>
            {report.overall_assessment.ingredient_concerns.length === 0 ? (
              <p className="text-sm text-slate-600">
                No major ingredient red flags detected from the readable label text.
              </p>
            ) : (
              <ul className="space-y-1.5 text-sm text-slate-800">
                {report.overall_assessment.ingredient_concerns.map((c, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="text-rose-500 font-bold">•</span>
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
              Positive Aspects
            </h3>
            <ul className="space-y-1.5 text-sm text-slate-800">
              {report.overall_assessment.positive_aspects.map((p, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <span className="text-emerald-600 font-bold">•</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Action Strip */}
        <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500 max-w-xl">{report.guidance_disclaimer}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onToggleExtractedText}
              aria-expanded={showExtractedText}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>{showExtractedText ? 'Hide Extracted Text' : 'View Extracted Text'}</span>
            </button>
            <button
              type="button"
              onClick={() => onCompare(compatScanResult)}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Scale className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Compare</span>
            </button>
            <button
              type="button"
              onClick={onScanAnother}
              className="min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>Scan Another</span>
            </button>
          </div>
        </div>
      </section>

      {/* Optional Collapsible Raw OCR & Preprocessing Panel */}
      {showExtractedText && extractedTextPanel && (
        <div className="rounded-3xl border border-emerald-200 bg-emerald-50/30 p-3 sm:p-4">
          {extractedTextPanel}
        </div>
      )}

      {/* SECTION 1: INGREDIENTS AND PRESERVATIVES */}
      <section
        aria-label="Ingredients and Preservatives"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-6"
      >
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
            Section 1
          </span>
          <h3 className="text-xl font-extrabold text-slate-900 mt-0.5">
            Ingredients and Preservatives
          </h3>
        </div>

        {/* A. Ingredients */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-base font-extrabold text-slate-900">
              A. Ingredients ({ingredients.length})
            </h4>
            <span className="text-xs text-slate-500">
              Listed in printed label order · Distinguishes label facts vs inferred role
            </span>
          </div>

          {ingredients.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
              Ingredients list could not be cleanly separated from the scanned text. Use{' '}
              <button
                type="button"
                onClick={onToggleExtractedText}
                className="font-bold text-emerald-700 underline"
              >
                View Extracted Text
              </button>{' '}
              to inspect, crop, or edit the raw OCR text.
            </div>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-2.5 px-3.5">#</th>
                      <th className="py-2.5 px-3.5">Ingredient</th>
                      <th className="py-2.5 px-3.5">Classification</th>
                      <th className="py-2.5 px-3.5">Known Purpose in Food</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleIngredients.map((ing, idx) => (
                      <tr key={`${ing.name}-${idx}`} className="hover:bg-slate-50/60">
                        <td className="py-2.5 px-3.5 font-mono-num text-xs text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                          {ing.name}
                        </td>
                        <td className="py-2.5 px-3.5 whitespace-nowrap">
                          <span
                            className={`inline-block text-xs font-bold px-2 py-0.5 rounded-md border ${
                              ing.category === 'Additive'
                                ? 'bg-amber-50 text-amber-900 border-amber-200'
                                : ing.category === 'Processing ingredient'
                                ? 'bg-slate-100 text-slate-800 border-slate-200'
                                : 'bg-emerald-50 text-emerald-900 border-emerald-200'
                            }`}
                          >
                            {ing.category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700">
                          <span>{ing.purpose}</span>
                          <span className="block text-[11px] text-slate-500 mt-0.5">
                            Source: {ing.purpose_source}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {ingredients.length > 8 && (
                <button
                  type="button"
                  onClick={() => setShowAllIngredients((prev) => !prev)}
                  className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1 pt-1"
                >
                  {showAllIngredients ? (
                    <>
                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                      Show fewer ingredients
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                      Show all {ingredients.length} ingredients
                    </>
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        {/* B. Preservatives and Additives */}
        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>
                B. Preservatives and Additives ({report.ingredients_section.preservatives_and_additives.length})
              </span>
            </h4>
          </div>

          {report.ingredients_section.preservatives_and_additives.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
              No specific preservatives, artificial colors, sweeteners, emulsifiers, or flavor enhancers were identified in the readable text.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {report.ingredients_section.preservatives_and_additives.map((add, idx) => (
                <div
                  key={`${add.name}-${idx}`}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">{add.name}</div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {add.category_type}
                        {add.code ? ` · ${add.code}` : ' · E/INS code not printed'}
                      </div>
                    </div>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-slate-200 bg-white text-slate-700 shrink-0">
                      {add.quantity_disclosed && add.disclosed_amount
                        ? `Disclosed: ${add.disclosed_amount}`
                        : 'Qty not disclosed'}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-slate-800">
                    <strong className="text-slate-900">Purpose: </strong>
                    {add.purpose}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong className="text-slate-700">Evidence-based safety context: </strong>
                    {add.safety_considerations}
                  </p>
                </div>
              ))}
            </div>
          )}

          <p className="text-xs text-slate-500">{report.ingredients_section.absence_note}</p>
        </div>
      </section>

      {/* SECTION 2: NUTRITIONAL VALUES */}
      <section
        aria-label="Nutritional Values"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
              Section 2
            </span>
            <h3 className="text-xl font-extrabold text-slate-900 mt-0.5">
              Nutritional Information
            </h3>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 mt-1">
              <span>
                Serving size:{' '}
                <strong className="text-slate-900">
                  {report.nutrition_section.serving_size ?? 'Not Disclosed'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Servings per pack:{' '}
                <strong className="text-slate-900">
                  {report.nutrition_section.servings_per_pack ?? 'Not Disclosed'}
                </strong>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Printed basis:{' '}
                <strong className="text-slate-900">{report.nutrition_section.primary_basis}</strong>
              </span>
            </div>
          </div>

          <div
            role="group"
            aria-label="Nutrition display basis"
            className="inline-flex flex-wrap rounded-xl bg-slate-100 p-1 border border-slate-200 self-start"
          >
            {(
              [
                { id: 'all', label: 'All Columns', enabled: true },
                { id: 'per_100g', label: 'Per 100 g', enabled: hasPer100g },
                { id: 'per_serving', label: 'Per Serving', enabled: hasPerServing },
                { id: 'per_package', label: 'Per Package', enabled: hasPerPackage },
              ] as Array<{ id: NutritionBasisFilter; label: string; enabled: boolean }>
            )
              .filter((b) => b.enabled)
              .map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setBasisFilter(b.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                    basisFilter === b.id
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 hover:text-slate-950'
                  }`}
                >
                  {b.label}
                </button>
              ))}
          </div>
        </div>

        {report.nutrition_section.uncertainty_note && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950">
            {report.nutrition_section.uncertainty_note}
          </div>
        )}

        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                <th className="py-2.5 px-3.5">Nutrient</th>
                {(basisFilter === 'all' || basisFilter === 'per_100g') && (
                  <th className="py-2.5 px-3.5">Per 100 g / 100 ml</th>
                )}
                {(basisFilter === 'all' || basisFilter === 'per_serving') && (
                  <th className="py-2.5 px-3.5">Per Serving</th>
                )}
                {(basisFilter === 'all' && hasPerPackage) || basisFilter === 'per_package' ? (
                  <th className="py-2.5 px-3.5">Per Package</th>
                ) : null}
                <th className="py-2.5 px-3.5">% Daily Value / RDA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.nutrition_section.rows.map((row) => (
                <tr
                  key={row.nutrient}
                  className={row.uncertain ? 'bg-amber-50/40' : 'hover:bg-slate-50/60'}
                >
                  <td className="py-2.5 px-3.5 font-semibold text-slate-900">
                    <span>{row.nutrient}</span>
                    {row.uncertain && (
                      <span className="ml-2 text-[11px] font-bold text-amber-800">
                        (Verify OCR)
                      </span>
                    )}
                  </td>
                  {(basisFilter === 'all' || basisFilter === 'per_100g') && (
                    <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                      {row.per_100g ? (
                        <span className="font-bold text-slate-900">{row.per_100g}</span>
                      ) : (
                        <span className="text-slate-400">Not Disclosed</span>
                      )}
                    </td>
                  )}
                  {(basisFilter === 'all' || basisFilter === 'per_serving') && (
                    <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                      {row.per_serving ? (
                        <span className="font-semibold text-slate-800">{row.per_serving}</span>
                      ) : (
                        <span className="text-slate-400">Not Disclosed</span>
                      )}
                    </td>
                  )}
                  {(basisFilter === 'all' && hasPerPackage) || basisFilter === 'per_package' ? (
                    <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                      {row.per_package ? (
                        <span className="font-semibold text-slate-800">{row.per_package}</span>
                      ) : (
                        <span className="text-slate-400">Not Disclosed</span>
                      )}
                    </td>
                  ) : null}
                  <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                    {row.percent_dv ? (
                      <span className="text-slate-700">{row.percent_dv}</span>
                    ) : (
                      <span className="text-slate-400">Not Disclosed</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* SECTION 3: INGREDIENTS THAT NEED ATTENTION */}
      <section
        aria-label="Ingredients That Need Attention"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
            Section 3
          </span>
          <h3 className="text-xl font-extrabold text-slate-900 mt-0.5">
            Ingredients That Need Attention
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Health relevance depends on quantity consumed, frequency, and individual sensitivity — this is consumer guidance, not a medical diagnosis.
          </p>
        </div>

        {report.attention_section.items.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
            {report.attention_section.all_clear_note ||
              'No specific ingredients requiring extra attention were identified from the readable text.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  <th className="py-3 px-3.5">Ingredient</th>
                  <th className="py-3 px-3.5">Why It Needs Attention</th>
                  <th className="py-3 px-3.5">Possible Health Concern</th>
                  <th className="py-3 px-3.5">Evidence Level</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.attention_section.items.map((item, idx) => (
                  <tr key={`${item.ingredient}-${idx}`} className="align-top hover:bg-slate-50/60">
                    <td className="py-3 px-3.5 font-bold text-slate-900 min-w-[150px]">
                      {item.ingredient}
                    </td>
                    <td className="py-3 px-3.5 text-slate-800 space-y-1 min-w-[200px]">
                      <p>{item.why_attention}</p>
                      <p className="text-xs text-slate-500">
                        <strong>Depends on:</strong> {item.depends_on}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 text-slate-800 space-y-1 min-w-[220px]">
                      <p>{item.possible_health_concern}</p>
                      <p className="text-xs text-slate-500">
                        <strong>Reference:</strong> {item.evidence_reference}
                      </p>
                    </td>
                    <td className="py-3 px-3.5 whitespace-nowrap">
                      <span
                        className={`inline-block text-xs font-bold px-2.5 py-1 rounded-md border ${getEvidenceTone(
                          item.evidence_level
                        )}`}
                      >
                        {item.evidence_level}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* SECTION 4: BETTER ALTERNATIVES */}
      <section
        aria-label="Better Alternatives"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
            Section 4
          </span>
          <h3 className="text-xl font-extrabold text-slate-900 mt-0.5">
            Better Alternatives
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-1">
            Practical everyday swaps — always verify actual nutrition per 100 g rather than front-pack claims like &ldquo;natural&rdquo;, &ldquo;organic&rdquo;, or &ldquo;sugar-free&rdquo;.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.alternatives_section.items.map((alt, idx) => (
            <div
              key={`${alt.name}-${idx}`}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <h4 className="text-base font-extrabold text-slate-900 flex items-start gap-2">
                  <ArrowRightLeft className="w-4 h-4 text-emerald-700 shrink-0 mt-1" aria-hidden="true" />
                  <span>{alt.name}</span>
                </h4>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-emerald-200 bg-white text-emerald-900 shrink-0">
                  {alt.replacement_type}
                </span>
              </div>
              <p className="text-sm text-slate-800">{alt.why_better}</p>
              <div className="pt-1 space-y-1 text-xs text-slate-700">
                <p>
                  <strong className="text-slate-900">Concern addressed: </strong>
                  {alt.concern_addressed}
                </p>
                <p>
                  <strong className="text-slate-900">What to check on the label: </strong>
                  {alt.what_to_check}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
