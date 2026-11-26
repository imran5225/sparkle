import type {
  AttentionEvidenceLevel,
  FoodAssessmentLevel,
  FoodHealthAdditiveItem,
  FoodHealthAlternativeItem,
  FoodHealthAttentionItem,
  FoodHealthIngredientItem,
  FoodHealthNutritionRow,
  FoodHealthReport,
  HealthProfileOption,
  IngredientRoleCategory,
  NutritionPer100g,
  OcrExtractionResult,
  OcrNutrientKey,
  ScanResult,
} from '../types';

interface KnownAdditiveSpec {
  id: string;
  name: string;
  code: string | null;
  categoryType: string;
  patterns: RegExp[];
  purpose: string;
  safetyConsiderations: string;
  defaultEvidenceLevel: AttentionEvidenceLevel;
  attentionReason?: string;
  healthConcern?: string;
  dependsOn?: string;
  evidenceRef?: string;
}

const KNOWN_ADDITIVES: KnownAdditiveSpec[] = [
  {
    id: 'sodium-benzoate',
    name: 'Sodium Benzoate',
    code: 'E211 / INS 211',
    categoryType: 'Preservative',
    patterns: [/\bsodium\s+benzoate\b/i, /\b(?:E|INS)\s*-?\s*211\b/i],
    purpose: 'Inhibits mold, yeast, and bacteria growth in acidic foods and beverages.',
    safetyConsiderations:
      'Regulated within Acceptable Daily Intake (ADI) limits (0–20 mg/kg body weight by EFSA/JECFA). Sensitive individuals may experience mild pseudo-allergic reactions; when combined with ascorbic acid under heat/light, trace benzene formation is monitored by food authorities.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic antimicrobial preservative commonly used in acidic drinks, sauces, and condiments.',
    healthConcern: 'May trigger sensitivity reactions in susceptible individuals; excessive intake from multiple processed drinks adds up.',
    dependsOn: 'Frequency of consumption, quantity consumed, and individual sensitivity',
    evidenceRef: 'EFSA/JECFA ADI evaluation for benzoic acid and benzoates (E210–E213)',
  },
  {
    id: 'potassium-sorbate',
    name: 'Potassium Sorbate',
    code: 'E202 / INS 202',
    categoryType: 'Preservative',
    patterns: [/\bpotassium\s+sorbate\b/i, /\b(?:E|INS)\s*-?\s*202\b/i],
    purpose: 'Prevents mold and yeast spoilage to extend shelf life.',
    safetyConsiderations:
      'Widely permitted and generally well tolerated within regulatory ADI limits (EFSA 11 mg/kg bw/day); rarely causes mild skin or digestive sensitivity.',
    defaultEvidenceLevel: 'Low concern',
    attentionReason: 'Added shelf-life preservative.',
    healthConcern: 'Low risk at permitted food levels; occasional mild sensitivity reported in rare cases.',
    dependsOn: 'Quantity and individual sensitivity',
    evidenceRef: 'EFSA re-evaluation of sorbic acid and potassium sorbate (E200–E202)',
  },
  {
    id: 'sodium-nitrite',
    name: 'Sodium Nitrite',
    code: 'E250 / INS 250',
    categoryType: 'Preservative',
    patterns: [/\bsodium\s+nitrite\b/i, /\b(?:E|INS)\s*-?\s*250\b/i],
    purpose: 'Curing agent that prevents Clostridium botulinum growth and preserves cured meat color.',
    safetyConsiderations:
      'Essential for microbiological safety in cured meats, but frequent high consumption of nitrite-cured processed meats is linked to N-nitroso compound formation.',
    defaultEvidenceLevel: 'High concern',
    attentionReason: 'Curing preservative used in processed meats.',
    healthConcern: 'Frequent intake of nitrite-cured processed meats is associated with increased colorectal cancer risk.',
    dependsOn: 'Frequency of consumption and portion size',
    evidenceRef: 'IARC / WHO Monographs & EFSA evaluation on nitrites (E249–E250)',
  },
  {
    id: 'bha',
    name: 'Butylated Hydroxyanisole (BHA)',
    code: 'E320 / INS 320',
    categoryType: 'Antioxidant / Preservative',
    patterns: [/\bbutylated\s+hydroxyanisole\b/i, /\bBHA\b/, /\b(?:E|INS)\s*-?\s*320\b/i],
    purpose: 'Prevents fats and oils from going rancid during storage.',
    safetyConsiderations:
      'Permitted at low concentrations in fats/snacks, though IARC classifies BHA as possibly carcinogenic based on high-dose animal studies; regulatory reviews keep limits tight.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic antioxidant preservative used in fat-containing snacks.',
    healthConcern: 'Animal toxicology data raised long-term safety questions at high doses, so keeping overall exposure low is prudent.',
    dependsOn: 'Quantity and frequency of consumption',
    evidenceRef: 'IARC / JECFA / EFSA evaluations of BHA (E320)',
  },
  {
    id: 'bht',
    name: 'Butylated Hydroxytoluene (BHT)',
    code: 'E321 / INS 321',
    categoryType: 'Antioxidant / Preservative',
    patterns: [/\bbutylated\s+hydroxytoluene\b/i, /\bBHT\b/, /\b(?:E|INS)\s*-?\s*321\b/i],
    purpose: 'Antioxidant preservative that slows oxidation of fats and oils.',
    safetyConsiderations:
      'Permitted at strictly capped levels (EFSA ADI 0.25 mg/kg bw/day). Evidence in humans is limited, though reducing unnecessary synthetic antioxidants from ultra-processed foods is generally preferred.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic fat-preserving antioxidant.',
    healthConcern: 'Narrower ADI margin than natural tocopherols; cumulative intake across fried snacks adds up.',
    dependsOn: 'Quantity and frequency of consumption',
    evidenceRef: 'EFSA scientific opinion on BHT (E321)',
  },
  {
    id: 'tbhq',
    name: 'TBHQ (Tertiary Butylhydroquinone)',
    code: 'E319 / INS 319',
    categoryType: 'Antioxidant / Preservative',
    patterns: [/\bTBHQ\b/i, /\btertiary\s+butylhydroquinone\b/i, /\b(?:E|INS)\s*-?\s*319\b/i],
    purpose: 'Prevents oxidation and rancidity in frying oils and savory snacks.',
    safetyConsiderations:
      'Permitted up to strict maximum limits (EFSA ADI 0.7 mg/kg bw/day); generally safe within limits, though frequent intake typically indicates fried ultra-processed snacks.',
    defaultEvidenceLevel: 'Low concern',
    attentionReason: 'Synthetic oil antioxidant.',
    healthConcern: 'Low direct risk at regulated levels, though often paired with high-fat fried foods.',
    dependsOn: 'Quantity and frequency of consumption',
    evidenceRef: 'EFSA / JECFA evaluation of TBHQ (E319)',
  },
  {
    id: 'calcium-propionate',
    name: 'Calcium Propionate',
    code: 'E282 / INS 282',
    categoryType: 'Preservative',
    patterns: [/\bcalcium\s+propionate\b/i, /\b(?:E|INS)\s*-?\s*282\b/i],
    purpose: 'Inhibits mold and rope bacteria in packaged bread and baked goods.',
    safetyConsiderations:
      'Considered low toxicity at normal dietary levels; isolated studies have explored mild behavioral or digestive sensitivity in susceptible people.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'sulfites',
    name: 'Sulphites / Sulphur Dioxide',
    code: 'E220–E228 / INS 220–228',
    categoryType: 'Preservative',
    patterns: [/\bsulph?ites?\b/i, /\bsulph?ur\s+dioxide\b/i, /\bsodium\s+metabisulph?ite\b/i, /\b(?:E|INS)\s*-?\s*22[0-8]\b/i],
    purpose: 'Preserves color and prevents browning and microbial spoilage.',
    safetyConsiderations:
      'Safe for most people within ADI limits, but a regulated allergen because it can trigger bronchospasm or asthma symptoms in sulfite-sensitive individuals.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Known respiratory and allergen trigger for sensitive individuals.',
    healthConcern: 'Can provoke wheezing or asthma flare-ups in sulfite-sensitive people.',
    dependsOn: 'Individual sensitivity and quantity consumed',
    evidenceRef: 'Codex / FDA / EFSA sulfite allergen labeling standards',
  },
  {
    id: 'tartrazine',
    name: 'Tartrazine (Yellow 5)',
    code: 'E102 / INS 102',
    categoryType: 'Artificial Color',
    patterns: [/\btartrazine\b/i, /\byellow\s*#?\s*5\b/i, /\bFD&C\s*Yellow\s*5\b/i, /\b(?:E|INS)\s*-?\s*102\b/i],
    purpose: 'Adds bright yellow synthetic coloring for visual appeal.',
    safetyConsiderations:
      'Permitted within ADI limits, though EU rules require a warning that it may have an adverse effect on activity and attention in some children, and rare hypersensitivity occurs.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic azo food dye with no nutritional benefit.',
    healthConcern: 'Linked in limited clinical trials to sensitivity reactions and behavioral restlessness in sensitive children.',
    dependsOn: 'Frequency of consumption, quantity, and individual sensitivity',
    evidenceRef: 'Southampton study & EU Regulation 1333/2008 / EFSA E102 review',
  },
  {
    id: 'sunset-yellow',
    name: 'Sunset Yellow FCF (Yellow 6)',
    code: 'E110 / INS 110',
    categoryType: 'Artificial Color',
    patterns: [/\bsunset\s+yellow\b/i, /\byellow\s*#?\s*6\b/i, /\b(?:E|INS)\s*-?\s*110\b/i],
    purpose: 'Provides orange-yellow synthetic coloring.',
    safetyConsiderations:
      'Regulated within ADI limits (4 mg/kg bw/day); EU warning applies regarding possible effects on activity and attention in some children.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic azo colorant.',
    healthConcern: 'Potential hyperactivity sensitivity in some children and rare allergic-type reactions.',
    dependsOn: 'Frequency of consumption and individual sensitivity',
    evidenceRef: 'EFSA / EU food color safety evaluation (E110)',
  },
  {
    id: 'allura-red',
    name: 'Allura Red AC (Red 40)',
    code: 'E129 / INS 129',
    categoryType: 'Artificial Color',
    patterns: [/\ballura\s+red\b/i, /\bred\s*#?\s*40\b/i, /\b(?:E|INS)\s*-?\s*129\b/i],
    purpose: 'Adds red synthetic coloring.',
    safetyConsiderations:
      'Permitted within ADI limits; carries EU warning on children’s activity/attention in foods where used.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Synthetic food dye.',
    healthConcern: 'May contribute to sensitivity or attention effects in susceptible children.',
    dependsOn: 'Frequency of consumption and individual sensitivity',
    evidenceRef: 'EFSA & FDA color additive reviews (E129)',
  },
  {
    id: 'brilliant-blue',
    name: 'Brilliant Blue FCF (Blue 1)',
    code: 'E133 / INS 133',
    categoryType: 'Artificial Color',
    patterns: [/\bbrilliant\s+blue\b/i, /\bblue\s*#?\s*1\b/i, /\b(?:E|INS)\s*-?\s*133\b/i],
    purpose: 'Adds synthetic blue or green coloring.',
    safetyConsiderations: 'Poorly absorbed in the gut and considered low concern within ADI limits.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'caramel-color',
    name: 'Caramel Colour',
    code: 'E150a–d / INS 150',
    categoryType: 'Color',
    patterns: [/\bcaramel\s+colou?r\b/i, /\b(?:E|INS)\s*-?\s*150[a-d]?\b/i],
    purpose: 'Adds brown coloring in colas, sauces, and baked goods.',
    safetyConsiderations:
      'Generally safe within ADI limits; Class III/IV caramel colors (E150c/d) can contain trace 4-MEI, which regulators monitor with strict limits.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'aspartame',
    name: 'Aspartame',
    code: 'E951 / INS 951',
    categoryType: 'Artificial Sweetener',
    patterns: [/\baspartame\b/i, /\b(?:E|INS)\s*-?\s*951\b/i],
    purpose: 'Provides intense sweetness without sugar calories.',
    safetyConsiderations:
      'Safe for most adults within the ADI (40 mg/kg bw/day), except people with phenylketonuria (PKU) must avoid it because it contains phenylalanine. WHO advises against relying on non-sugar sweeteners for long-term weight control.',
    defaultEvidenceLevel: 'Moderate concern',
    attentionReason: 'Non-sugar artificial sweetener containing phenylalanine.',
    healthConcern: 'Unsafe for individuals with PKU; long-term metabolic benefit for weight control is not established.',
    dependsOn: 'Individual medical condition (PKU), quantity, and frequency',
    evidenceRef: 'WHO 2023 non-sugar sweetener guideline & JECFA/EFSA E951 review',
  },
  {
    id: 'acesulfame-k',
    name: 'Acesulfame Potassium (Ace-K)',
    code: 'E950 / INS 950',
    categoryType: 'Artificial Sweetener',
    patterns: [/\bacesulfame\b/i, /\bace[\-\s]*k\b/i, /\b(?:E|INS)\s*-?\s*950\b/i],
    purpose: 'Zero-calorie high-intensity sweetener often blended with other sweeteners.',
    safetyConsiderations:
      'Approved within ADI limits (9–15 mg/kg bw/day). Like other non-sugar sweeteners, WHO notes limited evidence for long-term weight management benefits.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'sucralose',
    name: 'Sucralose',
    code: 'E955 / INS 955',
    categoryType: 'Artificial Sweetener',
    patterns: [/\bsucralose\b/i, /\b(?:E|INS)\s*-?\s*955\b/i],
    purpose: 'High-intensity artificial sweetener derived from sugar.',
    safetyConsiderations:
      'Generally well tolerated within ADI limits (15 mg/kg bw/day); high-heat baking degradation and gut microbiome effects are still being studied with mixed evidence.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'msg',
    name: 'Monosodium Glutamate (MSG)',
    code: 'E621 / INS 621',
    categoryType: 'Flavor Enhancer',
    patterns: [/\bmonosodium\s+glutamate\b/i, /\bMSG\b/, /\b(?:E|INS)\s*-?\s*621\b/i],
    purpose: 'Enhances savory umami flavor in soups, noodles, and seasoned snacks.',
    safetyConsiderations:
      'Recognized as safe at typical culinary levels by JECFA/FDA/EFSA; a small subset of people report temporary mild sensitivity (headache or flushing) after large unbuffered doses, and it contributes to total sodium intake.',
    defaultEvidenceLevel: 'Low concern',
    attentionReason: 'Umami flavor enhancer contributing sodium and intense palatability.',
    healthConcern: 'Safe for most people at culinary amounts; may cause mild transient sensitivity in rare cases and increases snack palatability.',
    dependsOn: 'Quantity, individual sensitivity, and total sodium intake',
    evidenceRef: 'EFSA 2017 glutamate re-evaluation & FDA GRAS assessment',
  },
  {
    id: 'disodium-guanylate-inosinate',
    name: 'Flavour Enhancers (Disodium Guanylate / Inosinate)',
    code: 'E627 / E631 / INS 627 / 631',
    categoryType: 'Flavor Enhancer',
    patterns: [/\bdisodium\s+(?:5['’]?-?)?(?:guanylate|inosinate|ribonucleotides)\b/i, /\b(?:E|INS)\s*-?\s*(?:627|631|635)\b/i],
    purpose: 'Amplifies savory taste alongside glutamates.',
    safetyConsiderations:
      'Generally safe for most consumers; metabolized to purines, so individuals managing gout or uric acid levels sometimes moderate high intake.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'soy-lecithin',
    name: 'Soy Lecithin / Lecithins',
    code: 'E322 / INS 322',
    categoryType: 'Emulsifier',
    patterns: [/\blecithin\b/i, /\b(?:E|INS)\s*-?\s*322(?:\([ivx]+\))?\b/i],
    purpose: 'Blends oil and water smoothly and improves chocolate/biscuit texture.',
    safetyConsiderations:
      'Well-established safe emulsifier derived commonly from soy or sunflower. Mainly relevant for people with severe soy allergies when derived from soy.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'mono-diglycerides',
    name: 'Mono- and Diglycerides of Fatty Acids',
    code: 'E471 / INS 471',
    categoryType: 'Emulsifier',
    patterns: [/\bmono[\-\s]*and[\-\s]*diglycerides\b/i, /\b(?:E|INS)\s*-?\s*471\b/i],
    purpose: 'Emulsifier that softens baked goods and prevents fat separation.',
    safetyConsiderations:
      'EFSA concluded no safety concern at reported uses, though it is a hallmark of ultra-processed formulations and can be plant- or animal-derived (relevant for vegans if source is unspecified).',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'pgpr',
    name: 'PGPR (Polyglycerol Polyricinoleate)',
    code: 'E476 / INS 476',
    categoryType: 'Emulsifier',
    patterns: [/\bPGPR\b/, /\bpolyglycerol\s+polyricinoleate\b/i, /\b(?:E|INS)\s*-?\s*476\b/i],
    purpose: 'Reduces viscosity of melted chocolate for smooth coating.',
    safetyConsiderations: 'Evaluated as safe within regulatory ADI limits (EFSA 25 mg/kg bw/day).',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'xanthan-guar',
    name: 'Xanthan Gum / Guar Gum (Stabilizers)',
    code: 'E415 / E412 / INS 415 / 412',
    categoryType: 'Stabilizer / Thickener',
    patterns: [/\bxanthan\s+gum\b/i, /\bguar\s+gum\b/i, /\bcarrageenan\b/i, /\b(?:E|INS)\s*-?\s*(?:415|412|407|466)\b/i],
    purpose: 'Thickens and stabilizes sauces, dressings, dairy, and gluten-free items.',
    safetyConsiderations:
      'Fermentable dietary gums generally recognized as safe; very large amounts may cause mild bloating or gas in sensitive digestion.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'raising-agents',
    name: 'Raising Agents (Sodium / Ammonium Bicarbonate)',
    code: 'INS 500 / INS 503',
    categoryType: 'Raising Agent',
    patterns: [
      /\braising\s+agents?\b/i,
      /\bsodium\s+(?:bi)?carbonate\b/i,
      /\bammonium\s+(?:bi)?carbonate\b/i,
      /\b(?:E|INS)\s*-?\s*(?:500|503)(?:\([ivx]+\))?\b/i,
    ],
    purpose: 'Releases leavening gas during baking to create crisp or airy texture.',
    safetyConsiderations:
      'Standard baking ingredients safe at food levels; sodium bicarbonate contributes slightly to total sodium.',
    defaultEvidenceLevel: 'Low concern',
  },
  {
    id: 'citric-acid',
    name: 'Citric Acid / Acidity Regulator',
    code: 'E330 / INS 330',
    categoryType: 'Acidity Regulator',
    patterns: [/\bcitric\s+acid\b/i, /\bacidity\s+regulator\b/i, /\b(?:E|INS)\s*-?\s*330\b/i],
    purpose: 'Balances tartness, adjusts pH, and supports freshness.',
    safetyConsiderations:
      'Common food acid naturally occurring in citrus fruits; safe in food quantities, though frequent acidic drinks can affect tooth enamel.',
    defaultEvidenceLevel: 'Low concern',
  },
];

function extractNumericValue(val: string | null | undefined): number | null {
  if (!val) return null;
  const m = val.replace(/,/g, '.').match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function classifyIngredient(item: string): FoodHealthIngredientItem {
  const lower = item.toLowerCase();

  // Check if printed parenthetical role exists
  let purposeSource: FoodHealthIngredientItem['purpose_source'] = 'Inferred food-science role';
  let purpose = 'Base food ingredient providing structure, flavor, or nutrition.';
  let category: IngredientRoleCategory = 'Major ingredient';

  if (/\b(?:preservative|emulsifier|stabilizer|thickener|acidity\s+regulator|raising\s+agent|anti[\-\s]?caking|flavour\s+enhancer|flavor\s+enhancer|antioxidant|sweetener|colou?r)\b/i.test(item)) {
    purposeSource = 'Printed on label';
    category = 'Additive';
  }

  const matchedAdditive = KNOWN_ADDITIVES.find((a) => a.patterns.some((p) => p.test(item)));
  if (matchedAdditive) {
    category = 'Additive';
    purpose = matchedAdditive.purpose;
  } else if (/\b(?:INS|E)\s*-?\s*[0-9]{3,4}/i.test(item)) {
    category = 'Additive';
    purpose = 'Regulated food additive (exact technical role inferred from code if unspecified).';
  } else if (
    /\b(?:salt|iodised\s+salt|iodized\s+salt|spices|condiments|seasoning|flavour|flavor|baking\s+powder|yeast|maltodextrin|starch|modified\s+starch|water|invert\s+syrup|liquid\s+glucose|dextrose)\b/i.test(
      lower
    )
  ) {
    category = 'Processing ingredient';
    if (/\bsalt\b/i.test(lower)) purpose = 'Adds savory taste, preserves moisture, and seasons the product.';
    else if (/\bmaltodextrin|liquid\s+glucose|dextrose|invert\b/i.test(lower)) {
      purpose = 'Processed carbohydrate/sweetener used for texture, browning, or sweetness.';
    } else if (/\bstarch\b/i.test(lower)) {
      purpose = 'Provides thickness, binding, or crisp texture.';
    } else if (/\bflavour|flavor|spice|seasoning\b/i.test(lower)) {
      purpose = 'Adds aroma and characteristic taste.';
    } else if (/\bwater\b/i.test(lower)) {
      purpose = 'Hydrates dry ingredients and controls consistency.';
    } else {
      purpose = 'Supports texture, leavening, or flavor balance during manufacturing.';
    }
  } else if (/\b(?:wheat\s+flour|maida|refined\s+wheat|whole\s+wheat|oats|rice|corn|potato|milk|sugar|palm\s+oil|vegetable\s+oil|cocoa|nuts|peanut|almond|soy)\b/i.test(lower)) {
    category = 'Major ingredient';
    if (/\bwheat|maida|oat|rice|corn|potato\b/i.test(lower)) {
      purpose = 'Primary carbohydrate and structural flour/grain base.';
    } else if (/\bsugar\b/i.test(lower)) {
      purpose = 'Provides sweetness, browning, and bulk.';
    } else if (/\boil|fat|butter|ghee\b/i.test(lower)) {
      purpose = 'Provides richness, mouthfeel, and cooking/baking medium.';
    } else if (/\bmilk|whey|casein|milk\s+solids\b/i.test(lower)) {
      purpose = 'Contributes dairy protein, creaminess, and flavor.';
    } else if (/\bcocoa\b/i.test(lower)) {
      purpose = 'Provides chocolate flavor and color.';
    }
  }

  return {
    name: item,
    purpose,
    purpose_source: purposeSource,
    category,
  };
}

function detectAdditives(ingredientItems: string[], rawText: string): FoodHealthAdditiveItem[] {
  const found = new Map<string, FoodHealthAdditiveItem>();
  const sources = ingredientItems.length > 0 ? ingredientItems : rawText.split(/[,;\n]/).map((s) => s.trim()).filter(Boolean);

  for (const chunk of sources) {
    for (const spec of KNOWN_ADDITIVES) {
      if (!spec.patterns.some((p) => p.test(chunk))) continue;
      if (found.has(spec.id)) continue;

      const qtyMatch = chunk.match(/\b([0-9]+(?:\.[0-9]+)?\s*(?:%|mg|g|mcg|ppm))\b/i);
      found.set(spec.id, {
        name: spec.name,
        code: spec.code,
        category_type: spec.categoryType,
        purpose: spec.purpose,
        quantity_disclosed: Boolean(qtyMatch),
        disclosed_amount: qtyMatch ? qtyMatch[1] : null,
        safety_considerations: spec.safetyConsiderations,
      });
    }

    // Catch uncatalogued INS / E codes explicitly printed
    const codeRegex = /\b((?:INS|E)\s*-?\s*[0-9]{3,4}[a-z]?(?:\([ivx]+\))?)\b/gi;
    let m: RegExpExecArray | null;
    while ((m = codeRegex.exec(chunk)) !== null) {
      const codeStr = m[1].toUpperCase().replace(/\s+/g, ' ').trim();
      const alreadyMatched = Array.from(found.values()).some(
        (v) => v.code && v.code.toUpperCase().includes(codeStr.replace(/^(INS|E)\s*-?\s*/, ''))
      );
      if (!alreadyMatched && !found.has(`code-${codeStr}`)) {
        const qtyMatch = chunk.match(/\b([0-9]+(?:\.[0-9]+)?\s*(?:%|mg|g|mcg|ppm))\b/i);
        found.set(`code-${codeStr}`, {
          name: chunk.length <= 60 ? chunk : `Additive ${codeStr}`,
          code: codeStr,
          category_type: 'Food Additive',
          purpose: 'Used for texture, stability, acidity, or preservation (exact role depends on product class).',
          quantity_disclosed: Boolean(qtyMatch),
          disclosed_amount: qtyMatch ? qtyMatch[1] : null,
          safety_considerations:
            'Permitted under food safety standards; exact impact depends on total intake and individual sensitivity.',
        });
      }
    }
  }

  return Array.from(found.values());
}

const REPORT_NUTRIENT_MAP: Array<{
  ocrKey: OcrNutrientKey;
  nutrient: FoodHealthNutritionRow['nutrient'];
}> = [
  { ocrKey: 'energy', nutrient: 'Energy' },
  { ocrKey: 'total_fat', nutrient: 'Total Fat' },
  { ocrKey: 'saturated_fat', nutrient: 'Saturated Fat' },
  { ocrKey: 'trans_fat', nutrient: 'Trans Fat' },
  { ocrKey: 'carbs', nutrient: 'Carbohydrates' },
  { ocrKey: 'total_sugar', nutrient: 'Total Sugar' },
  { ocrKey: 'added_sugar', nutrient: 'Added Sugar' },
  { ocrKey: 'protein', nutrient: 'Protein' },
  { ocrKey: 'sodium', nutrient: 'Sodium' },
  { ocrKey: 'fiber', nutrient: 'Dietary Fibre' },
];

export function buildOfflineFoodHealthReport(
  ocr: OcrExtractionResult,
  profiles: HealthProfileOption[] = ['None']
): FoodHealthReport {
  const { sections } = ocr;
  const ingredientItems = sections.ingredients.items;
  const ingredients = ingredientItems.map(classifyIngredient);
  const additives = detectAdditives(ingredientItems, ocr.rawText);

  const lowConfidence = ocr.hasText && ocr.confidence > 0 && ocr.confidence < 65;

  const nutritionRows: FoodHealthNutritionRow[] = REPORT_NUTRIENT_MAP.map(({ ocrKey, nutrient }) => {
    const match = sections.nutrition.rows.find((r) => r.key === ocrKey);
    const hasValue = Boolean(match && (match.per100g || match.perServing || match.percentDv));
    const n100 = extractNumericValue(match?.per100g);
    const nServ = extractNumericValue(match?.perServing);
    const isGramRow = nutrient !== 'Energy' && nutrient !== 'Sodium';
    const implausible100 =
      n100 !== null && ((isGramRow && n100 > 100) || (nutrient === 'Energy' && n100 > 950));
    const implausibleServ =
      nServ !== null && ((isGramRow && nServ > 150) || (nutrient === 'Energy' && nServ > 1500));
    return {
      nutrient,
      per_100g: match?.per100g ?? null,
      per_serving: match?.perServing ?? null,
      per_package: null,
      percent_dv: match?.percentDv ?? null,
      uncertain: Boolean(hasValue && (lowConfidence || match?.unclear || implausible100 || implausibleServ)),
    };
  });

  const hasPer100g = nutritionRows.some((r) => Boolean(r.per_100g));
  const hasPerServing = nutritionRows.some((r) => Boolean(r.per_serving));
  const primaryBasis: FoodHealthReport['nutrition_section']['primary_basis'] =
    hasPer100g && hasPerServing
      ? 'Mixed / see columns'
      : hasPer100g
      ? 'Per 100 g'
      : hasPerServing
      ? 'Per serving'
      : 'Not Disclosed';

  // Read observed nutrition values cleanly (using per_100g primarily, falling back to per_serving only with explicit basis)
  const getVal = (name: FoodHealthNutritionRow['nutrient']) => {
    const row = nutritionRows.find((r) => r.nutrient === name);
    const num100 = extractNumericValue(row?.per_100g);
    if (num100 !== null) {
      return {
        value: num100,
        basis: 'per 100 g' as const,
        display: row?.per_100g ?? '',
        uncertain: Boolean(row?.uncertain),
      };
    }
    const numServ = extractNumericValue(row?.per_serving);
    if (numServ !== null) {
      return {
        value: numServ,
        basis: 'per serving' as const,
        display: row?.per_serving ?? '',
        uncertain: Boolean(row?.uncertain),
      };
    }
    return null;
  };

  const totalSugar = getVal('Total Sugar');
  const addedSugar = getVal('Added Sugar');
  const sodium = getVal('Sodium');
  const satFat = getVal('Saturated Fat');
  const transFat = getVal('Trans Fat');
  const fiber = getVal('Dietary Fibre');
  const protein = getVal('Protein');

  const combinedIngText = `${ingredientItems.join(' ')} ${ocr.rawText}`.toLowerCase();
  const attentionItems: FoodHealthAttentionItem[] = [];
  const nutritionalObservations: string[] = [];
  const ingredientConcerns: string[] = [];
  const positiveAspects: string[] = [];
  const uncertainWarnings: string[] = [];

  if (!ocr.hasText) {
    uncertainWarnings.push('OCR did not detect readable text from this image. Please try rotating, cropping, or retaking the photo.');
  } else if (lowConfidence) {
    uncertainWarnings.push(
      `OCR confidence is moderate/low (${ocr.confidence}%). Please double-check decimal numbers and ingredient codes via "View Extracted Text".`
    );
  }
  const uncertainNutrients = nutritionRows.filter((r) => r.uncertain).map((r) => r.nutrient);
  if (uncertainNutrients.length > 0) {
    uncertainWarnings.push(
      `Some nutrition figures (${uncertainNutrients.join(', ')}) may have missed a decimal point or unit in OCR (e.g., "21.4 g" read as "214 g"). Verify them via "View Extracted Text".`
    );
  }
  if (sections.ingredients.unclear) {
    uncertainWarnings.push('Ingredients list was not clearly detected in OCR text.');
  }
  if (!hasPer100g && !hasPerServing) {
    uncertainWarnings.push('Nutrition table values could not be reliably extracted from OCR text.');
  }

  // Sugar check (prefer per-100g reading if available so per-serving doesn't mask high 100g sugar)
  const sugarCheck =
    addedSugar?.basis === 'per 100 g'
      ? addedSugar
      : totalSugar?.basis === 'per 100 g'
      ? totalSugar
      : addedSugar ?? totalSugar;
  const sugarLabel = sugarCheck === addedSugar ? 'Added Sugar' : 'Total Sugar';
  const hasAddedSugarIngredient = /\b(?:sugar|invert\s+syrup|liquid\s+glucose|glucose\s+syrup|fructose|corn\s+syrup|jaggery|dextrose|maltodextrin)\b/i.test(
    combinedIngText
  );
  if (sugarCheck && ((sugarCheck.basis === 'per 100 g' && sugarCheck.value >= 15) || (sugarCheck.basis === 'per serving' && sugarCheck.value >= 10))) {
    const isVeryHigh =
      (sugarCheck.basis === 'per 100 g' && sugarCheck.value >= 22.5) ||
      (sugarCheck.basis === 'per serving' && sugarCheck.value >= 15);
    nutritionalObservations.push(
      `High ${sugarLabel.toLowerCase()} detected (${sugarCheck.display} ${sugarCheck.basis}).`
    );
    attentionItems.push({
      ingredient: `${sugarLabel} (${sugarCheck.display})`,
      why_attention: `Contains ${sugarCheck.display} ${sugarCheck.basis}, which contributes substantially to daily free-sugar intake.`,
      depends_on: 'Quantity and frequency of consumption',
      possible_health_concern:
        'Frequent high free-sugar intake is associated with blood glucose spikes, dental caries, and higher cardiometabolic risk.',
      evidence_level: isVeryHigh || profiles.includes('Diabetic') ? 'High concern' : 'Moderate concern',
      evidence_reference: 'WHO guideline recommends limiting free sugars to under 10% (ideally <5%) of daily energy.',
    });
  } else if (hasAddedSugarIngredient) {
    ingredientConcerns.push('Contains added sugar / caloric sweetener ingredient(s).');
    if (!sugarCheck) {
      attentionItems.push({
        ingredient: 'Added Sugars / Syrups',
        why_attention: 'Listed in ingredients, while exact sugar amount was not clearly read from the nutrition panel.',
        depends_on: 'Quantity consumed and nutrition table disclosure',
        possible_health_concern: 'Free sugars raise glycemic load depending on portion size.',
        evidence_level: profiles.includes('Diabetic') ? 'Moderate concern' : 'Insufficient information',
        evidence_reference: 'WHO free sugars guidance; check exact grams on package.',
      });
    }
  } else if (sugarCheck && sugarCheck.basis === 'per 100 g' && sugarCheck.value <= 5) {
    positiveAspects.push(`Low sugar content (${sugarCheck.display} per 100 g).`);
  }

  // Sodium check
  if (sodium && ((sodium.basis === 'per 100 g' && sodium.value >= 400) || (sodium.basis === 'per serving' && sodium.value >= 250))) {
    const isHigh =
      (sodium.basis === 'per 100 g' && sodium.value >= 600) ||
      (sodium.basis === 'per serving' && sodium.value >= 400);
    nutritionalObservations.push(`Elevated sodium level (${sodium.display} ${sodium.basis}).`);
    attentionItems.push({
      ingredient: `Sodium (${sodium.display})`,
      why_attention: `Contains ${sodium.display} ${sodium.basis}, which can rapidly add toward the recommended daily sodium limit.`,
      depends_on: 'Quantity and frequency of consumption',
      possible_health_concern: 'Habitually high sodium intake can contribute to elevated blood pressure and cardiovascular strain.',
      evidence_level: isHigh || profiles.includes('High BP') ? 'High concern' : 'Moderate concern',
      evidence_reference: 'WHO adult sodium intake recommendation (<2,000 mg sodium / day).',
    });
  } else if (sodium) {
    nutritionalObservations.push(`Sodium detected at ${sodium.display} ${sodium.basis}.`);
  }

  // Saturated fat / Trans fat / Palm oil
  if (transFat && transFat.value > 0.2) {
    nutritionalObservations.push(`Trans fat detected (${transFat.display} ${transFat.basis}).`);
    attentionItems.push({
      ingredient: `Trans Fat (${transFat.display})`,
      why_attention: `Non-zero trans fat (${transFat.display} ${transFat.basis}) detected on the nutrition panel.`,
      depends_on: 'Frequency and cumulative intake',
      possible_health_concern: 'Industrial trans fats raise LDL cholesterol and lower HDL cholesterol.',
      evidence_level: 'High concern',
      evidence_reference: 'WHO REPLACE framework (<1% of daily energy from trans fats).',
    });
  }

  if (satFat && ((satFat.basis === 'per 100 g' && satFat.value >= 5) || (satFat.basis === 'per serving' && satFat.value >= 3))) {
    nutritionalObservations.push(`Notable saturated fat (${satFat.display} ${satFat.basis}).`);
    attentionItems.push({
      ingredient: `Saturated Fat (${satFat.display})`,
      why_attention: `Contains ${satFat.display} ${satFat.basis} saturated fat.`,
      depends_on: 'Quantity and overall dietary fat balance',
      possible_health_concern: 'Excess saturated fat intake can elevate LDL ("bad") cholesterol over time.',
      evidence_level: satFat.value >= 10 ? 'High concern' : 'Moderate concern',
      evidence_reference: 'WHO / AHA saturated fat guidance (<10% of total energy).',
    });
  }

  if (/\bpalm(?:olein)?\s+oil\b|\brefined\s+palm\b/i.test(combinedIngText)) {
    ingredientConcerns.push('Contains palm / palmolein oil (higher in saturated fat compared to unsaturated liquid oils).');
    if (!satFat) {
      attentionItems.push({
        ingredient: 'Palm Oil / Palmolein',
        why_attention: 'Refined palm oil is relatively high in saturated fatty acids (~45–50%).',
        depends_on: 'Quantity and frequency of consumption',
        possible_health_concern: 'Frequent intake may raise saturated fat intake and LDL cholesterol.',
        evidence_level: 'Moderate concern',
        evidence_reference: 'Dietary saturated fat meta-analyses (WHO / AHA).',
      });
    }
  }

  if (/\b(?:refined\s+wheat\s+flour|maida)\b/i.test(combinedIngText)) {
    ingredientConcerns.push('Uses refined wheat flour (maida) as a grain base, which has lower fiber than whole grains.');
    attentionItems.push({
      ingredient: 'Refined Wheat Flour (Maida)',
      why_attention: 'Refined flour is stripped of bran and natural dietary fiber.',
      depends_on: 'Quantity, frequency, and meal context',
      possible_health_concern: 'Digests rapidly and may cause quicker post-meal blood sugar rises when eaten alone.',
      evidence_level: profiles.includes('Diabetic') ? 'Moderate concern' : 'Low concern',
      evidence_reference: 'Whole-grain vs refined-grain glycemic & dietary fiber evidence.',
    });
  }

  // Add notable additives to attention table
  for (const spec of KNOWN_ADDITIVES) {
    if (
      spec.attentionReason &&
      additives.some((a) => a.name === spec.name)
    ) {
      attentionItems.push({
        ingredient: spec.code ? `${spec.name} (${spec.code})` : spec.name,
        why_attention: spec.attentionReason,
        depends_on: spec.dependsOn || 'Quantity, frequency, and individual sensitivity',
        possible_health_concern: spec.healthConcern || spec.safetyConsiderations,
        evidence_level: spec.defaultEvidenceLevel,
        evidence_reference: spec.evidenceRef || 'EFSA / JECFA additive safety review',
      });
    }
  }

  // Positive aspects
  if (fiber && ((fiber.basis === 'per 100 g' && fiber.value >= 3) || (fiber.basis === 'per serving' && fiber.value >= 2))) {
    positiveAspects.push(`Provides dietary fiber (${fiber.display} ${fiber.basis}).`);
  }
  if (protein && ((protein.basis === 'per 100 g' && protein.value >= 8) || (protein.basis === 'per serving' && protein.value >= 5))) {
    positiveAspects.push(`Useful protein source (${protein.display} ${protein.basis}).`);
  }
  if (/\bwhole\s+wheat|whole\s+grain|oats|ragi|millet|almonds|walnuts\b/i.test(combinedIngText)) {
    positiveAspects.push('Contains minimally refined whole grains, millets, or nuts.');
  }
  if (additives.length === 0 && ingredientItems.length > 0 && ingredientItems.length <= 5) {
    positiveAspects.push('Short ingredient list with no common synthetic preservatives identified in OCR text.');
  }

  if (nutritionalObservations.length === 0) {
    nutritionalObservations.push(
      hasPer100g || hasPerServing
        ? 'Partial nutrition facts extracted from OCR; check individual rows below for disclosed values.'
        : 'Nutrition numbers could not be reliably extracted from the photo.'
    );
  }
  if (positiveAspects.length === 0) {
    positiveAspects.push('OCR text was captured cleanly so you can inspect ingredients and values directly.');
  }

  // 3-tier qualitative assessment (NO arbitrary single numeric score)
  const highCount = attentionItems.filter((i) => i.evidence_level === 'High concern').length;
  const modCount = attentionItems.filter((i) => i.evidence_level === 'Moderate concern').length;
  let assessment: FoodAssessmentLevel = 'Good everyday option';
  if (highCount >= 1 || modCount >= 3 || ingredientConcerns.length >= 3) {
    assessment = 'Consider a healthier alternative';
  } else if (modCount >= 1 || ingredientConcerns.length >= 1 || additives.length > 0) {
    assessment = 'Better consumed occasionally';
  }

  // Better Alternatives tailored to observed concerns
  const alternatives: FoodHealthAlternativeItem[] = [];
  const isSaltySnack = Boolean(sodium && sodium.value >= 350) || /\bchips|namkeen|noodles|crisp|bhujia|soup|sauce\b/i.test(combinedIngText);
  const isSweetOrBakery = Boolean(sugarCheck && sugarCheck.value >= 10) || /\bbiscuit|cookie|cake|chocolate|bar|wafer|cereal\b/i.test(combinedIngText);

  if (isSaltySnack) {
    alternatives.push({
      name: 'Plain Roasted Makhana, Unsalted Peanuts, or Roasted Chickpeas (Chana)',
      why_better: 'Delivers crunch and protein/fiber with dramatically lower sodium and no synthetic flavor enhancers or palmolein.',
      concern_addressed: 'High sodium, frying oils, and flavor enhancers',
      what_to_check: 'Check the label for "unsalted" or "<150 mg sodium per 100 g" and avoid added seasoning premixes.',
      replacement_type: 'Alternative snack option',
    });
    alternatives.push({
      name: 'Baked Whole-Grain / Millet Crackers with Simple Oil',
      why_better: 'Provides whole-grain fiber with fewer additives and typically lower saturated fat than fried snacks.',
      concern_addressed: 'Refined starch and saturated fat',
      what_to_check: 'Look for 100% whole grain as the first ingredient, sodium <300 mg/100 g, and sunflower/groundnut oil instead of palm oil.',
      replacement_type: 'Direct replacement',
    });
  } else if (isSweetOrBakery) {
    alternatives.push({
      name: 'Oat & Nut Whole-Grain Biscuits (Low Sugar) or Unsweetened Roasted Oats',
      why_better: 'Substantially lower added sugar and higher dietary fiber, helping avoid rapid blood sugar spikes.',
      concern_addressed: 'High added sugar, refined flour (maida), and palm oil',
      what_to_check: 'Verify total sugar <5–8 g per 100 g, first ingredient is whole wheat/oats (not maida or sugar), and check serving size.',
      replacement_type: 'Direct replacement',
    });
    alternatives.push({
      name: 'Fresh Fruit with Plain Curd/Yogurt or a Small Handful of Mixed Nuts',
      why_better: 'Naturally sweet with intact fiber, protein, and micronutrients without artificial colors or refined syrups.',
      concern_addressed: 'Added sugars and ultra-processed additives',
      what_to_check: 'Choose plain unsweetened yogurt and raw/dry-roasted nuts rather than honey-glazed or salted packs.',
      replacement_type: 'Alternative snack option',
    });
  } else {
    alternatives.push({
      name: 'Minimally Processed Whole-Food Version (Short Ingredient List)',
      why_better: 'Prioritizes intact whole ingredients without unnecessary added sugars, excess sodium, or synthetic colorants.',
      concern_addressed: 'Overall processing and additive load',
      what_to_check: 'Compare Per 100 g sugar, sodium, and saturated fat rather than relying on "natural" or "sugar-free" front claims.',
      replacement_type: 'Direct replacement',
    });
  }

  return {
    source: 'offline_ocr_only',
    overall_assessment: {
      product_name: sections.productInfo.productName,
      assessment,
      nutritional_observations: nutritionalObservations,
      ingredient_concerns: ingredientConcerns,
      positive_aspects: positiveAspects,
      uncertain_ocr_warnings: uncertainWarnings,
    },
    ingredients_section: {
      ingredients,
      preservatives_and_additives: additives,
      absence_note:
        'Only ingredients and additives legible on the scanned label are listed. Absence from this list does not confirm a product is additive-free unless explicitly verified on the physical pack.',
    },
    nutrition_section: {
      serving_size: sections.nutrition.servingSize,
      servings_per_pack: sections.nutrition.servingsPerPack,
      primary_basis: primaryBasis,
      rows: nutritionRows,
      uncertainty_note: lowConfidence
        ? 'Some extracted digits may be approximate due to image clarity. Expand "View Extracted Text" to inspect raw OCR output.'
        : null,
    },
    attention_section: {
      items: attentionItems,
      all_clear_note:
        attentionItems.length === 0
          ? 'No major nutrient or additive concerns were identified from the readable OCR text.'
          : null,
    },
    alternatives_section: {
      items: alternatives,
    },
    allergens_detected: sections.allergens.items,
    guidance_disclaimer:
      'General nutrition & ingredient guidance based on scanned label text — not medical advice or a clinical diagnosis.',
  };
}

/**
 * Internal compatibility adapter so HistoryView & Firestore Daily Tracking continue
 * working cleanly without displaying any arbitrary health score on the Food Health Report screen.
 */
export function foodHealthReportToScanResult(
  report: FoodHealthReport,
  ocr?: OcrExtractionResult | null
): ScanResult {
  const rowVal = (nutrient: FoodHealthNutritionRow['nutrient']): number | null => {
    const row = report.nutrition_section.rows.find((r) => r.nutrient === nutrient);
    return extractNumericValue(row?.per_100g) ?? null;
  };

  const nutrition: NutritionPer100g = {
    energy_kcal: rowVal('Energy'),
    protein_g: rowVal('Protein'),
    carbs_g: rowVal('Carbohydrates'),
    total_sugar_g: rowVal('Total Sugar'),
    added_sugar_g: rowVal('Added Sugar'),
    fat_g: rowVal('Total Fat'),
    saturated_fat_g: rowVal('Saturated Fat'),
    trans_fat_g: rowVal('Trans Fat'),
    fiber_g: rowVal('Dietary Fibre'),
    sodium_mg: rowVal('Sodium'),
  };

  const verdict: ScanResult['verdict'] =
    report.overall_assessment.assessment === 'Good everyday option'
      ? 'Safe'
      : report.overall_assessment.assessment === 'Better consumed occasionally'
      ? 'Caution'
      : 'Avoid';

  const internalScore =
    verdict === 'Safe' ? 80 : verdict === 'Caution' ? 55 : 30;

  return {
    product_name: report.overall_assessment.product_name,
    serving_size_g: extractNumericValue(report.nutrition_section.serving_size),
    servings_per_pack: extractNumericValue(report.nutrition_section.servings_per_pack),
    ingredients: report.ingredients_section.ingredients.map((i) => i.name),
    nutrition_per_100g: nutrition,
    allergens: report.allergens_detected,
    veg_nonveg_mark:
      ocr?.sections.productInfo.dietaryMark?.toLowerCase().includes('non')
        ? 'non-veg'
        : ocr?.sections.productInfo.dietaryMark?.toLowerCase().includes('veg')
        ? 'veg'
        : 'unknown',
    expiry_or_best_before: ocr?.sections.expiry.bestBeforeOrExpiry ?? null,
    additives: report.ingredients_section.preservatives_and_additives.map((a) => ({
      code: a.code || 'Additive',
      name: a.name,
      note: a.safety_considerations,
    })),
    red_flags: report.attention_section.items.map((item) => ({
      ingredient: item.ingredient,
      reason: item.why_attention,
      severity:
        item.evidence_level === 'High concern'
          ? 3
          : item.evidence_level === 'Moderate concern'
          ? 2
          : 1,
    })),
    health_score: internalScore,
    verdict,
    verdict_reason: report.overall_assessment.nutritional_observations[0] || report.overall_assessment.assessment,
    score_explanation: report.guidance_disclaimer,
    healthier_alternatives: report.alternatives_section.items.map((a) => a.name),
  };
}
