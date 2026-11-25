import type {
  AppLanguage,
  HealthProfileOption,
  NutritionPer100g,
  ScanResult,
} from '../types';

export async function compressImageFile(file: File | Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const dataUrl = reader.result;
      if (typeof dataUrl !== 'string') {
        reject(new Error('Invalid image format.'));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error('This file does not appear to be a valid image (try JPEG or PNG).'));
      img.onload = () => {
        const maxDim = 1800;
        let { width, height } = img;
        if (width < 40 || height < 40) {
          reject(new Error('Image resolution is too small to read a food label.'));
          return;
        }
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, width, height);

        let compressed = canvas.toDataURL('image/jpeg', 0.88);
        if (compressed.length > 1_600_000) {
          compressed = canvas.toDataURL('image/jpeg', 0.76);
        }
        if (compressed.length > 1_800_000) {
          compressed = canvas.toDataURL('image/jpeg', 0.65);
        }
        resolve(compressed);
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function computePerServing(
  per100g: NutritionPer100g,
  servingSizeG: number | null
): NutritionPer100g | null {
  if (!servingSizeG || servingSizeG <= 0) return null;
  const factor = servingSizeG / 100;
  const scale = (val: number | null) =>
    val === null || Number.isNaN(val) ? null : Math.round(val * factor * 10) / 10;

  return {
    energy_kcal: scale(per100g.energy_kcal),
    protein_g: scale(per100g.protein_g),
    carbs_g: scale(per100g.carbs_g),
    total_sugar_g: scale(per100g.total_sugar_g),
    added_sugar_g: scale(per100g.added_sugar_g),
    fat_g: scale(per100g.fat_g),
    saturated_fat_g: scale(per100g.saturated_fat_g),
    trans_fat_g: scale(per100g.trans_fat_g),
    fiber_g: scale(per100g.fiber_g),
    sodium_mg: scale(per100g.sodium_mg),
  };
}

export function detectProfileAllergenConflicts(
  result: ScanResult,
  profiles: HealthProfileOption[]
): string[] {
  const active = profiles.filter((p) => p !== 'None');
  if (active.length === 0) return [];

  const haystack = [
    ...result.allergens,
    ...result.ingredients,
    ...result.red_flags.map((r) => r.ingredient),
  ]
    .join(' | ')
    .toLowerCase();

  const conflicts: string[] = [];

  if (active.includes('Nut allergy')) {
    const nutMatches = ['nut', 'almond', 'cashew', 'peanut', 'walnut', 'hazelnut', 'pistachio', 'pecan', 'பாதாம்', 'முந்திரி', 'बादाम', 'काजू', 'मूंगफली'];
    if (nutMatches.some((kw) => haystack.includes(kw))) {
      conflicts.push('Nut allergy: Nuts or tree nut traces detected on this label.');
    }
  }

  if (active.includes('Lactose intolerant')) {
    const dairyMatches = ['milk', 'whey', 'lactose', 'casein', 'butter', 'cheese', 'cream', 'ghee', 'dairy', 'பால்', 'दूध', 'मिल्क', 'व्हे'];
    if (dairyMatches.some((kw) => haystack.includes(kw))) {
      conflicts.push('Lactose intolerant: Dairy or milk derivatives found.');
    }
  }

  if (active.includes('Vegan')) {
    const animalMatches = ['milk', 'whey', 'casein', 'honey', 'egg', 'gelatin', 'meat', 'chicken', 'fish', 'butter', 'ghee', 'பால்', 'தேன்', 'दूध', 'शहद', 'मिल्क'];
    if (result.veg_nonveg_mark === 'non-veg' || animalMatches.some((kw) => haystack.includes(kw))) {
      conflicts.push('Vegan: Animal-derived ingredient or non-veg mark detected.');
    }
  }

  if (active.includes('Vegetarian')) {
    const meatMatches = ['meat', 'chicken', 'beef', 'pork', 'fish', 'gelatin', 'lard', 'tallow', 'anchovy', 'egg'];
    if (result.veg_nonveg_mark === 'non-veg' || meatMatches.some((kw) => haystack.includes(kw))) {
      conflicts.push('Vegetarian: Non-vegetarian ingredient or mark detected.');
    }
  }

  if (active.includes('Gluten-free')) {
    const glutenMatches = ['wheat', 'gluten', 'maida', 'barley', 'rye', 'malt', 'oats', 'semolina', 'கோதுமை', 'மைதா', 'ஓட்ஸ்', 'गेहूं', 'मैदा', 'ओट्स'];
    if (glutenMatches.some((kw) => haystack.includes(kw))) {
      conflicts.push('Gluten-free: Gluten-containing grain or cross-contact risk detected.');
    }
  }

  return conflicts;
}

export function getEstimatedServingNutrition(result: ScanResult): {
  sugar_g: number;
  sodium_mg: number;
} {
  const n = result.nutrition_per_100g;
  const factor = result.serving_size_g && result.serving_size_g > 0 ? result.serving_size_g / 100 : 1;
  const sugar = (n.total_sugar_g ?? n.added_sugar_g ?? 0) * factor;
  const sodium = (n.sodium_mg ?? 0) * factor;
  return {
    sugar_g: Math.round(sugar * 10) / 10,
    sodium_mg: Math.round(sodium),
  };
}

export function speakText(
  text: string,
  language: AppLanguage,
  onStart?: () => void,
  onEnd?: () => void
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = language === 'Tamil' ? 'ta-IN' : language === 'Hindi' ? 'hi-IN' : 'en-IN';
  utterance.rate = 0.96;
  utterance.onstart = () => onStart?.();
  utterance.onend = () => onEnd?.();
  utterance.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utterance);
  return true;
}

export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}
