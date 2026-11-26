import type {
  OcrLineBox,
  OcrNutrientKey,
  OcrNutrientRow,
  OcrNutritionSummary,
  OcrStructuredSections,
  OcrWordBox,
} from '../types';
import {
  classifyOcrLines,
  isFlavourOnlyLine,
  isLegalOrManufacturingBoilerplate,
  isNoisyOcrLine,
} from './productIdentity';

interface NutrientSpec {
  key: OcrNutrientKey;
  label: string;
  defaultUnit: string;
  patterns: RegExp[];
  excludePatterns?: RegExp[];
}

const NUTRIENT_SPECS: NutrientSpec[] = [
  {
    key: 'energy',
    label: 'Energy',
    defaultUnit: 'kcal',
    patterns: [/\b(energy|calories|calorific\s*value)\b/i],
  },
  {
    key: 'protein',
    label: 'Protein',
    defaultUnit: 'g',
    patterns: [/\bproteins?\b/i],
  },
  {
    key: 'carbs',
    label: 'Total Carbohydrates',
    defaultUnit: 'g',
    patterns: [/\b(total\s+)?carbohydrates?\b/i, /\bcarbs\b/i],
  },
  {
    key: 'added_sugar',
    label: 'Added Sugars',
    defaultUnit: 'g',
    patterns: [/\badded\s+sugars?\b/i, /\bof\s+which\s+added\s+sugars?\b/i],
  },
  {
    key: 'total_sugar',
    label: 'Total Sugars',
    defaultUnit: 'g',
    patterns: [/\btotal\s+sugars?\b/i, /\bof\s+which\s+sugars?\b/i, /\bsugars?\b/i],
    excludePatterns: [/\badded\s+sugars?\b/i, /\bno\s+added\s+sugar/i],
  },
  {
    key: 'saturated_fat',
    label: 'Saturated Fat',
    defaultUnit: 'g',
    patterns: [
      /\bsaturated\s+fat(?:ty\s+acids)?\b/i,
      /\bof\s+which\s+saturates\b/i,
      /\bsat\.?\s*fat\b/i,
      /\bsfa\b/i,
    ],
  },
  {
    key: 'trans_fat',
    label: 'Trans Fat',
    defaultUnit: 'g',
    patterns: [/\btrans\s+fat(?:ty\s+acids)?\b/i, /\btfa\b/i],
  },
  {
    key: 'total_fat',
    label: 'Total Fat',
    defaultUnit: 'g',
    patterns: [/\btotal\s+fat\b/i, /\bfat\b/i],
    excludePatterns: [
      /\bsaturated\s+fat/i,
      /\btrans\s+fat/i,
      /\bmonounsaturated/i,
      /\bpolyunsaturated/i,
      /\blow\s+fat/i,
      /\bfat\s+free/i,
    ],
  },
  {
    key: 'sodium',
    label: 'Sodium',
    defaultUnit: 'mg',
    patterns: [/\bsodium\b/i, /\bsalt\b/i],
  },
  {
    key: 'fiber',
    label: 'Dietary Fibre',
    defaultUnit: 'g',
    patterns: [/\b(?:dietary\s*)?fib(?:er|re)s?\b/i],
  },
];

interface SpatialRow {
  yCenter: number;
  text: string;
  cells: Array<{ text: string; x0: number; x1: number; xCenter: number }>;
}

function buildSpatialRows(lines: OcrLineBox[]): SpatialRow[] {
  // Skip spatial clustering if Tesseract auto-rotated internally (bbox axes appear vertical for horizontal text)
  const multiWordLines = lines.filter((l) => l.words.length >= 2);
  if (multiWordLines.length >= 2) {
    const verticalCount = multiWordLines.filter(
      (l) => l.bbox.y1 - l.bbox.y0 > l.bbox.x1 - l.bbox.x0
    ).length;
    if (verticalCount > multiWordLines.length / 2) {
      return [];
    }
  }

  const words: Array<OcrWordBox & { yCenter: number; height: number }> = [];
  for (const line of lines) {
    for (const w of line.words) {
      const clean = w.text.trim();
      if (!clean) continue;
      const height = Math.max(8, w.bbox.y1 - w.bbox.y0);
      const yCenter = (w.bbox.y0 + w.bbox.y1) / 2;
      words.push({ ...w, text: clean, yCenter, height });
    }
  }

  if (words.length === 0) return [];

  words.sort((a, b) => a.yCenter - b.yCenter || a.bbox.x0 - b.bbox.x0);
  const avgH = words.reduce((acc, w) => acc + w.height, 0) / words.length;
  const rowTolerance = Math.max(8, avgH * 0.55);

  const grouped: Array<typeof words> = [];
  for (const w of words) {
    const lastGroup = grouped[grouped.length - 1];
    if (lastGroup) {
      const groupY = lastGroup.reduce((s, item) => s + item.yCenter, 0) / lastGroup.length;
      if (Math.abs(w.yCenter - groupY) <= rowTolerance) {
        lastGroup.push(w);
        continue;
      }
    }
    grouped.push([w]);
  }

  const colGapThreshold = Math.max(18, avgH * 1.15);

  return grouped.map((rowWords) => {
    rowWords.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    const yCenter = rowWords.reduce((s, w) => s + w.yCenter, 0) / rowWords.length;

    const cells: SpatialRow['cells'] = [];
    let currentWords: typeof rowWords = [];

    for (const w of rowWords) {
      if (currentWords.length === 0) {
        currentWords.push(w);
        continue;
      }
      const prev = currentWords[currentWords.length - 1];
      const gap = w.bbox.x0 - prev.bbox.x1;
      if (gap > colGapThreshold) {
        const text = currentWords.map((cw) => cw.text).join(' ');
        const x0 = currentWords[0].bbox.x0;
        const x1 = currentWords[currentWords.length - 1].bbox.x1;
        cells.push({ text, x0, x1, xCenter: (x0 + x1) / 2 });
        currentWords = [w];
      } else {
        currentWords.push(w);
      }
    }

    if (currentWords.length > 0) {
      const text = currentWords.map((cw) => cw.text).join(' ');
      const x0 = currentWords[0].bbox.x0;
      const x1 = currentWords[currentWords.length - 1].bbox.x1;
      cells.push({ text, x0, x1, xCenter: (x0 + x1) / 2 });
    }

    const text = cells.map((c) => c.text).join('  ');
    return { yCenter, text, cells };
  });
}

interface ColumnAnchors {
  per100gX: number | null;
  perServingX: number | null;
  percentDvX: number | null;
  perServingBefore100g: boolean;
  columnsDetected: string[];
}

function detectColumnAnchors(rows: SpatialRow[], rawLines: string[]): ColumnAnchors {
  const columnsDetected: string[] = [];
  let per100gX: number | null = null;
  let perServingX: number | null = null;
  let percentDvX: number | null = null;
  let perServingBefore100g = false;

  for (const row of rows) {
    if (!/(per\s*100|100\s*g|100\s*ml|per\s*serv|serving|%\s*rda|%\s*dv|daily\s*value)/i.test(row.text)) {
      continue;
    }
    for (const cell of row.cells) {
      if (/\b(?:per\s*)?100\s*(?:g|ml)\b/i.test(cell.text)) {
        per100gX = cell.xCenter;
        if (!columnsDetected.includes('Per 100g/ml')) columnsDetected.push('Per 100g/ml');
      } else if (/\b(?:per\s*)?serv(?:ing|e)?\b/i.test(cell.text)) {
        perServingX = cell.xCenter;
        if (!columnsDetected.includes('Per Serving')) columnsDetected.push('Per Serving');
      } else if (/%\s*(?:rda|dv|daily)/i.test(cell.text)) {
        percentDvX = cell.xCenter;
        if (!columnsDetected.includes('% RDA / % DV')) columnsDetected.push('% RDA / % DV');
      }
    }
  }

  if (per100gX !== null && perServingX !== null) {
    perServingBefore100g = perServingX < per100gX;
  }

  if (columnsDetected.length === 0) {
    const joined = rawLines.join('\n');
    const idx100 = joined.search(/\b(?:per\s*)?100\s*(?:g|ml)\b/i);
    const idxServ = joined.search(/\bper\s*serv(?:ing|e)?\b/i);
    if (idx100 !== -1) columnsDetected.push('Per 100g/ml');
    if (idxServ !== -1) columnsDetected.push('Per Serving');
    if (/%\s*(?:rda|dv|daily)/i.test(joined)) columnsDetected.push('% RDA / % DV');
    if (idx100 !== -1 && idxServ !== -1) {
      perServingBefore100g = idxServ < idx100;
    }
  }

  return { per100gX, perServingX, percentDvX, perServingBefore100g, columnsDetected };
}

interface ExtractedMeasure {
  formatted: string;
  unit: string | null;
  isPercent: boolean;
}

function extractMeasuresFromSegment(segment: string): ExtractedMeasure[] {
  // Strip additive codes (INS 322, E322) so they are never mistaken for nutrient amounts
  const withoutAdditives = segment.replace(/\b(?:INS|E)\s*-?\s*[0-9]{3,4}[a-z]?(?:\([ivx]+\))?/gi, ' ');
  // Normalize obvious OCR O/0 confusion ONLY right before a nutrition unit (e.g. "Og" -> "0g")
  const normalized = withoutAdditives
    .replace(/\b[Oo]\s*(kcal|kJ|mg|mcg|ug|g|%)\b/g, '0$1')
    .replace(/([0-9])\s*,\s*([0-9])/g, '$1.$2');

  const regex = /(<\s*)?([0-9]+(?:\.[0-9]+)?)\s*(kcal|kJ|mg|mcg|µg|ug|g|%)?\b/gi;
  const results: ExtractedMeasure[] = [];
  let match: RegExpExecArray | null;

  while ((match = regex.exec(normalized)) !== null) {
    const prefix = match[1] ? '<' : '';
    const numStr = match[2];
    const unit = match[3] ? match[3] : null;
    if (!unit && numStr.length > 5) continue;
    const isPercent = unit === '%';
    results.push({
      formatted: `${prefix}${numStr}${unit ? (isPercent ? '%' : ` ${unit}`) : ''}`,
      unit,
      isPercent,
    });
  }
  return results;
}

function parseNutritionFromRows(
  rawLines: string[],
  spatialLines: OcrLineBox[],
  excludedLines: Set<string> = new Set()
): OcrNutritionSummary {
  const spatialRows = spatialLines.length > 0 ? buildSpatialRows(spatialLines) : [];
  const anchors = detectColumnAnchors(spatialRows, rawLines);

  let servingSize: string | null = null;
  let servingsPerPack: string | null = null;

  for (const line of rawLines) {
    if (!servingSize) {
      const m = line.match(
        /\bserving\s*size\b\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?\s*(?:g|gm|grams?|ml|l|oz|pcs?|pieces?|biscuits?|cookies?|tbsp|tsp)(?:\s*\([^)]+\))?|[0-9]+\s*(?:biscuits?|cookies?|pieces?)\s*\([^)]+\))/i
      );
      if (m) servingSize = m[1].trim();
    }
    if (!servingsPerPack) {
      const m =
        line.match(/\bservings?\s*per\s*(?:pack|container|package)\b\s*[:\-]?\s*(?:approx\.?\s*)?([0-9]+(?:\.[0-9]+)?)/i) ||
        line.match(/\b([0-9]+(?:\.[0-9]+)?)\s*servings?\s*per\s*(?:pack|container|package)\b/i);
      if (m) servingsPerPack = m[1].trim();
    }
  }

  const candidateLines: Array<{ text: string; spatial?: SpatialRow }> =
    spatialRows.length > 0
      ? spatialRows.map((r) => ({ text: r.text, spatial: r }))
      : rawLines.map((text) => ({ text }));

  const nutritionRawLines: string[] = [];
  for (const line of rawLines) {
    if (excludedLines.has(line)) continue;
    if (
      /nutrition|energy|calorie|protein|carbohydrate|sugar|fat|sodium|salt|cholesterol|fibre|fiber|serving|%\s*rda|%\s*dv/i.test(
        line
      )
    ) {
      nutritionRawLines.push(line);
    }
  }

  const matchedRows = new Map<OcrNutrientKey, OcrNutrientRow>();

  for (const candidate of candidateLines) {
    const cleanText = candidate.text.trim();
    if (!cleanText) continue;
    // Skip lines that belong to Ingredients, Allergens, Expiry, or Manufacturing sections
    if (
      excludedLines.has(cleanText) ||
      /^\s*(?:ingredients?|contains|may\s+contain|allergen|manufactured|best\s+before|fssai)\b/i.test(cleanText) ||
      [...excludedLines].some((ex) => ex.length > 15 && cleanText.includes(ex.slice(0, 24)))
    ) {
      continue;
    }

    for (const spec of NUTRIENT_SPECS) {
      if (matchedRows.has(spec.key)) continue;
      const matchesPattern = spec.patterns.some((p) => p.test(cleanText));
      if (!matchesPattern) continue;
      if (spec.excludePatterns?.some((p) => p.test(cleanText))) continue;

      // Remove leading label match so numbers inside label text (like "100g") aren't captured
      let tailText = cleanText;
      for (const p of spec.patterns) {
        const m = p.exec(cleanText);
        if (m) {
          tailText = cleanText.slice(m.index + m[0].length);
          break;
        }
      }

      let per100g: string | null = null;
      let perServing: string | null = null;
      let percentDv: string | null = null;

      if (
        candidate.spatial &&
        candidate.spatial.cells.length > 1 &&
        (anchors.per100gX !== null || anchors.perServingX !== null || anchors.percentDvX !== null)
      ) {
        // Assign each cell after the label cell to the nearest detected column anchor
        for (let ci = 1; ci < candidate.spatial.cells.length; ci += 1) {
          const cell = candidate.spatial.cells[ci];
          const measures = extractMeasuresFromSegment(cell.text);
          if (measures.length === 0) continue;
          const primaryMeasure = measures[0];

          const dists: Array<{ col: '100g' | 'serving' | 'dv'; dist: number }> = [];
          if (anchors.per100gX !== null && !primaryMeasure.isPercent) {
            dists.push({ col: '100g', dist: Math.abs(cell.xCenter - anchors.per100gX) });
          }
          if (anchors.perServingX !== null && !primaryMeasure.isPercent) {
            dists.push({ col: 'serving', dist: Math.abs(cell.xCenter - anchors.perServingX) });
          }
          if (anchors.percentDvX !== null || primaryMeasure.isPercent) {
            dists.push({
              col: 'dv',
              dist: anchors.percentDvX !== null ? Math.abs(cell.xCenter - anchors.percentDvX) : 0,
            });
          }
          dists.sort((a, b) => a.dist - b.dist);
          const chosen = dists[0]?.col;
          const valWithUnit = primaryMeasure.unit
            ? primaryMeasure.formatted
            : `${primaryMeasure.formatted} ${spec.defaultUnit}`;

          if (chosen === 'dv') {
            percentDv = percentDv ?? (primaryMeasure.isPercent ? primaryMeasure.formatted : `${primaryMeasure.formatted}%`);
          } else if (chosen === 'serving') {
            perServing = perServing ?? valWithUnit;
          } else if (chosen === '100g') {
            per100g = per100g ?? valWithUnit;
          }
        }
      }

      // Fallback positional extraction strictly on the same row
      if (!per100g && !perServing && !percentDv) {
        const measures = extractMeasuresFromSegment(tailText);
        const valueMeasures = measures.filter((m) => !m.isPercent);
        const pctMeasures = measures.filter((m) => m.isPercent);

        if (pctMeasures[0]) {
          percentDv = pctMeasures[0].formatted;
        }
        if (valueMeasures.length >= 2) {
          const first = valueMeasures[0];
          const second = valueMeasures[1];
          const fmt = (m: ExtractedMeasure) => (m.unit ? m.formatted : `${m.formatted} ${spec.defaultUnit}`);
          if (anchors.perServingBefore100g) {
            perServing = fmt(first);
            per100g = fmt(second);
          } else {
            per100g = fmt(first);
            perServing = fmt(second);
          }
        } else if (valueMeasures.length === 1) {
          const m = valueMeasures[0];
          const formatted = m.unit ? m.formatted : `${m.formatted} ${spec.defaultUnit}`;
          if (anchors.columnsDetected.includes('Per Serving') && !anchors.columnsDetected.includes('Per 100g/ml')) {
            perServing = formatted;
          } else {
            per100g = formatted;
          }
        }
      }

      const hasAnyValue = Boolean(per100g || perServing || percentDv);
      if (!hasAnyValue) continue;
      const valueDisplay = per100g
        ? `${per100g}${perServing ? ` (${perServing} / serving)` : ''}`
        : perServing
        ? `${perServing} / serving`
        : percentDv
        ? `${percentDv} DV`
        : 'Unclear / not detected';

      matchedRows.set(spec.key, {
        key: spec.key,
        label: spec.label,
        per100g,
        perServing,
        percentDv,
        valueDisplay,
        unit: spec.defaultUnit,
        unclear: !hasAnyValue,
        rawLine: cleanText,
      });
    }
  }

  const orderedRows: OcrNutrientRow[] = NUTRIENT_SPECS.map((spec) => {
    const existing = matchedRows.get(spec.key);
    if (existing) return existing;
    return {
      key: spec.key,
      label: spec.label,
      per100g: null,
      perServing: null,
      percentDv: null,
      valueDisplay: 'Unclear / not detected',
      unit: spec.defaultUnit,
      unclear: true,
    };
  });

  return {
    servingSize,
    servingsPerPack,
    columnsDetected: anchors.columnsDetected,
    rows: orderedRows,
    rawLines: nutritionRawLines,
  };
}

function splitIngredientsPreservingParens(raw: string): string[] {
  const items: string[] = [];
  let current = '';
  let depth = 0;

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '(' || ch === '[') {
      depth += 1;
      current += ch;
    } else if (ch === ')' || ch === ']') {
      depth = Math.max(0, depth - 1);
      current += ch;
    } else if ((ch === ',' || ch === ';') && depth === 0) {
      const cleaned = current.replace(/^and\s+/i, '').trim();
      if (cleaned) items.push(cleaned);
      current = '';
    } else {
      current += ch;
    }
  }
  const tail = current.replace(/^and\s+/i, '').replace(/\.$/, '').trim();
  if (tail) items.push(tail);
  return items;
}

const SECTION_STOP_REGEX =
  /^\s*(?:nutrition(?:al)?\s*(?:facts|information|value)|allergen|allergy\s*advice|contains\b|may\s+contain\b|manufactured\s*by|mfd\.?\s*by|marketed\s*by|packed\s*by|imported\s*by|fssai|best\s*before|use\s*by|exp(?:iry)?\b|storage\s*(?:instructions|conditions)?|directions\s*for\s*use|net\s*(?:wt|weight|qty|quantity))\b/i;

export function parseFoodLabelOcrText(
  rawText: string,
  spatialLines: OcrLineBox[] = []
): OcrStructuredSections {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const usedIndices = new Set<number>();

  // 1. Ingredients extraction (multi-line block until next section boundary)
  let ingredientsRaw: string | null = null;
  let ingredientItems: string[] = [];
  const ingStartIdx = lines.findIndex((l) => /\bingredients?\b/i.test(l));
  if (ingStartIdx !== -1) {
    const collected: string[] = [];
    const firstLine = lines[ingStartIdx].replace(/^.*?\bingredients?\b\s*[:\-]?\s*/i, '').trim();
    if (firstLine) collected.push(firstLine);
    usedIndices.add(ingStartIdx);

    for (let i = ingStartIdx + 1; i < lines.length; i += 1) {
      if (SECTION_STOP_REGEX.test(lines[i])) break;
      collected.push(lines[i]);
      usedIndices.add(i);
      if (lines[i].endsWith('.') && collected.join(' ').length > 20) {
        break;
      }
    }
    const joined = collected.join(' ').trim();
    if (joined) {
      ingredientsRaw = joined;
      ingredientItems = splitIngredientsPreservingParens(joined);
    }
  }

  // 2. Allergens & dietary warnings (detect before nutrition so allergen lines aren't parsed as nutrients)
  const allergenRawLines: string[] = [];
  const allergenItems: string[] = [];
  lines.forEach((line, idx) => {
    if (
      /\b(allergen|allergy\s*advice|contains\s*:|contains\s+(?:wheat|milk|soy|soya|peanut|tree\s*nut|almond|cashew|sesame|egg|fish|mustard|gluten|sulfite)|may\s+contain|not\s+suitable\s+for|phenylketonurics|polyols\s+may\s+have\s+laxative)\b/i.test(
        line
      )
    ) {
      allergenRawLines.push(line);
      usedIndices.add(idx);
      const afterColon = line.includes(':') ? line.split(':').slice(1).join(':') : line;
      afterColon
        .split(/[,;]/)
        .map((s) => s.replace(/^\s*(?:contains|may contain|allergens?)\s*/i, '').trim())
        .filter((s) => s.length > 1 && s.length < 80)
        .forEach((item) => {
          if (!allergenItems.includes(item)) allergenItems.push(item);
        });
    }
  });

  // 3. Expiry & Best Before Information
  const expiryLines: string[] = [];
  let bestBeforeOrExpiry: string | null = null;
  let mfdOrPkd: string | null = null;
  lines.forEach((line, idx) => {
    if (
      /\b(best\s*before|use\s*by|exp(?:iry)?\s*(?:date)?|bb\b|mfd\.?|mfg\.?\s*(?:date)?|pkd\.?|packed\s*on|batch\s*no|lot\s*no)\b/i.test(
        line
      )
    ) {
      expiryLines.push(line);
      usedIndices.add(idx);
      if (
        !bestBeforeOrExpiry &&
        /\b(best\s*before|use\s*by|exp(?:iry)?|bb\b)/i.test(line)
      ) {
        bestBeforeOrExpiry = line;
      }
      if (!mfdOrPkd && /\b(mfd|mfg|pkd|packed\s*on)/i.test(line)) {
        mfdOrPkd = line;
      }
    }
  });

  // 4. Manufacturing & Legal Information (excluded from productName selection)
  const manufacturingLines: string[] = [];
  let fssaiOrLicense: string | null = null;
  lines.forEach((line, idx) => {
    if (
      /\b(manufactured\s*by|mfd\.?\s*by|marketed\s*by|packed\s*by|imported\s*by|distributed\s*by|fssai|lic\.?\s*no|customer\s*care|consumer\s*care|toll\s*free|pin\s*code|made\s*in)\b/i.test(
        line
      ) ||
      isLegalOrManufacturingBoilerplate(line)
    ) {
      manufacturingLines.push(line);
      usedIndices.add(idx);
      if (!fssaiOrLicense) {
        const fssaiMatch = line.match(/\b(?:fssai|lic\.?\s*no\.?)\s*[:\-]?\s*([0-9]{10,16})/i);
        if (fssaiMatch) {
          fssaiOrLicense = fssaiMatch[1];
        }
      }
    }
  });

  // 5. Nutrition table parsing (skip lines already classified as ingredients/allergens/mfg/expiry)
  const excludedForNutrition = new Set<string>();
  usedIndices.forEach((idx) => {
    if (lines[idx]) excludedForNutrition.add(lines[idx]);
  });
  const nutrition = parseNutritionFromRows(lines, spatialLines, excludedForNutrition);
  lines.forEach((line, idx) => {
    if (nutrition.rawLines.includes(line)) {
      usedIndices.add(idx);
    }
  });

  // 6. Product Information
  const productLines: string[] = [];
  let netWeight: string | null = null;
  let dietaryMark: string | null = null;
  let productName: string | null = null;

  lines.forEach((line, idx) => {
    const netMatch = line.match(
      /\bnet\s*(?:wt\.?|weight|qty\.?|quantity|vol\.?)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?\s*(?:g|gm|kg|ml|l|oz))\b/i
    );
    const dietMatch = line.match(/\b(100%\s*vegetarian|vegetarian|non[\-\s]?vegetarian|vegan)\b/i);
    if (netMatch) {
      netWeight = netMatch[1].trim();
      productLines.push(line);
      usedIndices.add(idx);
    }
    if (dietMatch && !dietaryMark) {
      dietaryMark = dietMatch[1].trim();
      if (!productLines.includes(line)) productLines.push(line);
      usedIndices.add(idx);
    }
  });

  // Pick first unused clean non-boilerplate header line near top as candidate product name
  const classifiedMap = new Map(
    classifyOcrLines(lines.join('\n')).map((item) => [item.text, item.category])
  );
  for (let i = 0; i < Math.min(10, lines.length); i += 1) {
    if (usedIndices.has(i)) continue;
    const candidate = lines[i];
    const cat = classifiedMap.get(candidate.replace(/\s+/g, ' ').trim());
    if (
      cat &&
      cat !== 'BRAND_NAME' &&
      cat !== 'PRODUCT_NAME' &&
      cat !== 'PRODUCT_CATEGORY'
    ) {
      continue;
    }
    if (
      candidate.length >= 3 &&
      candidate.length <= 70 &&
      !/^(nutrition|ingredients|allergen|manufactured|best before|serving|per\s*100)/i.test(candidate) &&
      !isLegalOrManufacturingBoilerplate(candidate) &&
      !isFlavourOnlyLine(candidate) &&
      !isNoisyOcrLine(candidate) &&
      /[a-zA-Z]{3,}/.test(candidate)
    ) {
      productName = candidate.replace(/^\s*product\s*(?:name)?\s*[:\-]\s*/i, '').trim() || candidate;
      productLines.unshift(candidate);
      usedIndices.add(i);
      break;
    }
  }

  // 7. Other Detected Text
  const otherText: string[] = [];
  lines.forEach((line, idx) => {
    if (!usedIndices.has(idx)) {
      otherText.push(line);
    }
  });

  return {
    productInfo: {
      productName,
      netWeight,
      dietaryMark,
      lines: productLines,
      unclear: !productName && !netWeight && productLines.length === 0,
    },
    ingredients: {
      rawText: ingredientsRaw,
      items: ingredientItems,
      unclear: !ingredientsRaw && ingredientItems.length === 0,
    },
    nutrition,
    allergens: {
      items: allergenItems,
      rawLines: allergenRawLines,
      unclear: allergenRawLines.length === 0 && allergenItems.length === 0,
    },
    manufacturing: {
      lines: manufacturingLines,
      fssaiOrLicense,
      unclear: manufacturingLines.length === 0 && !fssaiOrLicense,
    },
    expiry: {
      bestBeforeOrExpiry,
      mfdOrPkd,
      lines: expiryLines,
      unclear: expiryLines.length === 0 && !bestBeforeOrExpiry && !mfdOrPkd,
    },
    otherText,
  };
}
