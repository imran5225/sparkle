import express from 'express';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function resolveGeminiKeyEntry() {
  const candidates = [
    ['GEMINI_API_KEY', process.env.GEMINI_API_KEY],
    ['SPARKLE', process.env.SPARKLE],
    ['SPARKLE_API_KEY', process.env.SPARKLE_API_KEY],
    ['sparkle', process.env.sparkle],
    ['sparkle_api_key', process.env.sparkle_api_key],
    ['Sparkle', process.env.Sparkle],
  ];
  for (const [source, raw] of candidates) {
    const trimmed = raw?.trim();
    if (trimmed) {
      return { source, key: trimmed };
    }
  }
  return null;
}

function resolveGeminiApiKey() {
  return resolveGeminiKeyEntry()?.key;
}

function getAiClient() {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function buildSystemInstruction(profiles, language) {
  const profileStr = profiles.length > 0 ? profiles.join(', ') : 'None';
  return [
    'You are SmartPack, a consumer food label reader that helps everyday shoppers understand packaged food labels.',
    'STRICT RULES:',
    '1. Only report what is actually visible on the label. If a nutrition value, serving size, expiry date, or product name is unreadable or missing, return null. Never invent or guess numbers.',
    `2. Adjust the verdict ("Safe", "Caution", or "Avoid") and health_score (0-100) specifically for the user's selected health profile: [${profileStr}]. For example: high sugar or high glycemic carbs must be penalized heavily for Diabetic; high sodium for High BP; any nut/peanut/tree nut trace for Nut allergy; milk/whey/casein/lactose for Lactose intolerant; any animal ingredient for Vegan; meat/fish/egg/gelatin for Vegetarian; wheat/barley/rye/malt/gluten for Gluten-free.`,
    '3. Use simple, friendly, non-medical language. Never provide medical advice or diagnoses; frame outputs strictly as consumer guidance.',
    `4. Write ALL descriptive text fields (verdict_reason, score_explanation, red_flags[].reason, additives[].note, healthier_alternatives, claims[].evidence, summary) in ${language}. Keep JSON keys and enum values ("Safe", "Caution", "Avoid", "veg", "non-veg", "unknown", "True", "Misleading", "False") in English as required by the schema.`,
    '5. Never name or shame specific brands in explanations; describe the label facts only. Healthier alternatives must be generic product types, never brand names.',
    '6. If the uploaded photo is blurry, too dark, completely unreadable, or NOT a packaged food label/product, set image_readable to false and explain briefly in unreadable_reason.',
  ].join('\n');
}

const scanSchema = {
  type: Type.OBJECT,
  properties: {
    image_readable: { type: Type.BOOLEAN },
    unreadable_reason: { type: Type.STRING, nullable: true },
    product_name: { type: Type.STRING, nullable: true },
    serving_size_g: { type: Type.NUMBER, nullable: true },
    servings_per_pack: { type: Type.NUMBER, nullable: true },
    ingredients: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    nutrition_per_100g: {
      type: Type.OBJECT,
      properties: {
        energy_kcal: { type: Type.NUMBER, nullable: true },
        protein_g: { type: Type.NUMBER, nullable: true },
        carbs_g: { type: Type.NUMBER, nullable: true },
        total_sugar_g: { type: Type.NUMBER, nullable: true },
        added_sugar_g: { type: Type.NUMBER, nullable: true },
        fat_g: { type: Type.NUMBER, nullable: true },
        saturated_fat_g: { type: Type.NUMBER, nullable: true },
        trans_fat_g: { type: Type.NUMBER, nullable: true },
        fiber_g: { type: Type.NUMBER, nullable: true },
        sodium_mg: { type: Type.NUMBER, nullable: true },
      },
      required: [
        'energy_kcal',
        'protein_g',
        'carbs_g',
        'total_sugar_g',
        'added_sugar_g',
        'fat_g',
        'saturated_fat_g',
        'trans_fat_g',
        'fiber_g',
        'sodium_mg',
      ],
    },
    allergens: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    veg_nonveg_mark: {
      type: Type.STRING,
      enum: ['veg', 'non-veg', 'unknown'],
    },
    expiry_or_best_before: { type: Type.STRING, nullable: true },
    additives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          code: { type: Type.STRING },
          name: { type: Type.STRING },
          note: { type: Type.STRING },
        },
        required: ['code', 'name', 'note'],
      },
    },
    red_flags: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          ingredient: { type: Type.STRING },
          reason: { type: Type.STRING },
          severity: { type: Type.INTEGER },
        },
        required: ['ingredient', 'reason', 'severity'],
      },
    },
    health_score: { type: Type.NUMBER },
    verdict: {
      type: Type.STRING,
      enum: ['Safe', 'Caution', 'Avoid'],
    },
    verdict_reason: { type: Type.STRING },
    score_explanation: { type: Type.STRING },
    healthier_alternatives: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'image_readable',
    'product_name',
    'serving_size_g',
    'servings_per_pack',
    'ingredients',
    'nutrition_per_100g',
    'allergens',
    'veg_nonveg_mark',
    'expiry_or_best_before',
    'additives',
    'red_flags',
    'health_score',
    'verdict',
    'verdict_reason',
    'score_explanation',
    'healthier_alternatives',
  ],
};

const lieDetectorSchema = {
  type: Type.OBJECT,
  properties: {
    image_readable: { type: Type.BOOLEAN },
    unreadable_reason: { type: Type.STRING, nullable: true },
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          claim: { type: Type.STRING },
          evidence: { type: Type.STRING },
          verdict: { type: Type.STRING, enum: ['True', 'Misleading', 'False'] },
          severity: { type: Type.INTEGER },
        },
        required: ['claim', 'evidence', 'verdict', 'severity'],
      },
    },
    sugar_names_found: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    sugar_teaspoons_per_serving: { type: Type.NUMBER },
    sugar_teaspoons_per_pack: { type: Type.NUMBER },
    full_pack_nutrition: {
      type: Type.OBJECT,
      properties: {
        energy_kcal: { type: Type.NUMBER },
        sugar_g: { type: Type.NUMBER },
        sodium_mg: { type: Type.NUMBER },
        fat_g: { type: Type.NUMBER },
      },
      required: ['energy_kcal', 'sugar_g', 'sodium_mg', 'fat_g'],
    },
    honesty_score: { type: Type.NUMBER },
    summary: { type: Type.STRING },
  },
  required: [
    'image_readable',
    'claims',
    'sugar_names_found',
    'sugar_teaspoons_per_serving',
    'sugar_teaspoons_per_pack',
    'full_pack_nutrition',
    'honesty_score',
    'summary',
  ],
};

const NUTRITION_ROW_ORDER = [
  'Energy',
  'Total Fat',
  'Saturated Fat',
  'Trans Fat',
  'Carbohydrates',
  'Total Sugar',
  'Added Sugar',
  'Protein',
  'Sodium',
  'Dietary Fibre',
];

const foodHealthReportSchema = {
  type: Type.OBJECT,
  properties: {
    image_readable: { type: Type.BOOLEAN },
    unreadable_reason: { type: Type.STRING, nullable: true },
    overall_assessment: {
      type: Type.OBJECT,
      properties: {
        product_name: { type: Type.STRING, nullable: true },
        assessment: {
          type: Type.STRING,
          enum: [
            'Good everyday option',
            'Better consumed occasionally',
            'Consider a healthier alternative',
          ],
        },
        nutritional_observations: { type: Type.ARRAY, items: { type: Type.STRING } },
        ingredient_concerns: { type: Type.ARRAY, items: { type: Type.STRING } },
        positive_aspects: { type: Type.ARRAY, items: { type: Type.STRING } },
        uncertain_ocr_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
      },
      required: [
        'product_name',
        'assessment',
        'nutritional_observations',
        'ingredient_concerns',
        'positive_aspects',
        'uncertain_ocr_warnings',
      ],
    },
    ingredients_section: {
      type: Type.OBJECT,
      properties: {
        ingredients: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              purpose: { type: Type.STRING },
              purpose_source: {
                type: Type.STRING,
                enum: ['Printed on label', 'Inferred food-science role', 'Unclear'],
              },
              category: {
                type: Type.STRING,
                enum: ['Major ingredient', 'Additive', 'Processing ingredient'],
              },
            },
            required: ['name', 'purpose', 'purpose_source', 'category'],
          },
        },
        preservatives_and_additives: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              code: { type: Type.STRING, nullable: true },
              category_type: { type: Type.STRING },
              purpose: { type: Type.STRING },
              quantity_disclosed: { type: Type.BOOLEAN },
              disclosed_amount: { type: Type.STRING, nullable: true },
              safety_considerations: { type: Type.STRING },
            },
            required: [
              'name',
              'code',
              'category_type',
              'purpose',
              'quantity_disclosed',
              'disclosed_amount',
              'safety_considerations',
            ],
          },
        },
        absence_note: { type: Type.STRING },
      },
      required: ['ingredients', 'preservatives_and_additives', 'absence_note'],
    },
    nutrition_section: {
      type: Type.OBJECT,
      properties: {
        serving_size: { type: Type.STRING, nullable: true },
        servings_per_pack: { type: Type.STRING, nullable: true },
        primary_basis: {
          type: Type.STRING,
          enum: ['Per 100 g', 'Per serving', 'Per package', 'Mixed / see columns', 'Not Disclosed'],
        },
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              nutrient: {
                type: Type.STRING,
                enum: NUTRITION_ROW_ORDER,
              },
              per_100g: { type: Type.STRING, nullable: true },
              per_serving: { type: Type.STRING, nullable: true },
              per_package: { type: Type.STRING, nullable: true },
              percent_dv: { type: Type.STRING, nullable: true },
              uncertain: { type: Type.BOOLEAN },
            },
            required: ['nutrient', 'per_100g', 'per_serving', 'per_package', 'percent_dv', 'uncertain'],
          },
        },
        uncertainty_note: { type: Type.STRING, nullable: true },
      },
      required: ['serving_size', 'servings_per_pack', 'primary_basis', 'rows', 'uncertainty_note'],
    },
    attention_section: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              ingredient: { type: Type.STRING },
              why_attention: { type: Type.STRING },
              depends_on: { type: Type.STRING },
              possible_health_concern: { type: Type.STRING },
              evidence_level: {
                type: Type.STRING,
                enum: ['High concern', 'Moderate concern', 'Low concern', 'Insufficient information'],
              },
              evidence_reference: { type: Type.STRING },
            },
            required: [
              'ingredient',
              'why_attention',
              'depends_on',
              'possible_health_concern',
              'evidence_level',
              'evidence_reference',
            ],
          },
        },
        all_clear_note: { type: Type.STRING, nullable: true },
      },
      required: ['items', 'all_clear_note'],
    },
    alternatives_section: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              why_better: { type: Type.STRING },
              concern_addressed: { type: Type.STRING },
              what_to_check: { type: Type.STRING },
              replacement_type: {
                type: Type.STRING,
                enum: ['Direct replacement', 'Alternative snack option'],
              },
            },
            required: [
              'name',
              'why_better',
              'concern_addressed',
              'what_to_check',
              'replacement_type',
            ],
          },
        },
      },
      required: ['items'],
    },
    allergens_detected: { type: Type.ARRAY, items: { type: Type.STRING } },
    guidance_disclaimer: { type: Type.STRING },
  },
  required: [
    'image_readable',
    'overall_assessment',
    'ingredients_section',
    'nutrition_section',
    'attention_section',
    'alternatives_section',
    'allergens_detected',
    'guidance_disclaimer',
  ],
};

const LIE_NUTRITION_ROW_ORDER = [
  'Energy',
  'Total Fat',
  'Saturated Fat',
  'Trans Fat',
  'Carbohydrates',
  'Total Sugar',
  'Added Sugar',
  'Protein',
  'Sodium',
  'Fibre',
];

const lieDetectorAuditSchema = {
  type: Type.OBJECT,
  properties: {
    product_match: {
      type: Type.OBJECT,
      properties: {
        is_match: { type: Type.BOOLEAN },
        front_product_name: { type: Type.STRING, nullable: true },
        back_product_name: { type: Type.STRING, nullable: true },
        mismatch_reason: { type: Type.STRING, nullable: true },
      },
      required: ['is_match', 'front_product_name', 'back_product_name', 'mismatch_reason'],
    },
    overall_assessment: {
      type: Type.OBJECT,
      properties: {
        product_name: { type: Type.STRING },
        no_claims_detected: { type: Type.BOOLEAN },
        summary_explanation: { type: Type.STRING },
      },
      required: ['product_name', 'no_claims_detected', 'summary_explanation'],
    },
    claims: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          marketing_claim: { type: Type.STRING },
          back_pack_evidence: { type: Type.STRING },
          verdict: {
            type: Type.STRING,
            enum: ['Supported', 'Partially true', 'Misleading', 'Unverifiable'],
          },
          explanation: { type: Type.STRING },
        },
        required: ['marketing_claim', 'back_pack_evidence', 'verdict', 'explanation'],
      },
    },
    ingredients_section: {
      type: Type.OBJECT,
      properties: {
        ingredients: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              purpose: { type: Type.STRING },
              purpose_source: {
                type: Type.STRING,
                enum: ['Printed on label', 'Inferred food-science role', 'Unclear'],
              },
              category: {
                type: Type.STRING,
                enum: ['Major ingredient', 'Additive', 'Processing ingredient'],
              },
            },
            required: ['name', 'purpose', 'purpose_source', 'category'],
          },
        },
        preservatives_and_additives: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              code: { type: Type.STRING, nullable: true },
              category_type: { type: Type.STRING },
              purpose: { type: Type.STRING },
              quantity_disclosed: { type: Type.BOOLEAN },
              disclosed_amount: { type: Type.STRING, nullable: true },
              safety_considerations: { type: Type.STRING },
            },
            required: [
              'name',
              'code',
              'category_type',
              'purpose',
              'quantity_disclosed',
              'disclosed_amount',
              'safety_considerations',
            ],
          },
        },
        absence_note: { type: Type.STRING },
      },
      required: ['ingredients', 'preservatives_and_additives', 'absence_note'],
    },
    nutrition_section: {
      type: Type.OBJECT,
      properties: {
        serving_size: { type: Type.STRING, nullable: true },
        servings_per_pack: { type: Type.STRING, nullable: true },
        rows: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              nutrient: {
                type: Type.STRING,
                enum: LIE_NUTRITION_ROW_ORDER,
              },
              amount: { type: Type.STRING },
              reference_basis: { type: Type.STRING },
              uncertain: { type: Type.BOOLEAN },
            },
            required: ['nutrient', 'amount', 'reference_basis', 'uncertain'],
          },
        },
      },
      required: ['serving_size', 'servings_per_pack', 'rows'],
    },
    attention_section: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              ingredient: { type: Type.STRING },
              why_attention: { type: Type.STRING },
              possible_health_concern: { type: Type.STRING },
              evidence_note: { type: Type.STRING },
            },
            required: ['ingredient', 'why_attention', 'possible_health_concern', 'evidence_note'],
          },
        },
        all_clear_note: { type: Type.STRING, nullable: true },
      },
      required: ['items', 'all_clear_note'],
    },
    alternatives_section: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              name: { type: Type.STRING },
              why_better: { type: Type.STRING },
              concern_addressed: { type: Type.STRING },
              what_to_check: { type: Type.STRING },
            },
            required: ['name', 'why_better', 'concern_addressed', 'what_to_check'],
          },
        },
      },
      required: ['items'],
    },
    allergens_detected: { type: Type.ARRAY, items: { type: Type.STRING } },
    ocr_warnings: { type: Type.ARRAY, items: { type: Type.STRING } },
    guidance_disclaimer: { type: Type.STRING },
  },
  required: [
    'product_match',
    'overall_assessment',
    'claims',
    'ingredients_section',
    'nutrition_section',
    'attention_section',
    'alternatives_section',
    'allergens_detected',
    'ocr_warnings',
    'guidance_disclaimer',
  ],
};

function isValidScanPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (typeof obj.image_readable !== 'boolean') return false;
  if (!obj.image_readable) return true;
  return (
    Array.isArray(obj.ingredients) &&
    typeof obj.nutrition_per_100g === 'object' &&
    obj.nutrition_per_100g !== null &&
    Array.isArray(obj.allergens) &&
    typeof obj.health_score === 'number' &&
    (obj.verdict === 'Safe' || obj.verdict === 'Caution' || obj.verdict === 'Avoid') &&
    typeof obj.verdict_reason === 'string'
  );
}

function toFiniteOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeScanResult(raw) {
  const n =
    raw.nutrition_per_100g && typeof raw.nutrition_per_100g === 'object'
      ? raw.nutrition_per_100g
      : {};

  const nutrition = {
    energy_kcal: toFiniteOrNull(n.energy_kcal),
    protein_g: toFiniteOrNull(n.protein_g),
    carbs_g: toFiniteOrNull(n.carbs_g),
    total_sugar_g: toFiniteOrNull(n.total_sugar_g),
    added_sugar_g: toFiniteOrNull(n.added_sugar_g),
    fat_g: toFiniteOrNull(n.fat_g),
    saturated_fat_g: toFiniteOrNull(n.saturated_fat_g),
    trans_fat_g: toFiniteOrNull(n.trans_fat_g),
    fiber_g: toFiniteOrNull(n.fiber_g),
    sodium_mg: toFiniteOrNull(n.sodium_mg),
  };

  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients.map((item) => String(item).trim()).filter(Boolean)
    : [];

  const allergens = Array.isArray(raw.allergens)
    ? raw.allergens.map((item) => String(item).trim()).filter(Boolean)
    : [];

  const additives = Array.isArray(raw.additives)
    ? raw.additives
        .filter((a) => a && typeof a === 'object')
        .map((obj) => ({
          code: typeof obj.code === 'string' ? obj.code.trim() : '',
          name: typeof obj.name === 'string' ? obj.name.trim() : '',
          note: typeof obj.note === 'string' ? obj.note.trim() : '',
        }))
        .filter((a) => a.code || a.name)
    : [];

  const red_flags = Array.isArray(raw.red_flags)
    ? raw.red_flags
        .filter((r) => r && typeof r === 'object')
        .map((obj) => {
          const sev = Number(obj.severity);
          return {
            ingredient: typeof obj.ingredient === 'string' ? obj.ingredient.trim() : 'Ingredient',
            reason: typeof obj.reason === 'string' ? obj.reason.trim() : '',
            severity: sev === 1 || sev === 2 || sev === 3 ? sev : 2,
          };
        })
    : [];

  const healthier_alternatives = Array.isArray(raw.healthier_alternatives)
    ? raw.healthier_alternatives.map((item) => String(item).trim()).filter(Boolean)
    : [];

  const rawScore = Number(raw.health_score);
  const health_score = Number.isFinite(rawScore)
    ? Math.max(0, Math.min(100, Math.round(rawScore)))
    : 50;

  return {
    product_name:
      typeof raw.product_name === 'string' && raw.product_name.trim()
        ? raw.product_name.trim()
        : null,
    serving_size_g: toFiniteOrNull(raw.serving_size_g),
    servings_per_pack: toFiniteOrNull(raw.servings_per_pack),
    ingredients,
    nutrition_per_100g: nutrition,
    allergens,
    veg_nonveg_mark:
      raw.veg_nonveg_mark === 'veg' || raw.veg_nonveg_mark === 'non-veg'
        ? raw.veg_nonveg_mark
        : 'unknown',
    expiry_or_best_before:
      typeof raw.expiry_or_best_before === 'string' && raw.expiry_or_best_before.trim()
        ? raw.expiry_or_best_before.trim()
        : null,
    additives,
    red_flags,
    health_score,
    verdict: raw.verdict === 'Safe' || raw.verdict === 'Avoid' ? raw.verdict : 'Caution',
    verdict_reason: typeof raw.verdict_reason === 'string' ? raw.verdict_reason.trim() : '',
    score_explanation: typeof raw.score_explanation === 'string' ? raw.score_explanation.trim() : '',
    healthier_alternatives,
  };
}

function isValidLiePayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (typeof obj.image_readable !== 'boolean') return false;
  if (!obj.image_readable) return true;
  return (
    Array.isArray(obj.claims) &&
    Array.isArray(obj.sugar_names_found) &&
    typeof obj.sugar_teaspoons_per_serving === 'number' &&
    typeof obj.sugar_teaspoons_per_pack === 'number' &&
    typeof obj.full_pack_nutrition === 'object' &&
    obj.full_pack_nutrition !== null &&
    typeof obj.honesty_score === 'number' &&
    typeof obj.summary === 'string'
  );
}

function buildFoodHealthSystemInstruction(profiles, language) {
  const profileStr = profiles.length > 0 ? profiles.join(', ') : 'None';
  return [
    'You are a careful nutrition-data analyst and food scientist analyzing OCR-extracted text from a packaged food label.',
    'STRICT ACCURACY & MEDICAL-SAFETY RULES:',
    '1. Do NOT invent missing nutritional values, serving sizes, or ingredient quantities. If a nutrient or quantity is absent or unreadable in the OCR text, set it to null (never guess).',
    '2. Keep Per 100 g, Per serving, and Per package values strictly in their separate columns with their original units (e.g., "520 kcal", "18.4 g", "310 mg"). NEVER mix or recalculate per-serving into per-100g.',
    '3. Do NOT assume preservatives or additives are absent unless stated; list only what appears in the OCR text and note that undisclosed items cannot be confirmed.',
    '4. For every ingredient, distinguish whether its role is "Printed on label" or "Inferred food-science role" (or "Unclear"). Classify each as "Major ingredient", "Additive", or "Processing ingredient".',
    '5. For preservatives and additives (sodium benzoate, potassium sorbate, sodium nitrite, BHA, BHT, artificial colors, sweeteners, flavor enhancers, emulsifiers, stabilizers), include E-number/INS code if identifiable, purpose, whether quantity is disclosed, and balanced evidence-based safety considerations — do NOT automatically label every additive dangerous.',
    `6. Tailor observations and attention items to the user's active health profile(s): [${profileStr}].`,
    '7. In attention_section ("Ingredients That Need Attention"), explain concerns simply, state what risk depends on (quantity, frequency of consumption, or individual sensitivity), distinguish established vs limited evidence, cite recognized public-health references when applicable (e.g., WHO, EFSA, JECFA), avoid medical diagnoses or exaggerated disease claims, and strictly use the 4 evidence levels: "High concern", "Moderate concern", "Low concern", "Insufficient information".',
    '8. Do NOT judge healthiness using an arbitrary single 0-100 numeric score. Use only the 3-tier assessment: "Good everyday option", "Better consumed occasionally", or "Consider a healthier alternative".',
    '9. Recommend practical, affordable Better Alternatives explaining why each is better, which concern it addresses, what to check on its label, and whether it is a "Direct replacement" or "Alternative snack option". Never assume "natural", "organic", or "sugar-free" automatically means healthier.',
    '10. Flag any likely OCR errors or unreadable digits in uncertain_ocr_warnings and row.uncertain=true.',
    `11. Write all descriptive prose in ${language} while preserving exact English JSON keys and required enum literals.`,
  ].join('\n');
}

function isValidFoodHealthPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (typeof obj.image_readable !== 'boolean') return false;
  if (!obj.image_readable) return true;
  return (
    obj.overall_assessment &&
    typeof obj.overall_assessment === 'object' &&
    obj.ingredients_section &&
    typeof obj.ingredients_section === 'object' &&
    obj.nutrition_section &&
    typeof obj.nutrition_section === 'object' &&
    Array.isArray(obj.nutrition_section.rows) &&
    obj.attention_section &&
    typeof obj.attention_section === 'object' &&
    obj.alternatives_section &&
    typeof obj.alternatives_section === 'object'
  );
}

function optStr(val) {
  if (typeof val !== 'string') return null;
  const trimmed = val.trim();
  if (!trimmed || /^not\s+disclosed$/i.test(trimmed) || /^null$/i.test(trimmed)) return null;
  return trimmed;
}

function strArray(val) {
  return Array.isArray(val) ? val.map((v) => String(v).trim()).filter(Boolean) : [];
}

function normalizeFoodHealthReport(raw) {
  const oa = raw.overall_assessment || {};
  const assessmentAllowed = [
    'Good everyday option',
    'Better consumed occasionally',
    'Consider a healthier alternative',
  ];
  const assessment = assessmentAllowed.includes(oa.assessment)
    ? oa.assessment
    : 'Better consumed occasionally';

  const ingSec = raw.ingredients_section || {};
  const roleAllowed = ['Major ingredient', 'Additive', 'Processing ingredient'];
  const srcAllowed = ['Printed on label', 'Inferred food-science role', 'Unclear'];

  const ingredients = Array.isArray(ingSec.ingredients)
    ? ingSec.ingredients
        .filter((item) => item && typeof item === 'object' && typeof item.name === 'string' && item.name.trim())
        .map((item) => ({
          name: item.name.trim(),
          purpose: typeof item.purpose === 'string' && item.purpose.trim() ? item.purpose.trim() : 'Role not specified on label.',
          purpose_source: srcAllowed.includes(item.purpose_source) ? item.purpose_source : 'Inferred food-science role',
          category: roleAllowed.includes(item.category) ? item.category : 'Major ingredient',
        }))
    : [];

  const preservatives_and_additives = Array.isArray(ingSec.preservatives_and_additives)
    ? ingSec.preservatives_and_additives
        .filter((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.trim())
        .map((a) => ({
          name: a.name.trim(),
          code: optStr(a.code),
          category_type: typeof a.category_type === 'string' && a.category_type.trim() ? a.category_type.trim() : 'Additive',
          purpose: typeof a.purpose === 'string' && a.purpose.trim() ? a.purpose.trim() : 'Used in food formulation.',
          quantity_disclosed: Boolean(a.quantity_disclosed),
          disclosed_amount: a.quantity_disclosed ? optStr(a.disclosed_amount) : null,
          safety_considerations:
            typeof a.safety_considerations === 'string' && a.safety_considerations.trim()
              ? a.safety_considerations.trim()
              : 'Permitted within regulated limits; impact depends on total intake.',
        }))
    : [];

  const nutSec = raw.nutrition_section || {};
  const rawRows = Array.isArray(nutSec.rows) ? nutSec.rows : [];
  const rows = NUTRITION_ROW_ORDER.map((nutrient) => {
    const found = rawRows.find(
      (r) => r && typeof r === 'object' && typeof r.nutrient === 'string' && r.nutrient.toLowerCase() === nutrient.toLowerCase()
    );
    return {
      nutrient,
      per_100g: optStr(found?.per_100g),
      per_serving: optStr(found?.per_serving),
      per_package: optStr(found?.per_package),
      percent_dv: optStr(found?.percent_dv),
      uncertain: Boolean(found?.uncertain),
    };
  });

  const basisAllowed = ['Per 100 g', 'Per serving', 'Per package', 'Mixed / see columns', 'Not Disclosed'];
  const primary_basis = basisAllowed.includes(nutSec.primary_basis)
    ? nutSec.primary_basis
    : rows.some((r) => r.per_100g) && rows.some((r) => r.per_serving)
    ? 'Mixed / see columns'
    : rows.some((r) => r.per_100g)
    ? 'Per 100 g'
    : rows.some((r) => r.per_serving)
    ? 'Per serving'
    : 'Not Disclosed';

  const attSec = raw.attention_section || {};
  const evAllowed = ['High concern', 'Moderate concern', 'Low concern', 'Insufficient information'];
  const attentionItems = Array.isArray(attSec.items)
    ? attSec.items
        .filter((i) => i && typeof i === 'object' && typeof i.ingredient === 'string' && i.ingredient.trim())
        .map((i) => ({
          ingredient: i.ingredient.trim(),
          why_attention: typeof i.why_attention === 'string' ? i.why_attention.trim() : '',
          depends_on: typeof i.depends_on === 'string' && i.depends_on.trim() ? i.depends_on.trim() : 'Quantity and frequency of consumption',
          possible_health_concern: typeof i.possible_health_concern === 'string' ? i.possible_health_concern.trim() : '',
          evidence_level: evAllowed.includes(i.evidence_level) ? i.evidence_level : 'Insufficient information',
          evidence_reference: typeof i.evidence_reference === 'string' ? i.evidence_reference.trim() : 'General dietary guidance',
        }))
    : [];

  const altSec = raw.alternatives_section || {};
  const repAllowed = ['Direct replacement', 'Alternative snack option'];
  const altItems = Array.isArray(altSec.items)
    ? altSec.items
        .filter((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.trim())
        .map((a) => ({
          name: a.name.trim(),
          why_better: typeof a.why_better === 'string' ? a.why_better.trim() : '',
          concern_addressed: typeof a.concern_addressed === 'string' ? a.concern_addressed.trim() : '',
          what_to_check: typeof a.what_to_check === 'string' ? a.what_to_check.trim() : '',
          replacement_type: repAllowed.includes(a.replacement_type) ? a.replacement_type : 'Direct replacement',
        }))
    : [];

  return {
    source: 'gemini_from_ocr',
    overall_assessment: {
      product_name: optStr(oa.product_name),
      assessment,
      nutritional_observations: strArray(oa.nutritional_observations),
      ingredient_concerns: strArray(oa.ingredient_concerns),
      positive_aspects: strArray(oa.positive_aspects),
      uncertain_ocr_warnings: strArray(oa.uncertain_ocr_warnings),
    },
    ingredients_section: {
      ingredients,
      preservatives_and_additives,
      absence_note:
        optStr(ingSec.absence_note) ||
        'Only ingredients and additives printed in the scanned text are shown. Undisclosed substances cannot be assumed absent.',
    },
    nutrition_section: {
      serving_size: optStr(nutSec.serving_size),
      servings_per_pack: optStr(nutSec.servings_per_pack),
      primary_basis,
      rows,
      uncertainty_note: optStr(nutSec.uncertainty_note),
    },
    attention_section: {
      items: attentionItems,
      all_clear_note: optStr(attSec.all_clear_note),
    },
    alternatives_section: {
      items: altItems,
    },
    allergens_detected: strArray(raw.allergens_detected),
    guidance_disclaimer:
      optStr(raw.guidance_disclaimer) ||
      'General nutrition & ingredient guidance based on label text — not medical advice or a clinical diagnosis.',
  };
}

const verifyProductMatchSchema = {
  type: Type.OBJECT,
  properties: {
    status: {
      type: Type.STRING,
      enum: [
        'MATCH_CONFIRMED',
        'POSSIBLE_MATCH',
        'MISMATCH_CONFIRMED',
        'INSUFFICIENT_INFORMATION',
      ],
    },
    front_identity: {
      type: Type.OBJECT,
      properties: {
        brand_name: { type: Type.STRING, nullable: true },
        product_name: { type: Type.STRING, nullable: true },
        variant: { type: Type.STRING, nullable: true },
        category: { type: Type.STRING, nullable: true },
        recognizable_logos: { type: Type.ARRAY, items: { type: Type.STRING } },
        packaging_text: { type: Type.ARRAY, items: { type: Type.STRING } },
        confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
      },
      required: [
        'brand_name',
        'product_name',
        'variant',
        'category',
        'recognizable_logos',
        'packaging_text',
        'confidence',
      ],
    },
    back_identity: {
      type: Type.OBJECT,
      properties: {
        brand_name: { type: Type.STRING, nullable: true },
        product_name: { type: Type.STRING, nullable: true },
        variant: { type: Type.STRING, nullable: true },
        category: { type: Type.STRING, nullable: true },
        packaging_text: { type: Type.ARRAY, items: { type: Type.STRING } },
        confidence: { type: Type.STRING, enum: ['high', 'medium', 'low'] },
      },
      required: [
        'brand_name',
        'product_name',
        'variant',
        'category',
        'packaging_text',
        'confidence',
      ],
    },
    matched_signals: { type: Type.ARRAY, items: { type: Type.STRING } },
    conflicting_signals: { type: Type.ARRAY, items: { type: Type.STRING } },
    reason: { type: Type.STRING },
  },
  required: [
    'status',
    'front_identity',
    'back_identity',
    'matched_signals',
    'conflicting_signals',
    'reason',
  ],
};

function buildVerifyProductMatchInstruction() {
  return [
    'You are a senior computer vision and packaged food verification specialist.',
    'You are given Image 1 (FRONT of a packaged food product) + Front OCR text, and Image 2 (BACK of a packaged food product) + Back OCR text.',
    'TASK: Identify brand, product name, product category, and flavour/variant on each image, then determine whether both images belong to the same food packet.',
    'CRITICAL DISTINCTION RULES:',
    '- NEVER classify a flavour or variant (e.g., "Cream & Onion", "CREAM", "Classic Salted", "Magic Masala") as the brand_name!',
    '- NEVER classify a location/city/address (e.g., "Gurugram", "Haryana", "Mumbai", "Sector 18") or customer service role (e.g., "The Consumer Services Manager", "Consumer Care") as brand_name or product_name!',
    '- NEVER classify legal or manufacturing boilerplate ("is a trademark of...", "Registered trademark", "All rights reserved", "Manufactured by...", "Marketed by...", "FSSAI") as product_name!',
    'FRONT IDENTIFICATION RULES:',
    '- Visually inspect Image 1 for recognizable brand logos, packaging colors/graphics, actual product name/category (e.g., Potato Chips), and flavour/variant (e.g., Cream & Onion).',
    '- Ignore broken OCR fragments like "BI AMERICAN STYLE fill" as product_name.',
    'BACK IDENTIFICATION RULES (IN ORDER OF RELIABILITY):',
    '1. Brand logo or clearly identifiable brand name (you MAY extract the brand referenced inside trademark statements, e.g., "Lay\'s" from "Lay\'s is a Trade Mark of PepsiCo, Inc.").',
    '2. Actual printed product name, if present.',
    '3. Flavour/variant, if printed or evident from seasoning/ingredients (e.g., Onion powder + milk solids on Cream & Onion chips).',
    '4. Packaging & product category (including inferring category from ingredients list, e.g., Potatoes + Oil + Salt = Potato Chips).',
    '5. Supporting packaging text.',
    'FOUR VERIFICATION STATES:',
    '- MATCH_CONFIRMED: Brand and product/category (or ingredients + flavour) align across both images with no conflicting brand or category.',
    '- POSSIBLE_MATCH: Images appear compatible (e.g., brand matches, or visual packaging/ingredients align), but exact product name or variant is incomplete.',
    '- MISMATCH_CONFIRMED: Strong, reliable evidence images belong to different brands (e.g., Lay\'s vs Bingo) or different food categories (e.g., Potato Chips vs Biscuits). Do NOT reject on flavour OCR noise or missing back product name alone.',
    '- INSUFFICIENT_INFORMATION: Both visual and OCR cues are too blurry/unreadable to identify either side confidently.',
  ].join('\n');
}

function normalizeMatchStatus(rawStatus) {
  if (typeof rawStatus !== 'string') return null;
  const cleaned = rawStatus
    .trim()
    .toUpperCase()
    .replace(/[\s\-]+/g, '_');
  const allowed = ['MATCH_CONFIRMED', 'POSSIBLE_MATCH', 'MISMATCH_CONFIRMED', 'INSUFFICIENT_INFORMATION'];
  return allowed.includes(cleaned) ? cleaned : null;
}

function isLikelyNonIdentityText(val) {
  if (typeof val !== 'string' || !val.trim()) return true;
  const lower = val.toLowerCase();
  if (
    /\b(?:consumer\s*services?|customer\s*services?|consumer\s*care|customer\s*care|manager|helpline|gurugram|gurugran|gurgaon|haryana|sector\s*\d|trade\s*mark|manufactured\s*by|mfd\.?\s*by|all\s+rights\s+reserved)\b/i.test(
      lower
    )
  ) {
    return true;
  }
  return false;
}

function isValidProductVerifyPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const status = normalizeMatchStatus(obj.status);
  const front = obj.front_identity ?? obj.frontIdentity;
  const back = obj.back_identity ?? obj.backIdentity;
  return Boolean(
    status &&
      front &&
      typeof front === 'object' &&
      back &&
      typeof back === 'object'
  );
}

function normalizeProductVerifyPayload(raw) {
  const confAllowed = ['high', 'medium', 'low'];
  const status = normalizeMatchStatus(raw.status) || 'INSUFFICIENT_INFORMATION';
  const f = raw.front_identity ?? raw.frontIdentity ?? {};
  const b = raw.back_identity ?? raw.backIdentity ?? {};

  const safeIdentityVal = (val) => {
    const s = optStr(val);
    return s && !isLikelyNonIdentityText(s) ? s : null;
  };

  return {
    status,
    front_identity: {
      brand_name: safeIdentityVal(f.brand_name ?? f.brandName),
      product_name: safeIdentityVal(f.product_name ?? f.productName),
      variant: optStr(f.variant),
      category: optStr(f.category),
      recognizable_logos: strArray(f.recognizable_logos ?? f.recognizableLogos),
      packaging_text: strArray(f.packaging_text ?? f.packagingText),
      confidence: confAllowed.includes(f.confidence) ? f.confidence : 'medium',
    },
    back_identity: {
      brand_name: safeIdentityVal(b.brand_name ?? b.brandName),
      product_name: safeIdentityVal(b.product_name ?? b.productName),
      variant: optStr(b.variant),
      category: optStr(b.category),
      packaging_text: strArray(b.packaging_text ?? b.packagingText),
      confidence: confAllowed.includes(b.confidence) ? b.confidence : 'medium',
    },
    matched_signals: strArray(raw.matched_signals ?? raw.matchedSignals),
    conflicting_signals: strArray(raw.conflicting_signals ?? raw.conflictingSignals),
    reason: optStr(raw.reason) || 'Visual and OCR product verification completed.',
  };
}

function buildLieDetectorAuditSystemInstruction(profiles, language, manualConfirmed = false) {
  const profileStr = profiles.length > 0 ? profiles.join(', ') : 'None';
  return [
    'You are an evidence-based food label claim verifier comparing OCR text from the FRONT of a food package against OCR text from the BACK of the same food package.',
    'STRICT ACCURACY & VERIFICATION RULES:',
    `1. PRODUCT MATCH CHECK: Compare brand identity, product category, product name, and variant across front and back. Ignore legal/trademark/manufacturing boilerplate ("is a trademark of...", "Manufactured by...", "Marketed by...") as product names, though trademark notices may indicate the brand. ${
      manualConfirmed
        ? 'The user visually confirmed both photos belong to the same food packet; ONLY set product_match.is_match=false if there is an unmistakable contradiction between distinct brands, categories, or variants.'
        : 'Only set product_match.is_match=false if there is clear evidence of different brands, categories, or conflicting variants — do NOT reject merely because front OCR missed a stylized logo or back OCR has trademark boilerplate.'
    }`,
    '2. INDIVIDUAL CLAIM VERIFICATION: Extract every marketing, nutrition, health, or ingredient claim from the front text and verify each one individually against the back text.',
    '3. FOUR STRICT VERDICTS: Assign strictly "Supported", "Partially true", "Misleading", or "Unverifiable".',
    '   - Do NOT classify a claim as "Misleading" simply because the back label does not mention it — use "Unverifiable" when evidence is missing.',
    '   - Distinguish "No Added Sugar" (no added sucrose/syrups/honey, even if natural fruit/milk sugars exist) from "Zero Sugar / Sugar Free" (<=0.5 g sugar/100g).',
    '   - Evaluate "High Protein", "Low Fat", "High Fibre", "Zero Trans Fat" using recognized Codex/FDA/FSSAI nutritional claim thresholds and the exact reference basis printed.',
    '   - Do NOT invent legal or regulatory violations.',
    '4. INGREDIENTS & ADDITIVES: List all back-pack ingredients cleanly and list preservatives/additives separately with E/INS code (if identifiable), purpose, balanced non-alarmist safety considerations, and whether quantity is disclosed.',
    '5. NUTRITIONAL ANALYSIS: Populate all 10 standard nutrients (Energy, Total Fat, Saturated Fat, Trans Fat, Carbohydrates, Total Sugar, Added Sugar, Protein, Sodium, Fibre) preserving exact original units and clearly stating the reference basis (e.g. "Per 100 g" or "Per serving"). Never invent missing numbers — set amount and reference_basis to "Not Disclosed".',
    `6. INGREDIENTS THAT NEED ATTENTION: Highlight genuine concerns (excess sodium, excessive added sugar, high saturated fat, industrial trans fat, allergens, or additives with exposure-related considerations) tailored to profile(s) [${profileStr}]. Distinguish established vs uncertain evidence and never diagnose diseases or exaggerate.`,
    '7. BETTER ALTERNATIVES: Suggest practical, affordable alternatives relevant to the scanned product, explaining why better, what concern is addressed, and what to check on the label. Never assume "natural" or "organic" automatically means healthier.',
    '8. NO SCORE: Do NOT compute or rely on an arbitrary percentage or honesty score.',
    `9. Write all descriptive prose in ${language} while preserving English JSON keys and enum literals.`,
  ].join('\n');
}

function isValidLieDetectorAuditPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  if (!obj.product_match || typeof obj.product_match !== 'object') return false;
  if (typeof obj.product_match.is_match !== 'boolean') return false;
  if (!obj.overall_assessment || typeof obj.overall_assessment !== 'object') return false;
  return Array.isArray(obj.claims) && obj.nutrition_section && Array.isArray(obj.nutrition_section.rows);
}

function normalizeLieDetectorAuditReport(raw) {
  const pm = raw.product_match || {};
  const oa = raw.overall_assessment || {};
  const verdictAllowed = ['Supported', 'Partially true', 'Misleading', 'Unverifiable'];
  const claims = Array.isArray(raw.claims)
    ? raw.claims
        .filter((c) => c && typeof c === 'object' && typeof c.marketing_claim === 'string' && c.marketing_claim.trim())
        .map((c) => ({
          marketing_claim: c.marketing_claim.trim(),
          back_pack_evidence:
            typeof c.back_pack_evidence === 'string' && c.back_pack_evidence.trim()
              ? c.back_pack_evidence.trim()
              : 'No direct evidence found on back label.',
          verdict: verdictAllowed.includes(c.verdict) ? c.verdict : 'Unverifiable',
          explanation:
            typeof c.explanation === 'string' && c.explanation.trim()
              ? c.explanation.trim()
              : 'Insufficient readable evidence on the back label.',
        }))
    : [];

  const supported_count = claims.filter((c) => c.verdict === 'Supported').length;
  const partially_true_count = claims.filter((c) => c.verdict === 'Partially true').length;
  const misleading_count = claims.filter((c) => c.verdict === 'Misleading').length;
  const unverifiable_count = claims.filter((c) => c.verdict === 'Unverifiable').length;

  const ingSec = raw.ingredients_section || {};
  const roleAllowed = ['Major ingredient', 'Additive', 'Processing ingredient'];
  const srcAllowed = ['Printed on label', 'Inferred food-science role', 'Unclear'];

  const ingredients = Array.isArray(ingSec.ingredients)
    ? ingSec.ingredients
        .filter((i) => i && typeof i === 'object' && typeof i.name === 'string' && i.name.trim())
        .map((i) => ({
          name: i.name.trim(),
          purpose: typeof i.purpose === 'string' && i.purpose.trim() ? i.purpose.trim() : 'Role not specified on label.',
          purpose_source: srcAllowed.includes(i.purpose_source) ? i.purpose_source : 'Inferred food-science role',
          category: roleAllowed.includes(i.category) ? i.category : 'Major ingredient',
        }))
    : [];

  const preservatives_and_additives = Array.isArray(ingSec.preservatives_and_additives)
    ? ingSec.preservatives_and_additives
        .filter((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.trim())
        .map((a) => ({
          name: a.name.trim(),
          code: optStr(a.code),
          category_type: typeof a.category_type === 'string' && a.category_type.trim() ? a.category_type.trim() : 'Additive',
          purpose: typeof a.purpose === 'string' && a.purpose.trim() ? a.purpose.trim() : 'Used in food formulation.',
          quantity_disclosed: Boolean(a.quantity_disclosed),
          disclosed_amount: a.quantity_disclosed ? optStr(a.disclosed_amount) : null,
          safety_considerations:
            typeof a.safety_considerations === 'string' && a.safety_considerations.trim()
              ? a.safety_considerations.trim()
              : 'Permitted within regulated limits; impact depends on total intake.',
        }))
    : [];

  const nutSec = raw.nutrition_section || {};
  const rawNutRows = Array.isArray(nutSec.rows) ? nutSec.rows : [];
  const rows = LIE_NUTRITION_ROW_ORDER.map((nutrient) => {
    const found = rawNutRows.find(
      (r) => r && typeof r === 'object' && typeof r.nutrient === 'string' && r.nutrient.toLowerCase() === nutrient.toLowerCase()
    );
    const amount = optStr(found?.amount) || 'Not Disclosed';
    const refBasis = optStr(found?.reference_basis) || (amount === 'Not Disclosed' ? 'Not Disclosed' : 'See label');
    return {
      nutrient,
      amount,
      reference_basis: refBasis,
      uncertain: Boolean(found?.uncertain),
    };
  });

  const attSec = raw.attention_section || {};
  const attentionItems = Array.isArray(attSec.items)
    ? attSec.items
        .filter((i) => i && typeof i === 'object' && typeof i.ingredient === 'string' && i.ingredient.trim())
        .map((i) => ({
          ingredient: i.ingredient.trim(),
          why_attention: typeof i.why_attention === 'string' ? i.why_attention.trim() : '',
          possible_health_concern: typeof i.possible_health_concern === 'string' ? i.possible_health_concern.trim() : '',
          evidence_note: typeof i.evidence_note === 'string' ? i.evidence_note.trim() : 'General dietary guidance',
        }))
    : [];

  const altSec = raw.alternatives_section || {};
  const altItems = Array.isArray(altSec.items)
    ? altSec.items
        .filter((a) => a && typeof a === 'object' && typeof a.name === 'string' && a.name.trim())
        .map((a) => ({
          name: a.name.trim(),
          why_better: typeof a.why_better === 'string' ? a.why_better.trim() : '',
          concern_addressed: typeof a.concern_addressed === 'string' ? a.concern_addressed.trim() : '',
          what_to_check: typeof a.what_to_check === 'string' ? a.what_to_check.trim() : '',
        }))
    : [];

  return {
    source: 'gemini_from_ocr',
    product_match: {
      is_match: Boolean(pm.is_match),
      front_product_name: optStr(pm.front_product_name),
      back_product_name: optStr(pm.back_product_name),
      mismatch_reason: optStr(pm.mismatch_reason),
    },
    overall_assessment: {
      product_name: optStr(oa.product_name) || optStr(pm.front_product_name) || 'Scanned Packaged Food',
      total_claims: claims.length,
      supported_count,
      partially_true_count,
      misleading_count,
      unverifiable_count,
      no_claims_detected: Boolean(oa.no_claims_detected) || claims.length === 0,
      summary_explanation:
        optStr(oa.summary_explanation) ||
        (claims.length === 0
          ? 'No identifiable marketing claims were detected on the front packaging.'
          : `Evaluated ${claims.length} front-pack claims against back-pack ingredients and nutrition values.`),
    },
    claims,
    ingredients_section: {
      ingredients,
      preservatives_and_additives,
      absence_note:
        optStr(ingSec.absence_note) ||
        'Only ingredients and additives legible in the scanned label text are listed.',
    },
    nutrition_section: {
      serving_size: optStr(nutSec.serving_size),
      servings_per_pack: optStr(nutSec.servings_per_pack),
      rows,
    },
    attention_section: {
      items: attentionItems,
      all_clear_note: optStr(attSec.all_clear_note),
    },
    alternatives_section: {
      items: altItems,
    },
    allergens_detected: strArray(raw.allergens_detected),
    ocr_warnings: strArray(raw.ocr_warnings),
    guidance_disclaimer:
      optStr(raw.guidance_disclaimer) ||
      'Claim comparison is based strictly on legible front and back packaging text. Not medical or legal advice.',
  };
}

function parseModelJson(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^\uFEFF/, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const tryParse = (candidate) => {
    try {
      return JSON.parse(candidate);
    } catch {
      // Strip trailing commas before closing brackets/braces if model emitted minor JSON quirk
      const noTrailingCommas = candidate.replace(/,\s*([}\]])/g, '$1');
      return JSON.parse(noTrailingCommas);
    }
  };

  try {
    return tryParse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return tryParse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new SyntaxError('Invalid JSON returned by model');
  }
}

function extractGeminiResponseInfo(response) {
  const candidates = Array.isArray(response?.candidates) ? response.candidates : [];
  const primaryCandidate = candidates[0] || null;
  const finishReason = primaryCandidate?.finishReason ?? null;
  const blockReason = response?.promptFeedback?.blockReason ?? null;
  const safetyRatings = Array.isArray(primaryCandidate?.safetyRatings)
    ? primaryCandidate.safetyRatings.map((r) => ({
        category: r?.category,
        probability: r?.probability,
        blocked: r?.blocked,
      }))
    : [];

  let text = typeof response?.text === 'string' ? response.text.trim() : '';
  if (!text && Array.isArray(primaryCandidate?.content?.parts)) {
    text = primaryCandidate.content.parts
      .filter((p) => p && !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('\n')
      .trim();
  }

  return {
    candidateCount: candidates.length,
    finishReason,
    blockReason,
    safetyRatings,
    text,
  };
}

function isTransientGeminiError(err) {
  if (err instanceof SyntaxError) return true;
  const errObj = err && typeof err === 'object' ? err : {};
  if (
    errObj.status === 500 ||
    errObj.status === 502 ||
    errObj.status === 503 ||
    errObj.status === 504
  ) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('schema') ||
    msg.includes('empty response') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

function parseRetryAfterMs(err) {
  const errObj = err && typeof err === 'object' ? err : {};
  const headers = errObj.headers || errObj.response?.headers;
  if (headers) {
    const rawHeader =
      typeof headers.get === 'function'
        ? headers.get('retry-after') || headers.get('Retry-After')
        : headers['retry-after'] || headers['Retry-After'];
    if (rawHeader) {
      const secs = Number(rawHeader);
      if (Number.isFinite(secs) && secs > 0) return Math.round(secs * 1000);
      const dateMs = Date.parse(String(rawHeader));
      if (Number.isFinite(dateMs) && dateMs > Date.now()) return dateMs - Date.now();
    }
  }

  const msg = err instanceof Error ? err.message : String(err);
  const retryInMatch = msg.match(/retry\s+in\s+([0-9]+(?:\.[0-9]+)?)\s*(ms|s|sec|seconds|m|min)/i);
  if (retryInMatch) {
    const val = Number(retryInMatch[1]);
    const unit = retryInMatch[2].toLowerCase();
    if (Number.isFinite(val) && val > 0) {
      if (unit === 'ms') return Math.round(val);
      if (unit.startsWith('m')) return Math.round(val * 60_000);
      return Math.round(val * 1000);
    }
  }
  const retryDelayMatch = msg.match(/"retryDelay"\s*:\s*"([0-9]+(?:\.[0-9]+)?)s"/i);
  if (retryDelayMatch) {
    const val = Number(retryDelayMatch[1]);
    if (Number.isFinite(val) && val > 0) return Math.round(val * 1000);
  }
  return null;
}

function classifyQuotaError(err) {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  const retryAfterMs = parseRetryAfterMs(err);

  const isDailyOrPlanExhausted =
    msg.includes('limit: 0') ||
    msg.includes('perday') ||
    msg.includes('per_day') ||
    msg.includes('requests_per_day') ||
    msg.includes('daily') ||
    msg.includes('billing') ||
    msg.includes('free_tier_requests') ||
    msg.includes('check your plan');

  const isPerMinuteRateLimit =
    !isDailyOrPlanExhausted &&
    (msg.includes('perminute') ||
      msg.includes('per_minute') ||
      msg.includes('rpm') ||
      msg.includes('tpm') ||
      retryAfterMs !== null);

  return {
    isDailyOrPlanExhausted,
    isPerMinuteRateLimit,
    retryAfterMs,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${ms}ms`));
    }, ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

let lastGeminiAttempts = [];
const modelCooldowns = {
  [PRIMARY_MODEL]: 0,
  [FALLBACK_MODEL]: 0,
};

function setModelCooldown(model, ms) {
  const clamped = Math.max(15_000, Math.min(ms, 10 * 60_000));
  modelCooldowns[model] = Math.max(modelCooldowns[model] || 0, Date.now() + clamped);
}

async function generateJsonWithResilience(ai, params) {
  const timeoutMs = params.timeoutMs ?? 22000;
  const now = Date.now();
  const primaryInCooldown = now < (modelCooldowns[PRIMARY_MODEL] || 0);
  const fallbackInCooldown = now < (modelCooldowns[FALLBACK_MODEL] || 0);

  // Build a minimal, quota-conscious execution plan:
  // Never make more than 1 attempt per model unless a short temporary retry (<4s) is explicitly requested.
  const candidateModels = [];
  if (!primaryInCooldown) {
    candidateModels.push({ model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW });
  }
  if (!fallbackInCooldown) {
    candidateModels.push({ model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL });
  }
  // If both cooled down, try the one whose cooldown expires earliest (single probe)
  if (candidateModels.length === 0) {
    const earliest =
      (modelCooldowns[PRIMARY_MODEL] || 0) <= (modelCooldowns[FALLBACK_MODEL] || 0)
        ? { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW }
        : { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL };
    candidateModels.push(earliest);
  }

  const attempts = [];
  let lastError = null;
  let last429Error = null;

  for (let i = 0; i < candidateModels.length; i += 1) {
    const step = candidateModels[i];
    const maxAttemptsForModel = 2; // at most 1 retry per model for brief transient glitches

    for (let attempt = 0; attempt < maxAttemptsForModel; attempt += 1) {
      if (attempt > 0) {
        // Exponential backoff capped at 3s
        const backoffMs = Math.min(3000, 1000 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 250));
        await sleep(backoffMs);
      }

      const t0 = Date.now();
      try {
        const response = await withTimeout(
          ai.models.generateContent({
            model: step.model,
            contents: params.contents,
            config: {
              systemInstruction: params.systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: params.responseSchema,
              thinkingConfig: { thinkingLevel: step.thinkingLevel },
            },
          }),
          timeoutMs,
          step.model
        );

        const info = extractGeminiResponseInfo(response);
        console.info('[SmartPack Gemini Inspection]', {
          model: step.model,
          candidateCount: info.candidateCount,
          finishReason: info.finishReason,
          blockReason: info.blockReason,
          textLength: info.text.length,
        });

        if (info.blockReason) {
          throw new Error(`Model blocked prompt (${info.blockReason}).`);
        }
        if (info.candidateCount === 0 || !info.text) {
          throw new Error(
            `Model returned an empty response (candidates=${info.candidateCount}, finishReason=${info.finishReason || 'none'}).`
          );
        }

        const parsedJson = parseModelJson(info.text);
        if (!params.validator(parsedJson)) {
          console.warn('[SmartPack Gemini SchemaMismatch]', {
            model: step.model,
            finishReason: info.finishReason,
            keys: parsedJson && typeof parsedJson === 'object' ? Object.keys(parsedJson) : typeof parsedJson,
          });
          throw new Error('Model returned JSON outside expected schema.');
        }

        modelCooldowns[step.model] = 0;
        attempts.push({ model: step.model, ok: true, status: 200, ms: Date.now() - t0 });
        lastGeminiAttempts = attempts;
        return parsedJson;
      } catch (err) {
        lastError = err;
        const errObj = err && typeof err === 'object' ? err : {};
        const msg = err instanceof Error ? err.message : String(err);
        const lower = msg.toLowerCase();
        const is429 =
          errObj.status === 429 ||
          lower.includes('429') ||
          lower.includes('resource_exhausted') ||
          lower.includes('quota');

        attempts.push({
          model: step.model,
          ok: false,
          status: typeof errObj.status === 'number' ? errObj.status : is429 ? 429 : undefined,
          ms: Date.now() - t0,
          error: sanitizeErrorText(msg).slice(0, 220),
        });
        lastGeminiAttempts = attempts;

        // Auth / bad request errors should fail immediately without retrying or switching models
        if (
          errObj.status === 400 ||
          errObj.status === 401 ||
          errObj.status === 403 ||
          lower.includes('api_key_invalid') ||
          lower.includes('permission_denied')
        ) {
          throw err;
        }

        if (is429) {
          last429Error = err;
          const quotaInfo = classifyQuotaError(err);
          if (quotaInfo.isDailyOrPlanExhausted) {
            // Daily/plan quota exhausted: cool down this model for 5 minutes and do NOT retry it
            setModelCooldown(step.model, 5 * 60_000);
            break;
          }
          const retryMs = quotaInfo.retryAfterMs ?? 60_000;
          if (attempt === 0 && retryMs <= 3500) {
            // Brief RPM hiccup with short Retry-After: respect delay and retry once
            await sleep(retryMs + 200);
            continue;
          }
          // Otherwise cool down this model and move to fallback (if any) without burning quota
          setModelCooldown(step.model, retryMs);
          break;
        }

        const is404 = errObj.status === 404 || lower.includes('404') || lower.includes('not_found');
        if (is404) {
          setModelCooldown(step.model, 10 * 60_000);
          break;
        }

        const is503 =
          errObj.status === 503 || lower.includes('503') || lower.includes('high demand') || lower.includes('unavailable');
        if (is503) {
          setModelCooldown(step.model, 30_000);
          // Only retry 503 on the SAME model if there is no fallback model left to try
          if (attempt === 0 && i === candidateModels.length - 1) {
            continue;
          }
          break;
        }

        const isTimeout = lower.includes('timed out');
        if (attempt === 0 && (isTimeout || isTransientGeminiError(err))) {
          continue;
        }
        break;
      }
    }
  }

  // Prefer the most recent error if fallback failed with a clearer status (e.g. 503),
  // unless all attempted models hit 429.
  throw lastError ?? last429Error;
}

let lastGeminiDiagnostic = null;

function sanitizeErrorText(text) {
  return String(text || '')
    .replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]')
    .slice(0, 900);
}

function mapGeminiError(err) {
  const errObj = err && typeof err === 'object' ? err : {};
  const errStatus = typeof errObj.status === 'number' ? errObj.status : undefined;
  const raw = err instanceof Error ? err.message : String(err);
  const causeMsg =
    errObj.cause instanceof Error
      ? ` (${errObj.cause.message})`
      : errObj.cause
      ? ` (${String(errObj.cause)})`
      : '';
  const combined = sanitizeErrorText(`${raw}${causeMsg}`);
  console.error('[SmartPack Gemini Error]', { status: errStatus, message: combined });
  lastGeminiDiagnostic = {
    status: errStatus,
    message: combined,
    at: new Date().toISOString(),
  };

  const lower = combined.toLowerCase();
  if (
    errStatus === 429 ||
    lower.includes('429') ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota')
  ) {
    const quotaInfo = classifyQuotaError(err);
    const retryAfterSeconds = quotaInfo.retryAfterMs
      ? Math.max(5, Math.ceil(quotaInfo.retryAfterMs / 1000))
      : undefined;

    if (quotaInfo.isDailyOrPlanExhausted) {
      return {
        status: 429,
        code: 'QUOTA_EXCEEDED',
        retryAfterSeconds,
        message:
          'Daily or free-tier API quota for this Gemini project is exhausted. Please check billing/plan limits or set a billing-enabled GEMINI_API_KEY in Settings > Secrets.',
        detail: combined,
      };
    }

    return {
      status: 429,
      code: 'RATE_LIMITED',
      retryAfterSeconds: retryAfterSeconds ?? 30,
      message: `Temporary Gemini rate limit reached (RPM/TPM). Please wait ${
        retryAfterSeconds ?? 30
      } seconds and tap Retry — your uploaded image is still ready.`,
      detail: combined,
    };
  }
  if (
    errStatus === 401 ||
    errStatus === 403 ||
    lower.includes('401') ||
    lower.includes('403') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied') ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key')
  ) {
    return {
      status: 401,
      code: 'API_KEY_ERROR',
      message: 'Gemini API key is invalid or unauthorized in Settings > Secrets. Please verify your GEMINI_API_KEY.',
      detail: combined,
    };
  }
  if (errStatus === 404 || lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 500,
      code: 'MODEL_UNAVAILABLE',
      message: 'The configured Gemini vision model was not found or is unavailable for this API key. Please retry or try the built-in sample labels.',
      detail: combined,
    };
  }
  if (errStatus === 400 || lower.includes('400') || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'BAD_IMAGE_REQUEST',
      message: 'Could not process this image format. Please try again with a clear JPEG or PNG label photo.',
      detail: combined,
    };
  }
  if (
    errStatus === 503 ||
    lower.includes('503') ||
    lower.includes('unavailable') ||
    lower.includes('high demand')
  ) {
    return {
      status: 503,
      code: 'MODEL_BUSY',
      message: 'Gemini servers are temporarily experiencing high demand. Your photo is preserved — please wait a few seconds and tap Retry.',
      detail: combined,
    };
  }
  if (lower.includes('timed out')) {
    return {
      status: 504,
      code: 'TIMEOUT',
      message: 'Image analysis timed out. Your photo is preserved — tap Retry to try again.',
      detail: combined,
    };
  }
  if (err instanceof SyntaxError || lower.includes('schema') || lower.includes('json')) {
    return {
      status: 500,
      code: 'MODEL_OUTPUT_INVALID',
      message: 'The AI returned an incomplete response. Your photo is preserved — please tap Retry.',
      detail: combined,
    };
  }
  return {
    status: 500,
    code: 'ANALYSIS_FAILED',
    message: 'Could not analyze this label right now. Please tap Retry or try a sample label.',
    detail: combined,
  };
}

const personalAlternativesSchema = {
  type: Type.OBJECT,
  properties: {
    coach_summary: { type: Type.STRING },
    alternatives: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          why_better: { type: Type.STRING },
          what_to_check: { type: Type.STRING },
          estimated_sugar_saving_g: { type: Type.NUMBER },
          estimated_sodium_saving_mg: { type: Type.NUMBER },
          prep_type: { type: Type.STRING, enum: ['Ready-to-buy', 'Quick swap'] },
        },
        required: [
          'name',
          'why_better',
          'what_to_check',
          'estimated_sugar_saving_g',
          'estimated_sodium_saving_mg',
          'prep_type',
        ],
      },
    },
  },
  required: ['coach_summary', 'alternatives'],
};

function isValidPersonalAlternativesPayload(obj) {
  if (!obj || typeof obj !== 'object') return false;
  return typeof obj.coach_summary === 'string' && Array.isArray(obj.alternatives);
}

const app = express();
const jsonParser = express.json({ limit: '25mb' });

app.use((req, res, next) => {
  // Vercel Node runtimes may pre-parse req.body and drain the stream before Express runs
  if (req.body !== undefined || req.readableEnded) {
    return next();
  }
  return jsonParser(req, res, next);
});

app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  next();
});

app.get('/api/health', (_req, res) => {
  const keyEntry = resolveGeminiKeyEntry();
  res.json({
    ok: true,
    hasGeminiKey: Boolean(keyEntry),
    keySource: keyEntry?.source ?? null,
    lastGeminiDiagnostic,
    lastGeminiAttempts,
  });
});

app.post('/api/scan-label', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Try the built-in sample labels while configuring Settings > Secrets.',
    });
  }

  const { image, profiles = [], language = 'English' } = req.body ?? {};
  const parsedImg = parseDataUrl(image);
  if (!parsedImg) {
    return res.status(400).json({
      error: 'INVALID_IMAGE',
      message: 'Please provide a valid food label image.',
    });
  }

  const prompt = [
    'Analyze this packaged food back-of-pack label photo carefully.',
    '1. INGREDIENTS: Read the entire Ingredients section from start to finish in exact printed order. Keep parenthetical details intact (for example "Edible Vegetable Oil (Palm Oil)" or "Emulsifier (INS 322 Soy Lecithin)") so hidden oils, sugars, and additives are preserved. Never omit or merge ingredients.',
    '2. NUTRITION: Extract nutrition_per_100g (convert from per-serving to per-100g ONLY if per-100g is absent and serving_size_g is explicitly printed; otherwise set missing fields to null), plus serving_size_g and servings_per_pack.',
    '3. ADDITIVES & ALLERGENS: Extract every E-number / INS code (such as E102, INS 322, INS 500(ii), INS 211) with its common name and plain-language meaning in additives[]. List BOTH declared allergens ("Contains...", "May contain...") AND implied allergens from ingredients (e.g. wheat/maida, milk/whey, soy lecithin, nuts) in allergens[].',
    '4. IDENTIFIERS & RED FLAGS: Extract product_name (if visible), veg_nonveg_mark (green dot = veg, brown/red dot = non-veg, else unknown), expiry_or_best_before, and red_flags (excess sugar/hidden sugars, refined flour/maida, palm oil, artificial colours, sweeteners, preservatives, high sodium; severity 1=mild, 2=moderate, 3=high).',
    '5. SCORING: Compute health_score (0 to 100) and verdict ("Safe", "Caution", or "Avoid") tailored to the user profile, plus 1 or 2 generic healthier_alternatives (product types, never brand names).',
  ].join(' ');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: {
        parts: [
          { inlineData: { mimeType: parsedImg.mimeType, data: parsedImg.data } },
          { text: prompt },
        ],
      },
      systemInstruction: buildSystemInstruction(
        Array.isArray(profiles) ? profiles : [],
        typeof language === 'string' ? language : 'English'
      ),
      responseSchema: scanSchema,
      validator: isValidScanPayload,
      timeoutMs: 22000,
    });

    if (parsedJson.image_readable === false) {
      return res.status(422).json({
        error: 'UNREADABLE_IMAGE',
        message:
          typeof parsedJson.unreadable_reason === 'string' && parsedJson.unreadable_reason
            ? parsedJson.unreadable_reason
            : 'The image appears blurry, dark, or does not show a packaged food label.',
      });
    }

    const { image_readable: _ir, unreadable_reason: _ur, ...rawResult } = parsedJson;
    const cleanResult = normalizeScanResult(rawResult);
    const nutritionVals = Object.values(cleanResult.nutrition_per_100g);
    const hasAnyNutrition = nutritionVals.some((v) => v !== null);
    const hasIngredients = Array.isArray(cleanResult.ingredients) && cleanResult.ingredients.length > 0;
    if (!hasIngredients && !hasAnyNutrition) {
      return res.status(422).json({
        error: 'UNREADABLE_IMAGE',
        message:
          'Could not read the ingredients list or nutrition table from this photo. Please take a closer, sharper photo of the back of the pack.',
      });
    }

    return res.json(cleanResult);
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/analyze-ocr-text', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Your OCR-extracted text and offline report remain available locally.',
    });
  }

  const { ocrText, sections = null, profiles = [], language = 'English' } = req.body ?? {};
  const cleanOcrText = typeof ocrText === 'string' ? ocrText.trim().slice(0, 25000) : '';
  if (cleanOcrText.length < 3) {
    return res.status(400).json({
      error: 'INVALID_OCR_TEXT',
      message: 'Please extract or enter readable food label text before requesting AI analysis.',
    });
  }

  const sectionSummary =
    sections && typeof sections === 'object'
      ? JSON.stringify(sections).slice(0, 8000)
      : 'None';

  const prompt = [
    'Perform a structured Food Health Analysis of the following OCR-extracted packaged food label text.',
    'Do NOT invent missing numbers or ingredient quantities; return null when unavailable or unclear.',
    `OCR RAW TEXT:\n"""\n${cleanOcrText}\n"""`,
    `PRE-PARSED OCR SECTIONS:\n${sectionSummary}`,
    'Produce:',
    '- overall_assessment: product_name, assessment ("Good everyday option", "Better consumed occasionally", or "Consider a healthier alternative"), nutritional_observations, ingredient_concerns, positive_aspects, and uncertain_ocr_warnings.',
    '- ingredients_section: A. ingredients[] (exact printed name, known purpose, purpose_source, category) and B. preservatives_and_additives[] (name, E/INS code if identifiable, category_type, purpose, quantity_disclosed, disclosed_amount, non-alarmist evidence-based safety_considerations).',
    '- nutrition_section: serving_size, servings_per_pack, primary_basis, and all 10 standard rows (Energy, Total Fat, Saturated Fat, Trans Fat, Carbohydrates, Total Sugar, Added Sugar, Protein, Sodium, Dietary Fibre) keeping Per 100 g, Per serving, and Per package strictly separate with original units (null when absent).',
    '- attention_section: Ingredients That Need Attention table rows (ingredient, why_attention, depends_on, possible_health_concern, evidence_level, evidence_reference).',
    '- alternatives_section: Practical, affordable Better Alternatives (name, why_better, concern_addressed, what_to_check, replacement_type).',
  ].join('\n\n');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: prompt,
      systemInstruction: buildFoodHealthSystemInstruction(
        Array.isArray(profiles) ? profiles : [],
        typeof language === 'string' ? language : 'English'
      ),
      responseSchema: foodHealthReportSchema,
      validator: isValidFoodHealthPayload,
      timeoutMs: 24000,
    });

    if (parsedJson.image_readable === false) {
      return res.status(422).json({
        error: 'UNREADABLE_IMAGE',
        message:
          typeof parsedJson.unreadable_reason === 'string' && parsedJson.unreadable_reason
            ? parsedJson.unreadable_reason
            : 'The extracted OCR text does not appear to contain enough food label information.',
      });
    }

    return res.json(normalizeFoodHealthReport(parsedJson));
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/lie-detector', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message: 'Gemini API key is not configured on the server. Try the built-in sample Lie Detector demo.',
    });
  }

  const { frontImage, backImage, profiles = [], language = 'English' } = req.body ?? {};
  const parsedFront = parseDataUrl(frontImage);
  const parsedBack = parseDataUrl(backImage);
  if (!parsedFront || !parsedBack) {
    return res.status(400).json({
      error: 'INVALID_IMAGE',
      message: 'Please upload both the front and back photos of the food pack.',
    });
  }

  const prompt = [
    'Image 1 is the FRONT of the food package. Image 2 is the BACK of the food package.',
    '1. Extract every marketing claim visible on the front (e.g., "no added sugar", "healthy", "high protein", "made with real fruit", "multigrain", "low fat", "natural", "sugar free", "trans-fat free").',
    '2. Compare each front claim strictly against the ingredients list and nutrition table on the back.',
    '3. For each claim return: claim, evidence (short factual sentence), verdict ("True", "Misleading", or "False"), and severity (1=minor, 2=notable, 3=major).',
    '4. Sugar Splitting Detector: detect ALL sugar-type ingredient names on the back (sugar, glucose syrup, dextrose, fructose, maltodextrin, invert syrup, jaggery, honey, fruit juice concentrate, corn syrup, molasses, sucrose, etc.). List them in sugar_names_found, and calculate sugar_teaspoons_per_serving and sugar_teaspoons_per_pack (1 teaspoon = 4g sugar).',
    '5. Serving-Size Trap: calculate full_pack_nutrition (energy_kcal, sugar_g, sodium_mg, fat_g) for the entire pack using servings_per_pack or pack net weight.',
    '6. Return honesty_score (0-100) and a concise summary (e.g., "3 of 4 claims are misleading.").',
  ].join(' ');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: {
        parts: [
          { inlineData: { mimeType: parsedFront.mimeType, data: parsedFront.data } },
          { inlineData: { mimeType: parsedBack.mimeType, data: parsedBack.data } },
          { text: prompt },
        ],
      },
      systemInstruction: buildSystemInstruction(
        Array.isArray(profiles) ? profiles : [],
        typeof language === 'string' ? language : 'English'
      ),
      responseSchema: lieDetectorSchema,
      validator: isValidLiePayload,
      timeoutMs: 25000,
    });

    if (parsedJson.image_readable === false) {
      return res.status(422).json({
        error: 'UNREADABLE_IMAGE',
        message:
          typeof parsedJson.unreadable_reason === 'string' && parsedJson.unreadable_reason
            ? parsedJson.unreadable_reason
            : 'One or both photos are blurry, dark, or not a packaged food label.',
      });
    }

    const { image_readable: _ir, unreadable_reason: _ur, ...cleanResult } = parsedJson;
    return res.json(cleanResult);
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/verify-product-match', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Using local OCR product matching.',
    });
  }

  const {
    frontImage,
    backImage,
    frontOcrText = '',
    backOcrText = '',
  } = req.body ?? {};

  const parsedFront = parseDataUrl(frontImage);
  const parsedBack = parseDataUrl(backImage);
  if (!parsedFront || !parsedBack) {
    return res.status(400).json({
      error: 'INVALID_IMAGE',
      message: 'Both front and back packaging images are required for multimodal product verification.',
    });
  }

  const cleanFrontOcr = typeof frontOcrText === 'string' ? frontOcrText.trim().slice(0, 6000) : '';
  const cleanBackOcr = typeof backOcrText === 'string' ? backOcrText.trim().slice(0, 8000) : '';

  const prompt = [
    'Image 1 is the FRONT of a food package. Image 2 is the BACK of a food package.',
    `FRONT OCR TEXT (may contain stylized-font artifacts):\n"""\n${cleanFrontOcr || '(none)'}\n"""`,
    `BACK OCR TEXT (may contain trademark/manufacturing boilerplate):\n"""\n${cleanBackOcr || '(none)'}\n"""`,
    'Identify brand_name, product_name, variant, category, recognizable_logos, and packaging_text for each side, ignoring trademark/copyright/manufacturing boilerplate as the product_name. Then classify the match into MATCH_CONFIRMED, POSSIBLE_MATCH, MISMATCH_CONFIRMED, or INSUFFICIENT_INFORMATION.',
  ].join('\n\n');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: {
        parts: [
          { inlineData: { mimeType: parsedFront.mimeType, data: parsedFront.data } },
          { inlineData: { mimeType: parsedBack.mimeType, data: parsedBack.data } },
          { text: prompt },
        ],
      },
      systemInstruction: buildVerifyProductMatchInstruction(),
      responseSchema: verifyProductMatchSchema,
      validator: isValidProductVerifyPayload,
      timeoutMs: 22000,
    });

    return res.json(normalizeProductVerifyPayload(parsedJson));
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/lie-detector-ocr', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Your offline OCR verification report remains available locally.',
    });
  }

  const {
    frontOcrText,
    backOcrText,
    frontParsed = null,
    backSections = null,
    verifiedIdentity = null,
    manualConfirmed = false,
    profiles = [],
    language = 'English',
  } = req.body ?? {};

  const cleanFront = typeof frontOcrText === 'string' ? frontOcrText.trim().slice(0, 12000) : '';
  const cleanBack = typeof backOcrText === 'string' ? backOcrText.trim().slice(0, 18000) : '';

  if (cleanFront.length < 3 || cleanBack.length < 5) {
    return res.status(400).json({
      error: 'INVALID_OCR_TEXT',
      message:
        'Readable OCR text from both the Front of Pack and Back of Pack photos is required before running AI claim verification.',
    });
  }

  const frontSummary =
    frontParsed && typeof frontParsed === 'object'
      ? JSON.stringify(frontParsed).slice(0, 4000)
      : 'None';
  const backSummary =
    backSections && typeof backSections === 'object'
      ? JSON.stringify(backSections).slice(0, 6000)
      : 'None';
  const identitySummary =
    verifiedIdentity && typeof verifiedIdentity === 'object'
      ? JSON.stringify(verifiedIdentity).slice(0, 3000)
      : 'None';

  const prompt = [
    'Verify the marketing claims from the FRONT of a food package against the ingredients and nutrition table on the BACK of the package.',
    `FRONT OF PACK OCR TEXT:\n"""\n${cleanFront}\n"""`,
    `FRONT PRE-PARSED CLAIMS & PRODUCT INFO:\n${frontSummary}`,
    `BACK OF PACK OCR TEXT:\n"""\n${cleanBack}\n"""`,
    `BACK PRE-PARSED INGREDIENTS & NUTRITION:\n${backSummary}`,
    `IDENTIFIED PRODUCT METADATA:\n${identitySummary}`,
    'Instructions:',
    '1. Verify whether both sides belong to the same product (product_match). Ignore legal/trademark/manufacturing boilerplate ("is a trademark of...", "Manufactured by...") as product names.',
    '2. Perform claim-by-claim verification for every front-pack claim (Supported, Partially true, Misleading, or Unverifiable).',
    '3. Extract complete ingredients list and detected preservatives/additives (with E/INS code, purpose, safety considerations, quantity disclosed).',
    '4. Build the 10-row Nutritional Analysis table preserving exact printed units and reference basis (Per 100 g / Per serving), marking unavailable nutrients as "Not Disclosed".',
    '5. Populate "Ingredients That Need Attention" and practical "Better Alternatives" relevant to this product.',
  ].join('\n\n');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: prompt,
      systemInstruction: buildLieDetectorAuditSystemInstruction(
        Array.isArray(profiles) ? profiles : [],
        typeof language === 'string' ? language : 'English',
        Boolean(manualConfirmed)
      ),
      responseSchema: lieDetectorAuditSchema,
      validator: isValidLieDetectorAuditPayload,
      timeoutMs: 25000,
    });

    return res.json(normalizeLieDetectorAuditReport(parsedJson));
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.post('/api/personal-alternatives', async (req, res) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate personalized AI swaps.',
    });
  }

  const {
    product,
    profiles = [],
    language = 'English',
    dailyTracking = null,
    preference = '',
  } = req.body ?? {};

  if (!product || typeof product !== 'object') {
    return res.status(400).json({
      error: 'INVALID_PRODUCT',
      message: 'Scanned product details are required to generate similar healthier alternatives.',
    });
  }

  const safePref = typeof preference === 'string' ? preference.trim().slice(0, 200) : '';
  const safeProfiles = Array.isArray(profiles) ? profiles : ['None'];
  const safeLang = typeof language === 'string' ? language : 'English';

  const todaySugar =
    dailyTracking && typeof dailyTracking.totalSugarG === 'number' ? dailyTracking.totalSugarG : 0;
  const todaySodium =
    dailyTracking && typeof dailyTracking.totalSodiumMg === 'number'
      ? dailyTracking.totalSodiumMg
      : 0;

  const productSummary = {
    product_name: product.product_name ?? 'Packaged food item',
    verdict: product.verdict ?? 'Caution',
    health_score: product.health_score ?? 50,
    ingredients: Array.isArray(product.ingredients) ? product.ingredients.slice(0, 15) : [],
    nutrition_per_100g: product.nutrition_per_100g ?? {},
    red_flags: Array.isArray(product.red_flags) ? product.red_flags : [],
    allergens: Array.isArray(product.allergens) ? product.allergens : [],
  };

  const prompt = [
    `The user scanned this packaged food product: ${JSON.stringify(productSummary)}.`,
    `User's health & dietary profile: ${JSON.stringify(safeProfiles)}.`,
    `User's logged intake so far today: ${todaySugar}g sugar (WHO ceiling 50g/day) and ${todaySodium}mg sodium (WHO ceiling 2000mg/day).`,
    safePref
      ? `User's specific preference for the swap: "${safePref}".`
      : 'User wants healthier similar alternatives in the same food/snack category.',
    'Suggest 3 to 4 SIMILAR healthier alternatives that satisfy the same craving/occasion (texture, sweet/savory profile, convenience) while strictly respecting all allergies, dietary restrictions, and profile needs.',
    'For each alternative:',
    '- "name": generic product type or simple swap name (NEVER use commercial brand names).',
    '- "why_better": 1-2 friendly sentences explaining why this fits their profile and today\'s sugar/sodium budget compared to the scanned item.',
    '- "what_to_check": concrete label-reading cue to check on the pack (e.g. "First ingredient whole grain, <4g sugar per 100g, no palm oil").',
    '- "estimated_sugar_saving_g": realistic non-negative grams of sugar saved per 100g/serving compared to the scanned product.',
    '- "estimated_sodium_saving_mg": realistic non-negative mg of sodium saved per 100g/serving compared to the scanned product.',
    '- "prep_type": "Ready-to-buy" or "Quick swap".',
    `Write coach_summary and all descriptive fields in ${safeLang}. Keep JSON keys and prep_type enum in English.`,
  ].join('\n');

  try {
    const parsedJson = await generateJsonWithResilience(ai, {
      contents: prompt,
      systemInstruction: buildSystemInstruction(safeProfiles, safeLang),
      responseSchema: personalAlternativesSchema,
      validator: isValidPersonalAlternativesPayload,
      timeoutMs: 18000,
    });
    return res.json(parsedJson);
  } catch (err) {
    const mapped = mapGeminiError(err);
    if (mapped.retryAfterSeconds) {
      res.setHeader('Retry-After', String(mapped.retryAfterSeconds));
    }
    return res.status(mapped.status).json({
      error: mapped.code,
      message: mapped.message,
      retryAfterSeconds: mapped.retryAfterSeconds,
    });
  }
});

app.all('/api/*', (req, res) => {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `API endpoint ${req.method} ${req.path} was not found.`,
  });
});

app.use((err, req, res, next) => {
  if (!req.path.startsWith('/api/')) {
    return next(err);
  }
  console.error('[SmartPack Express API Error]', err);
  const status = typeof err?.status === 'number' ? err.status : 500;
  const message =
    status === 413
      ? 'Uploaded payload is too large for the server.'
      : err instanceof SyntaxError
      ? 'Invalid JSON request payload.'
      : 'Unexpected server error while processing your request.';
  return res.status(status).json({ error: 'SERVER_ERROR', message });
});

export function createVercelHandler(expectedPath) {
  return function vercelHandler(req, res) {
    if (!req.url || !req.url.startsWith('/api/')) {
      const qsIndex = req.url ? req.url.indexOf('?') : -1;
      const qs = qsIndex >= 0 ? req.url.slice(qsIndex) : '';
      req.url = `${expectedPath}${qs}`;
    }
    return app(req, res);
  };
}

export const apiApp = app;
export default app;
