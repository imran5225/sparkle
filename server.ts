import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const HOST = '0.0.0.0';
const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function resolveGeminiApiKey(): string | undefined {
  const key = (
    process.env.GEMINI_API_KEY ||
    process.env.SPARKLE ||
    process.env.sparkle ||
    ''
  ).trim();
  return key || undefined;
}

function getAiClient(): GoogleGenAI | null {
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

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function buildSystemInstruction(profiles: string[], language: string): string {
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

function isValidScanPayload(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as Record<string, unknown>;
  if (typeof o.image_readable !== 'boolean') return false;
  if (!o.image_readable) return true;
  return (
    Array.isArray(o.ingredients) &&
    typeof o.nutrition_per_100g === 'object' &&
    o.nutrition_per_100g !== null &&
    Array.isArray(o.allergens) &&
    typeof o.health_score === 'number' &&
    (o.verdict === 'Safe' || o.verdict === 'Caution' || o.verdict === 'Avoid') &&
    typeof o.verdict_reason === 'string'
  );
}

function toFiniteOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const num = Number(val);
  return Number.isFinite(num) ? num : null;
}

function normalizeScanResult(raw: Record<string, unknown>): Record<string, unknown> {
  const n = (raw.nutrition_per_100g && typeof raw.nutrition_per_100g === 'object'
    ? raw.nutrition_per_100g
    : {}) as Record<string, unknown>;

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
        .map((a) => {
          const obj = a as Record<string, unknown>;
          return {
            code: typeof obj.code === 'string' ? obj.code.trim() : '',
            name: typeof obj.name === 'string' ? obj.name.trim() : '',
            note: typeof obj.note === 'string' ? obj.note.trim() : '',
          };
        })
        .filter((a) => a.code || a.name)
    : [];

  const red_flags = Array.isArray(raw.red_flags)
    ? raw.red_flags
        .filter((r) => r && typeof r === 'object')
        .map((r) => {
          const obj = r as Record<string, unknown>;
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
    product_name: typeof raw.product_name === 'string' && raw.product_name.trim() ? raw.product_name.trim() : null,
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

function isValidLiePayload(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as Record<string, unknown>;
  if (typeof o.image_readable !== 'boolean') return false;
  if (!o.image_readable) return true;
  return (
    Array.isArray(o.claims) &&
    Array.isArray(o.sugar_names_found) &&
    typeof o.sugar_teaspoons_per_serving === 'number' &&
    typeof o.sugar_teaspoons_per_pack === 'number' &&
    typeof o.full_pack_nutrition === 'object' &&
    o.full_pack_nutrition !== null &&
    typeof o.honesty_score === 'number' &&
    typeof o.summary === 'string'
  );
}

function parseModelJson(rawText: string): unknown {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new SyntaxError('Invalid JSON returned by model');
  }
}

function isTransientGeminiError(err: unknown): boolean {
  if (err instanceof SyntaxError) return true;
  const errObj = (err && typeof err === 'object' ? err : {}) as { status?: number };
  if (errObj.status === 429 || errObj.status === 500 || errObj.status === 502 || errObj.status === 503 || errObj.status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('429') ||
    msg.includes('resource_exhausted') ||
    msg.includes('schema') ||
    msg.includes('empty response') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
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

interface AttemptDiagnostic {
  model: string;
  ok: boolean;
  status?: number;
  ms: number;
  error?: string;
}

let lastGeminiAttempts: AttemptDiagnostic[] = [];
let primaryCooldownUntil = 0;

async function generateJsonWithResilience<T>(
  ai: GoogleGenAI,
  params: {
    contents: unknown;
    systemInstruction: string;
    responseSchema: Record<string, unknown>;
    validator: (obj: unknown) => boolean;
    timeoutMs?: number;
  }
): Promise<T> {
  const timeoutMs = params.timeoutMs ?? 12000;
  const primaryInCooldown = Date.now() < primaryCooldownUntil;
  const plan: Array<{ model: string; thinkingLevel: ThinkingLevel; delayMs: number }> = primaryInCooldown
    ? [
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 0 },
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 1200 },
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 2200 },
      ]
    : [
        { model: PRIMARY_MODEL, thinkingLevel: ThinkingLevel.LOW, delayMs: 0 },
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 250 },
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 1200 },
        { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, delayMs: 2200 },
      ];

  const attempts: AttemptDiagnostic[] = [];
  let lastError: unknown = null;
  let primary429Error: unknown = null;

  for (const step of plan) {
    if (step.delayMs > 0) {
      await sleep(step.delayMs);
    }
    const t0 = Date.now();
    try {
      const response = await withTimeout(
        ai.models.generateContent({
          model: step.model,
          contents: params.contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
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

      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error('Model returned an empty response.');
      }
      const parsedJson = parseModelJson(rawText);
      if (!params.validator(parsedJson)) {
        throw new Error('Model returned JSON outside expected schema.');
      }
      if (step.model === PRIMARY_MODEL) {
        primaryCooldownUntil = 0;
      }
      attempts.push({ model: step.model, ok: true, status: 200, ms: Date.now() - t0 });
      lastGeminiAttempts = attempts;
      return parsedJson as T;
    } catch (err) {
      lastError = err;
      const errObj = (err && typeof err === 'object' ? err : {}) as { status?: number };
      const msg = err instanceof Error ? err.message : String(err);
      const lower = msg.toLowerCase();
      const is429 = errObj.status === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota');
      if (
        step.model === PRIMARY_MODEL &&
        (is429 || errObj.status === 503 || lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand') || lower.includes('timed out'))
      ) {
        primaryCooldownUntil = Date.now() + 60_000;
      }
      if (step.model === PRIMARY_MODEL && is429) {
        primary429Error = err;
      }
      attempts.push({
        model: step.model,
        ok: false,
        status: typeof errObj.status === 'number' ? errObj.status : undefined,
        ms: Date.now() - t0,
        error: sanitizeErrorText(msg).slice(0, 160),
      });
      lastGeminiAttempts = attempts;

      if (step.model === FALLBACK_MODEL && is429) {
        break;
      }

      const isTimeout = lower.includes('timed out');
      if (isTimeout || isTransientGeminiError(err)) {
        continue;
      }
      throw err;
    }
  }
  throw primary429Error ?? lastError;
}

let lastGeminiDiagnostic: { status?: number; message: string; at: string } | null = null;

function sanitizeErrorText(text: string): string {
  return text.replace(/AIza[0-9A-Za-z_-]{10,}/g, '[REDACTED_KEY]').slice(0, 300);
}

function mapGeminiError(err: unknown): { status: number; code: string; message: string; detail?: string } {
  console.error('[SmartPack Gemini Error]', err);
  const errObj = (err && typeof err === 'object' ? err : {}) as {
    status?: number;
    code?: string | number;
    message?: string;
    cause?: unknown;
  };
  const errStatus = typeof errObj.status === 'number' ? errObj.status : undefined;
  const raw = err instanceof Error ? err.message : String(err);
  const causeMsg =
    errObj.cause instanceof Error
      ? ` (${errObj.cause.message})`
      : errObj.cause
      ? ` (${String(errObj.cause)})`
      : '';
  const combined = sanitizeErrorText(`${raw}${causeMsg}`);
  lastGeminiDiagnostic = {
    status: errStatus,
    message: combined,
    at: new Date().toISOString(),
  };

  const lower = combined.toLowerCase();
  if (errStatus === 429 || lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXCEEDED',
      message: 'Gemini API free-tier rate limit or quota reached. Please wait 30–60 seconds to retry, or configure a billing-enabled API key in Settings > Secrets.',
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
      message: 'Gemini API key is invalid or unauthorized in Settings > Secrets. Please verify your key.',
      detail: combined,
    };
  }
  if (errStatus === 404 || lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 500,
      code: 'MODEL_UNAVAILABLE',
      message: 'The vision model could not be reached. Please retry or try the built-in sample labels.',
      detail: combined,
    };
  }
  if (errStatus === 400 || lower.includes('400') || lower.includes('invalid_argument')) {
    return {
      status: 400,
      code: 'BAD_IMAGE_REQUEST',
      message: 'Could not process this request format. Please try again with a clear JPEG/PNG label photo.',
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
      status: 500,
      code: 'MODEL_BUSY',
      message: 'The AI service is temporarily experiencing high demand. Please retry in a few seconds.',
      detail: combined,
    };
  }
  if (err instanceof SyntaxError || lower.includes('schema') || lower.includes('json')) {
    return {
      status: 500,
      code: 'MODEL_OUTPUT_INVALID',
      message: 'The AI returned an incomplete response. Please tap retry.',
      detail: combined,
    };
  }
  return {
    status: 500,
    code: 'ANALYSIS_FAILED',
    message: 'Could not analyze this label right now. Please retry or try a sample label.',
    detail: combined,
  };
}

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  next();
});

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({
    ok: true,
    hasGeminiKey: Boolean(resolveGeminiApiKey()),
    lastGeminiDiagnostic,
    lastGeminiAttempts,
  });
});

app.post('/api/scan-label', async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message: 'Gemini API key is not configured on the server. Try the built-in sample labels while configuring Settings > Secrets.',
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
    const parsedJson = await generateJsonWithResilience<Record<string, unknown>>(ai, {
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
      timeoutMs: 11000,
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
    const nutritionVals = Object.values(
      cleanResult.nutrition_per_100g as Record<string, number | null>
    );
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
    return res.status(mapped.status).json({ error: mapped.code, message: mapped.message });
  }
});

app.post('/api/lie-detector', async (req: Request, res: Response) => {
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
    const parsedJson = await generateJsonWithResilience<Record<string, unknown>>(ai, {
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
      timeoutMs: 14000,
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
    return res.status(mapped.status).json({ error: mapped.code, message: mapped.message });
  }
});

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

function isValidPersonalAlternativesPayload(obj: unknown): obj is Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return false;
  const o = obj as Record<string, unknown>;
  return typeof o.coach_summary === 'string' && Array.isArray(o.alternatives);
}

app.post('/api/personal-alternatives', async (req: Request, res: Response) => {
  const ai = getAiClient();
  if (!ai) {
    return res.status(500).json({
      error: 'API_KEY_MISSING',
      message: 'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to generate personalized AI swaps.',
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
    dailyTracking && typeof dailyTracking.totalSugarG === 'number'
      ? dailyTracking.totalSugarG
      : 0;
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
    safePref ? `User's specific preference for the swap: "${safePref}".` : 'User wants healthier similar alternatives in the same food/snack category.',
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
    const parsedJson = await generateJsonWithResilience<Record<string, unknown>>(ai, {
      contents: prompt,
      systemInstruction: buildSystemInstruction(safeProfiles, safeLang),
      responseSchema: personalAlternativesSchema,
      validator: isValidPersonalAlternativesPayload,
    });
    return res.json(parsedJson);
  } catch (err) {
    const mapped = mapGeminiError(err);
    return res.status(mapped.status).json({ error: mapped.code, message: mapped.message });
  }
});

app.all('/api/*', (req: Request, res: Response) => {
  res.status(404).json({
    error: 'NOT_FOUND',
    message: `API endpoint ${req.method} ${req.path} was not found.`,
  });
});

app.use((err: unknown, req: Request, res: Response, next: express.NextFunction) => {
  if (!req.path.startsWith('/api/')) {
    return next(err);
  }
  console.error('[SmartPack Express API Error]', err);
  const status =
    typeof (err as { status?: unknown })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
  const message =
    status === 413
      ? 'Uploaded payload is too large for the server.'
      : err instanceof SyntaxError
      ? 'Invalid JSON request payload.'
      : 'Unexpected server error while processing your request.';
  return res.status(status).json({ error: 'SERVER_ERROR', message });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist', 'index.html'));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`SmartPack running on http://${HOST}:${PORT}`);
  });
}

startServer();
