import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  FlaskConical,
  HelpCircle,
  Info,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type {
  FrontPackParsedOcr,
  LieDetectorAuditReport,
  LieDetectorClaimVerdict,
  OcrExtractionResult,
} from '../types';

interface LieDetectorAuditViewProps {
  report: LieDetectorAuditReport;
  frontOcr: OcrExtractionResult | null;
  frontParsed: FrontPackParsedOcr | null;
  backOcr: OcrExtractionResult | null;
  isGeminiRunning: boolean;
  geminiError: { code: string; message: string } | null;
  onRetryGemini: () => void;
  onNewCheck: () => void;
}

function getVerdictBadge(verdict: LieDetectorClaimVerdict) {
  switch (verdict) {
    case 'Supported':
      return {
        label: 'TRUE / SUPPORTED',
        classes: 'bg-emerald-100 text-emerald-900 border-emerald-300',
        Icon: CheckCircle2,
      };
    case 'Partially true':
      return {
        label: 'PARTIALLY TRUE',
        classes: 'bg-amber-100 text-amber-900 border-amber-300',
        Icon: AlertTriangle,
      };
    case 'Misleading':
      return {
        label: 'MISLEADING',
        classes: 'bg-rose-100 text-rose-900 border-rose-300',
        Icon: XCircle,
      };
    case 'Unverifiable':
    default:
      return {
        label: 'UNVERIFIABLE',
        classes: 'bg-slate-100 text-slate-800 border-slate-300',
        Icon: HelpCircle,
      };
  }
}

export const LieDetectorAuditView: React.FC<LieDetectorAuditViewProps> = ({
  report,
  frontOcr,
  frontParsed,
  backOcr,
  isGeminiRunning,
  geminiError,
  onRetryGemini,
  onNewCheck,
}) => {
  const [showExtractedText, setShowExtractedText] = useState(false);
  const [showAllIngredients, setShowAllIngredients] = useState(false);

  const { overall_assessment: oa } = report;
  const ingredients = report.ingredients_section.ingredients;
  const visibleIngredients = showAllIngredients ? ingredients : ingredients.slice(0, 10);

  return (
    <div className="space-y-6">
      {/* Gemini Running / Fallback Banner */}
      {isGeminiRunning && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-2.5 text-sm font-semibold text-emerald-950"
        >
          <Loader2 className="w-4 h-4 animate-spin text-emerald-700 shrink-0" aria-hidden="true" />
          <span>
            Comparing claims using Gemini AI... (Offline OCR verification is shown below in the meantime.)
          </span>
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
                Gemini AI unavailable ({geminiError.code}) — showing offline OCR claim verification
              </p>
              <p className="text-xs sm:text-sm text-amber-900">
                {geminiError.message} Both OCR scans are preserved so you can retry without re-uploading.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetryGemini}
            className="min-h-[42px] px-4 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 shrink-0"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry AI Verification</span>
          </button>
        </div>
      )}

      {/* OVERALL LIE DETECTOR RESULT */}
      <section
        aria-label="Overall Claim Assessment"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5 shadow-xs"
      >
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
              <span className="text-emerald-700 flex items-center gap-1">
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                {report.source === 'gemini_from_ocr'
                  ? 'OCR + Gemini AI Claim Verification'
                  : 'Offline OCR Claim Verification'}
              </span>
              {frontOcr && backOcr && (
                <span className="text-slate-500 font-mono-num">
                  · Front OCR {frontOcr.confidence}% · Back OCR {backOcr.confidence}%
                </span>
              )}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              {oa.product_name}
            </h2>
            <p className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Overall Claim Assessment
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowExtractedText((prev) => !prev)}
              aria-expanded={showExtractedText}
              className="min-h-[42px] px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <FileText className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>{showExtractedText ? 'Hide Extracted Text' : 'View Extracted Text'}</span>
            </button>
            <button
              type="button"
              onClick={onNewCheck}
              className="min-h-[42px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-bold flex items-center gap-1.5"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>New Check</span>
            </button>
          </div>
        </div>

        {/* Claim Counts Breakdown (No misleading % or arbitrary score) */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5">
            <div className="text-xs font-semibold text-slate-500">Claims Detected</div>
            <div className="text-2xl font-extrabold font-mono-num text-slate-900 mt-1">
              {oa.total_claims}
            </div>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <div className="text-xs font-bold text-emerald-800">Supported</div>
            <div className="text-2xl font-extrabold font-mono-num text-emerald-900 mt-1">
              {oa.supported_count}
            </div>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5">
            <div className="text-xs font-bold text-amber-800">Partially True</div>
            <div className="text-2xl font-extrabold font-mono-num text-amber-900 mt-1">
              {oa.partially_true_count}
            </div>
          </div>
          <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-3.5">
            <div className="text-xs font-bold text-rose-800">Misleading</div>
            <div className="text-2xl font-extrabold font-mono-num text-rose-900 mt-1">
              {oa.misleading_count}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-slate-100/80 p-3.5 col-span-2 sm:col-span-1">
            <div className="text-xs font-bold text-slate-700">Unverifiable</div>
            <div className="text-2xl font-extrabold font-mono-num text-slate-800 mt-1">
              {oa.unverifiable_count}
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 text-sm text-slate-800 leading-relaxed">
          {oa.summary_explanation}
        </div>

        {report.ocr_warnings.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs sm:text-sm text-amber-950 space-y-1">
            <div className="font-bold flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>OCR Quality &amp; Verification Notice</span>
            </div>
            <ul className="list-disc list-inside space-y-0.5 text-amber-900">
              {report.ocr_warnings.map((w, idx) => (
                <li key={idx}>{w}</li>
              ))}
            </ul>
          </div>
        )}

        {report.allergens_detected.length > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50/50 px-4 py-3 text-sm text-amber-950">
            <strong>Allergens Detected: </strong>
            {report.allergens_detected.join(', ')}
          </div>
        )}
      </section>

      {/* Optional View Extracted Text Panel */}
      {showExtractedText && (
        <section
          aria-label="Extracted OCR Text"
          className="hc-surface rounded-3xl border border-emerald-200 bg-white p-5 space-y-4"
        >
          <h3 className="text-base font-extrabold text-slate-900">
            Extracted OCR Text (Front &amp; Back)
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                Front of Pack OCR {frontOcr ? `(${frontOcr.confidence}% confidence)` : ''}
              </div>
              {frontParsed && frontParsed.badgesAndCertifications.length > 0 && (
                <div className="text-xs text-emerald-800">
                  Badges detected: {frontParsed.badgesAndCertifications.join(', ')}
                </div>
              )}
              <pre className="w-full max-h-64 overflow-y-auto whitespace-pre-wrap break-words select-text rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono-num text-xs text-slate-800">
                {frontOcr?.rawText || '(No front text extracted)'}
              </pre>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                Back of Pack OCR {backOcr ? `(${backOcr.confidence}% confidence)` : ''}
              </div>
              <pre className="w-full max-h-64 overflow-y-auto whitespace-pre-wrap break-words select-text rounded-2xl border border-slate-200 bg-slate-50 p-3.5 font-mono-num text-xs text-slate-800">
                {backOcr?.rawText || '(No back text extracted)'}
              </pre>
            </div>
          </div>
        </section>
      )}

      {/* CLAIM-BY-CLAIM VERIFICATION TABLE */}
      <section
        aria-label="Claim-by-Claim Verification Table"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div>
          <h3 className="text-xl font-extrabold text-slate-900">
            Claim-by-Claim Verification
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Each detected front-pack marketing statement compared individually against back-pack ingredients and nutrition facts.
          </p>
        </div>

        {oa.no_claims_detected || report.claims.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-700">
            No verifiable marketing or nutrition claims were detected on the front-of-pack image. Check{' '}
            <button
              type="button"
              onClick={() => setShowExtractedText(true)}
              className="font-bold text-emerald-700 underline"
            >
              View Extracted Text
            </button>{' '}
            to verify whether the front label text was sharp enough to read.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  <th className="py-3 px-3.5">Marketing Claim</th>
                  <th className="py-3 px-3.5">Back-Pack Evidence</th>
                  <th className="py-3 px-3.5">Verdict</th>
                  <th className="py-3 px-3.5">Explanation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.claims.map((row, idx) => {
                  const badge = getVerdictBadge(row.verdict);
                  const BadgeIcon = badge.Icon;
                  return (
                    <tr key={`${row.marketing_claim}-${idx}`} className="align-top hover:bg-slate-50/60">
                      <td className="py-3 px-3.5 font-bold text-slate-900 min-w-[160px]">
                        &ldquo;{row.marketing_claim}&rdquo;
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 min-w-[210px]">
                        {row.back_pack_evidence}
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-2.5 py-1 rounded-md border ${badge.classes}`}
                        >
                          <BadgeIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{badge.label}</span>
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-slate-800 min-w-[220px]">
                        {row.explanation}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* INGREDIENTS AND PRESERVATIVES ANALYSIS */}
      <section
        aria-label="Ingredients and Preservatives Analysis"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-5"
      >
        <h3 className="text-xl font-extrabold text-slate-900">
          Ingredients and Preservatives Analysis
        </h3>

        <div className="space-y-2.5">
          <h4 className="text-base font-extrabold text-slate-900">
            A. Complete Ingredients List ({ingredients.length})
          </h4>
          {ingredients.length === 0 ? (
            <p className="text-sm text-slate-600">
              Ingredients list could not be cleanly parsed from the back-pack OCR text.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-600">
                      <th className="py-2.5 px-3.5">#</th>
                      <th className="py-2.5 px-3.5">Ingredient</th>
                      <th className="py-2.5 px-3.5">Category</th>
                      <th className="py-2.5 px-3.5">Purpose</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleIngredients.map((ing, idx) => (
                      <tr key={`${ing.name}-${idx}`}>
                        <td className="py-2.5 px-3.5 font-mono-num text-xs text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3.5 font-semibold text-slate-900">{ing.name}</td>
                        <td className="py-2.5 px-3.5 text-xs font-bold text-slate-700 whitespace-nowrap">
                          {ing.category}
                        </td>
                        <td className="py-2.5 px-3.5 text-slate-700">{ing.purpose}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ingredients.length > 10 && (
                <button
                  type="button"
                  onClick={() => setShowAllIngredients((prev) => !prev)}
                  className="text-xs font-bold text-emerald-700 hover:underline flex items-center gap-1"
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

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <h4 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>
              B. Detected Preservatives and Additives ({report.ingredients_section.preservatives_and_additives.length})
            </span>
          </h4>

          {report.ingredients_section.preservatives_and_additives.length === 0 ? (
            <p className="text-sm text-slate-600">
              No synthetic preservatives, artificial colors, sweeteners, or flavor enhancers were detected in the readable ingredients list.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {report.ingredients_section.preservatives_and_additives.map((add, idx) => (
                <div
                  key={`${add.name}-${idx}`}
                  className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900">{add.name}</div>
                      <div className="text-xs text-slate-600">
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
                    <strong>Purpose:</strong> {add.purpose}
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    <strong>Safety considerations:</strong> {add.safety_considerations}
                  </p>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-slate-500">{report.ingredients_section.absence_note}</p>
        </div>
      </section>

      {/* NUTRITIONAL ANALYSIS */}
      <section
        aria-label="Nutritional Analysis"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div>
          <h3 className="text-xl font-extrabold text-slate-900">Nutritional Analysis</h3>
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
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                <th className="py-2.5 px-3.5">Nutrient</th>
                <th className="py-2.5 px-3.5">Amount</th>
                <th className="py-2.5 px-3.5">Reference Basis</th>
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
                  <td className="py-2.5 px-3.5 font-mono-num text-xs sm:text-sm">
                    {row.amount === 'Not Disclosed' ? (
                      <span className="text-slate-400">Not Disclosed</span>
                    ) : (
                      <span className="font-bold text-slate-900">{row.amount}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3.5 text-xs sm:text-sm text-slate-600">
                    {row.reference_basis}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* INGREDIENTS THAT NEED ATTENTION */}
      <section
        aria-label="Ingredients That Need Attention"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div className="flex items-start gap-2.5">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-1" aria-hidden="true" />
          <div>
            <h3 className="text-xl font-extrabold text-slate-900">
              Ingredients That Need Attention
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
              Relevant nutritional or additive considerations depending on portion size, frequency, and personal sensitivity — not a medical diagnosis.
            </p>
          </div>
        </div>

        {report.attention_section.items.length === 0 ? (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-950">
            {report.attention_section.all_clear_note ||
              'No major nutrient or additive concerns were identified from the readable text.'}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-700">
                  <th className="py-3 px-3.5">Ingredient</th>
                  <th className="py-3 px-3.5">Why It Needs Attention</th>
                  <th className="py-3 px-3.5">Possible Health Concern</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.attention_section.items.map((item, idx) => (
                  <tr key={`${item.ingredient}-${idx}`} className="align-top hover:bg-slate-50/60">
                    <td className="py-3 px-3.5 font-bold text-slate-900 min-w-[150px]">
                      {item.ingredient}
                    </td>
                    <td className="py-3 px-3.5 text-slate-800 min-w-[220px]">
                      {item.why_attention}
                    </td>
                    <td className="py-3 px-3.5 text-slate-800 space-y-1 min-w-[240px]">
                      <p>{item.possible_health_concern}</p>
                      <p className="text-xs text-slate-500">
                        <strong>Evidence context:</strong> {item.evidence_note}
                      </p>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* HEALTHIER FOOD ALTERNATIVES */}
      <section
        aria-label="Healthier Food Alternatives"
        className="hc-surface rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 space-y-4"
      >
        <div>
          <h3 className="text-xl font-extrabold text-slate-900">
            Healthier Food Alternatives
          </h3>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            Practical everyday options matched to this product — verify actual nutrition values on the label rather than &ldquo;natural&rdquo; or &ldquo;organic&rdquo; buzzwords.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {report.alternatives_section.items.map((alt, idx) => (
            <div
              key={`${alt.name}-${idx}`}
              className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 sm:p-5 space-y-2"
            >
              <h4 className="text-base font-extrabold text-slate-900 flex items-start gap-2">
                <ArrowRightLeft className="w-4 h-4 text-emerald-700 shrink-0 mt-1" aria-hidden="true" />
                <span>{alt.name}</span>
              </h4>
              <p className="text-sm text-slate-800">{alt.why_better}</p>
              <div className="text-xs text-slate-700 space-y-1 pt-1">
                <p>
                  <strong className="text-slate-900">Concern addressed: </strong>
                  {alt.concern_addressed}
                </p>
                <p>
                  <strong className="text-slate-900">What to check on its label: </strong>
                  {alt.what_to_check}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <p className="text-xs text-slate-500 flex items-center gap-1.5 justify-center pt-1">
        <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{report.guidance_disclaimer}</span>
      </p>
    </div>
  );
};
