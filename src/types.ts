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
  profiles: HealthProfileOption[];
  language: AppLanguage;
  thumbnail?: string;
}

export type ActiveTab = 'home' | 'scan' | 'lie-detector' | 'compare' | 'history';
