export type HealthProfileOption =
  | 'Diabetic'
  | 'High BP'
  | 'Nut allergy'
  | 'Lactose intolerant'
  | 'Vegan'
  | 'Vegetarian'
  | 'Gluten-free'
  | 'None';

export type AppLanguage = 'English' | 'Tamil' | 'Hindi';

export interface NutritionPer100g {
  energy_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  total_sugar_g: number | null;
  added_sugar_g: number | null;
  fat_g: number | null;
  saturated_fat_g: number | null;
  trans_fat_g: number | null;
  fiber_g: number | null;
  sodium_mg: number | null;
}

export interface AdditiveInfo {
  code: string;
  name: string;
  note: string;
}

export interface RedFlagIngredient {
  ingredient: string;
  reason: string;
  severity: 1 | 2 | 3;
}

export interface ScanResult {
  product_name: string | null;
  serving_size_g: number | null;
  servings_per_pack: number | null;
  ingredients: string[];
  nutrition_per_100g: NutritionPer100g;
  allergens: string[];
  veg_nonveg_mark: 'veg' | 'non-veg' | 'unknown';
  expiry_or_best_before: string | null;
  additives: AdditiveInfo[];
  red_flags: RedFlagIngredient[];
  health_score: number;
  verdict: 'Safe' | 'Caution' | 'Avoid';
  verdict_reason: string;
  score_explanation: string;
  healthier_alternatives: string[];
}

export interface ClaimVerification {
  claim: string;
  evidence: string;
  verdict: 'True' | 'Misleading' | 'False';
  severity: 1 | 2 | 3;
}

export interface FullPackNutrition {
  energy_kcal: number;
  sugar_g: number;
  sodium_mg: number;
  fat_g: number;
}

export interface LieDetectorResult {
  claims: ClaimVerification[];
  sugar_names_found: string[];
  sugar_teaspoons_per_serving: number;
  sugar_teaspoons_per_pack: number;
  full_pack_nutrition: FullPackNutrition;
  honesty_score: number;
  summary: string;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
  result: ScanResult;
  healthReport?: FoodHealthReport;
  profiles: HealthProfileOption[];
  language: AppLanguage;
  thumbnail?: string;
}

export interface DailyTrackingData {
  dateKey: string;
  totalSugarG: number;
  totalSodiumMg: number;
  scanCount: number;
}

export interface PersonalAlternativeItem {
  name: string;
  why_better: string;
  what_to_check: string;
  estimated_sugar_saving_g: number;
  estimated_sodium_saving_mg: number;
  prep_type: 'Ready-to-buy' | 'Quick swap';
}

export interface PersonalAlternativesResponse {
  coach_summary: string;
  alternatives: PersonalAlternativeItem[];
}

export type ActiveTab = 'home' | 'scan' | 'lie-detector' | 'compare' | 'history';

export type OcrLanguageCode = 'eng' | 'tam' | 'hin';

export type OcrEnhancementMode = 'auto' | 'high-contrast' | 'original';

export interface OcrCropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface OcrPreprocessOptions {
  crop?: OcrCropRect | null;
  rotationDeg?: 0 | 90 | 180 | 270;
  autoRotate?: boolean;
  mode?: OcrEnhancementMode;
}

export interface OcrPreprocessResult {
  originalDataUrl: string;
  processedDataUrl: string;
  width: number;
  height: number;
  appliedRotationDeg: number;
  fineDeskewDeg: number;
  warnings: string[];
}

export interface OcrBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrWordBox {
  text: string;
  confidence: number;
  bbox: OcrBbox;
}

export interface OcrLineBox {
  text: string;
  confidence: number;
  bbox: OcrBbox;
  words: OcrWordBox[];
}

export type OcrNutrientKey =
  | 'energy'
  | 'total_fat'
  | 'saturated_fat'
  | 'trans_fat'
  | 'carbs'
  | 'total_sugar'
  | 'added_sugar'
  | 'protein'
  | 'sodium'
  | 'fiber';

export interface OcrNutrientRow {
  key: OcrNutrientKey;
  label: string;
  per100g: string | null;
  perServing: string | null;
  percentDv: string | null;
  valueDisplay: string;
  unit: string | null;
  unclear: boolean;
  rawLine?: string;
}

export interface OcrNutritionSummary {
  servingSize: string | null;
  servingsPerPack: string | null;
  columnsDetected: string[];
  rows: OcrNutrientRow[];
  rawLines: string[];
}

export interface OcrStructuredSections {
  productInfo: {
    productName: string | null;
    netWeight: string | null;
    dietaryMark: string | null;
    lines: string[];
    unclear: boolean;
  };
  ingredients: {
    rawText: string | null;
    items: string[];
    unclear: boolean;
  };
  nutrition: OcrNutritionSummary;
  allergens: {
    items: string[];
    rawLines: string[];
    unclear: boolean;
  };
  manufacturing: {
    lines: string[];
    fssaiOrLicense: string | null;
    unclear: boolean;
  };
  expiry: {
    bestBeforeOrExpiry: string | null;
    mfdOrPkd: string | null;
    lines: string[];
    unclear: boolean;
  };
  otherText: string[];
}

export interface OcrExtractionResult {
  rawText: string;
  confidence: number;
  language: OcrLanguageCode;
  hasText: boolean;
  lines: OcrLineBox[];
  sections: OcrStructuredSections;
  processedImageUrl: string;
  appliedRotationDeg: number;
  fineDeskewDeg: number;
  durationMs: number;
}

export type FoodAssessmentLevel =
  | 'Good everyday option'
  | 'Better consumed occasionally'
  | 'Consider a healthier alternative';

export type IngredientRoleCategory =
  | 'Major ingredient'
  | 'Additive'
  | 'Processing ingredient';

export interface FoodHealthIngredientItem {
  name: string;
  purpose: string;
  purpose_source: 'Printed on label' | 'Inferred food-science role' | 'Unclear';
  category: IngredientRoleCategory;
}

export interface FoodHealthAdditiveItem {
  name: string;
  code: string | null;
  category_type: string;
  purpose: string;
  quantity_disclosed: boolean;
  disclosed_amount: string | null;
  safety_considerations: string;
}

export interface FoodHealthNutritionRow {
  nutrient:
    | 'Energy'
    | 'Total Fat'
    | 'Saturated Fat'
    | 'Trans Fat'
    | 'Carbohydrates'
    | 'Total Sugar'
    | 'Added Sugar'
    | 'Protein'
    | 'Sodium'
    | 'Dietary Fibre';
  per_100g: string | null;
  per_serving: string | null;
  per_package: string | null;
  percent_dv: string | null;
  uncertain: boolean;
}

export type AttentionEvidenceLevel =
  | 'High concern'
  | 'Moderate concern'
  | 'Low concern'
  | 'Insufficient information';

export interface FoodHealthAttentionItem {
  ingredient: string;
  why_attention: string;
  depends_on: string;
  possible_health_concern: string;
  evidence_level: AttentionEvidenceLevel;
  evidence_reference: string;
}

export interface FoodHealthAlternativeItem {
  name: string;
  why_better: string;
  concern_addressed: string;
  what_to_check: string;
  replacement_type: 'Direct replacement' | 'Alternative snack option';
}

export interface FoodHealthReport {
  source: 'gemini_from_ocr' | 'offline_ocr_only';
  overall_assessment: {
    product_name: string | null;
    assessment: FoodAssessmentLevel;
    nutritional_observations: string[];
    ingredient_concerns: string[];
    positive_aspects: string[];
    uncertain_ocr_warnings: string[];
  };
  ingredients_section: {
    ingredients: FoodHealthIngredientItem[];
    preservatives_and_additives: FoodHealthAdditiveItem[];
    absence_note: string;
  };
  nutrition_section: {
    serving_size: string | null;
    servings_per_pack: string | null;
    primary_basis: 'Per 100 g' | 'Per serving' | 'Per package' | 'Mixed / see columns' | 'Not Disclosed';
    rows: FoodHealthNutritionRow[];
    uncertainty_note: string | null;
  };
  attention_section: {
    items: FoodHealthAttentionItem[];
    all_clear_note: string | null;
  };
  alternatives_section: {
    items: FoodHealthAlternativeItem[];
  };
  allergens_detected: string[];
  guidance_disclaimer: string;
}

export type LieDetectorClaimVerdict =
  | 'Supported'
  | 'Partially true'
  | 'Misleading'
  | 'Unverifiable';

export interface FrontPackParsedOcr {
  productName: string | null;
  marketingClaims: string[];
  productDescriptions: string[];
  badgesAndCertifications: string[];
  unclear: boolean;
}

export interface LieDetectorClaimRow {
  marketing_claim: string;
  back_pack_evidence: string;
  verdict: LieDetectorClaimVerdict;
  explanation: string;
}

export interface LieDetectorNutritionRow {
  nutrient:
    | 'Energy'
    | 'Total Fat'
    | 'Saturated Fat'
    | 'Trans Fat'
    | 'Carbohydrates'
    | 'Total Sugar'
    | 'Added Sugar'
    | 'Protein'
    | 'Sodium'
    | 'Fibre';
  amount: string;
  reference_basis: string;
  uncertain: boolean;
}

export interface LieDetectorAttentionRow {
  ingredient: string;
  why_attention: string;
  possible_health_concern: string;
  evidence_note: string;
}

export interface LieDetectorAlternativeItem {
  name: string;
  why_better: string;
  concern_addressed: string;
  what_to_check: string;
}

export type OcrLineCategory =
  | 'BRAND_NAME'
  | 'PRODUCT_NAME'
  | 'PRODUCT_CATEGORY'
  | 'FLAVOUR_OR_VARIANT'
  | 'MARKETING_CLAIM'
  | 'INGREDIENT'
  | 'NUTRITION_VALUE'
  | 'MANUFACTURER_INFORMATION'
  | 'CUSTOMER_CARE_INFORMATION'
  | 'ADDRESS_OR_LOCATION'
  | 'LEGAL_OR_TRADEMARK_TEXT'
  | 'OTHER_TEXT';

export interface ClassifiedOcrLine {
  text: string;
  category: OcrLineCategory;
  confidence: 'high' | 'medium' | 'low';
  reason: string;
}

export type ProductMatchStatus =
  | 'MATCH_CONFIRMED'
  | 'POSSIBLE_MATCH'
  | 'MISMATCH_CONFIRMED'
  | 'INSUFFICIENT_INFORMATION';

export interface ProductIdentityProfile {
  brandName: string | null;
  productName: string | null;
  variant: string | null;
  category: string | null;
  recognizableLogos: string[];
  packagingText: string[];
  classifiedLines?: ClassifiedOcrLine[];
  confidence: 'high' | 'medium' | 'low';
  evidenceSource: 'ocr_only' | 'gemini_multimodal' | 'ocr_and_gemini';
}

export interface ProductVerificationResult {
  status: ProductMatchStatus;
  frontIdentity: ProductIdentityProfile;
  backIdentity: ProductIdentityProfile;
  reason: string;
  matchedSignals: string[];
  conflictingSignals: string[];
  requiresManualConfirmation: boolean;
  canProceedToClaimAnalysis: boolean;
  geminiUsed: boolean;
  geminiWarning?: string | null;
}

export interface LieDetectorAuditReport {
  source: 'gemini_from_ocr' | 'offline_ocr_only';
  product_match: {
    is_match: boolean;
    status?: ProductMatchStatus;
    front_product_name: string | null;
    back_product_name: string | null;
    mismatch_reason: string | null;
  };
  overall_assessment: {
    product_name: string;
    total_claims: number;
    supported_count: number;
    partially_true_count: number;
    misleading_count: number;
    unverifiable_count: number;
    no_claims_detected: boolean;
    summary_explanation: string;
  };
  claims: LieDetectorClaimRow[];
  ingredients_section: {
    ingredients: FoodHealthIngredientItem[];
    preservatives_and_additives: FoodHealthAdditiveItem[];
    absence_note: string;
  };
  nutrition_section: {
    serving_size: string | null;
    servings_per_pack: string | null;
    rows: LieDetectorNutritionRow[];
  };
  attention_section: {
    items: LieDetectorAttentionRow[];
    all_clear_note: string | null;
  };
  alternatives_section: {
    items: LieDetectorAlternativeItem[];
  };
  allergens_detected: string[];
  ocr_warnings: string[];
  guidance_disclaimer: string;
}
