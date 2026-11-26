import type {
  ClassifiedOcrLine,
  FrontPackParsedOcr,
  OcrExtractionResult,
  OcrLineCategory,
  ProductIdentityProfile,
  ProductMatchStatus,
  ProductVerificationResult,
} from '../types';

export interface ProductCategorySpec {
  id: string;
  label: string;
  textRegex: RegExp;
  ingredientSignals?: RegExp[];
}

export const PRODUCT_CATEGORIES: ProductCategorySpec[] = [
  {
    id: 'chips_snacks',
    label: 'Chips & Savory Snacks',
    textRegex:
      /\b(?:potato\s*chips?|potato\s*crisps?|corn\s*chips?|tortilla\s*chips?|chips|crisps|namkeen|bhujia|mixture|sev|nachos|popcorn|puffs?|extruded\s*snack|wafers?\s*salted)\b/i,
    ingredientSignals: [
      /\bpotato(?:es)?\b/i,
      /\b(?:corn\s*meal|corn\s*grits|rice\s*meal|gram\s*flour|besan)\b/i,
    ],
  },
  {
    id: 'biscuits_cookies',
    label: 'Biscuits & Cookies',
    textRegex: /\b(?:biscuits?|cookies?|cream\s*wafers?|crackers?|rusks?|digestive)\b/i,
    ingredientSignals: [
      /\b(?:wheat\s*flour|maida|refined\s*wheat\s*flour)\b/i,
      /\b(?:raising\s*agents?|baking\s*powder|ins\s*500|ins\s*503)\b/i,
    ],
  },
  {
    id: 'chocolate_confectionery',
    label: 'Chocolate & Confectionery',
    textRegex:
      /\b(?:milk\s*chocolate|dark\s*chocolate|white\s*chocolate|chocolate|choco|cocoa\s*bar|candy|toffee|wafer\s*bar|truffle|praline)\b/i,
    ingredientSignals: [
      /\b(?:cocoa\s*butter|cocoa\s*solids|cocoa\s*mass|chocolate\s*liquor)\b/i,
    ],
  },
  {
    id: 'beverages',
    label: 'Beverages & Drinks',
    textRegex:
      /\b(?:juice|nectar|fruit\s*drink|soft\s*drink|carbonated|cola|soda|beverage|iced\s*tea|coffee\s*drink|energy\s*drink|milkshake|smoothie|lemonade)\b/i,
    ingredientSignals: [
      /\b(?:carbonated\s*water|treated\s*water|purified\s*water|mango\s*pulp|fruit\s*juice\s*concentrate|orange\s*juice|apple\s*juice)\b/i,
    ],
  },
  {
    id: 'noodles_pasta',
    label: 'Noodles & Pasta',
    textRegex: /\b(?:instant\s*noodles?|noodles?|ramen|pasta|macaroni|vermicelli|spaghetti|penne)\b/i,
    ingredientSignals: [
      /\b(?:noodle\s*cake|tastemaker|wheat\s*gluten|durum\s*wheat\s*semolina)\b/i,
    ],
  },
  {
    id: 'cereal_oats',
    label: 'Breakfast Cereal & Oats',
    textRegex: /\b(?:rolled\s*oats|oats|granola|muesli|corn\s*flakes|breakfast\s*cereal|choco\s*flakes)\b/i,
    ingredientSignals: [/\b(?:rolled\s*oats|whole\s*grain\s*oats|oat\s*flour)\b/i],
  },
  {
    id: 'nutrition_bars',
    label: 'Nutrition & Protein Bars',
    textRegex: /\b(?:protein\s*bar|oats\s*bar|energy\s*bar|granola\s*bar|nut\s*bar|cereal\s*bar)\b/i,
  },
  {
    id: 'dairy_yogurt',
    label: 'Dairy & Yogurt',
    textRegex: /\b(?:yogurt|yoghurt|curd|dahi|milk|buttermilk|lassi|cheese|paneer|butter|ghee|ice\s*cream)\b/i,
  },
  {
    id: 'sauces_spreads',
    label: 'Sauces, Ketchup & Spreads',
    textRegex:
      /\b(?:tomato\s*ketchup|ketchup|sauce|jam|marmalade|spread|peanut\s*butter|almond\s*butter|mayonnaise|dressing|chutney)\b/i,
  },
  {
    id: 'bakery_bread',
    label: 'Bread & Bakery',
    textRegex: /\b(?:bread|bun|pav|cake|muffin|brownie|croissant|toast)\b/i,
  },
];

const VARIANT_PATTERNS: Array<{
  label: string;
  regex: RegExp;
  ingredientSignals?: RegExp[];
}> = [
  {
    label: 'Classic Salted',
    regex: /\bclassic\s*salted\b/i,
    ingredientSignals: [/\bpotato(?:es)?\b/i, /\b(?:iodised\s*)?salt\b/i],
  },
  {
    label: 'Classic',
    regex: /\bclassic\b/i,
    ingredientSignals: [/\bpotato(?:es)?\b/i, /\b(?:iodised\s*)?salt\b/i],
  },
  {
    label: 'Cream & Onion',
    regex: /\b(?:american\s*style\s*)?(?:sour\s*)?cream\s*(?:&|and|'n'?)\s*onion\b/i,
    ingredientSignals: [/\bonion\b/i, /\b(?:milk\s*solids|cream|cheese|whey|parsley)\b/i],
  },
  {
    label: 'American Style',
    regex: /\bamerican\s*style\b/i,
    ingredientSignals: [/\bonion\b/i, /\b(?:milk\s*solids|cream|parsley)\b/i],
  },
  {
    label: 'Magic Masala',
    regex: /\b(?:india'?s\s*)?magic\s*masala\b/i,
    ingredientSignals: [/\bspices\b/i, /\b(?:chilli|chili|coriander|cumin|garlic)\b/i],
  },
  {
    label: 'Spanish Tomato Tango',
    regex: /\b(?:spanish\s*)?tomato\s*tango\b/i,
    ingredientSignals: [/\btomato\b/i],
  },
  {
    label: 'Chilli Limon',
    regex: /\bchill?i\s*limon\b/i,
    ingredientSignals: [/\bchill?i\b/i, /\b(?:lemon|lime|citric)\b/i],
  },
  { label: 'Hot & Sweet', regex: /\bhot\s*(?:&|and|'n'?)\s*sweet\b/i },
  { label: 'Peri Peri', regex: /\bperi\s*peri\b/i },
  { label: 'Barbecue / BBQ', regex: /\b(?:barbeque|barbecue|bbq)\b/i },
  { label: 'Cheese & Herbs', regex: /\bcheese\s*(?:&|and)\s*herbs?\b/i },
  { label: 'Achaari Masti', regex: /\bachaari\s*masti\b/i },
  { label: 'Masala', regex: /\b(?:spicy\s*)?masala\b/i },
  { label: 'Salted', regex: /\b(?:lightly\s*|plain\s*)?salted\b/i },
  { label: 'Dark Chocolate', regex: /\bdark(?:\s*chocolate)?\b/i },
  { label: 'Milk Chocolate', regex: /\bmilk\s*chocolate\b/i },
  { label: 'Fruit & Nut', regex: /\bfruit\s*(?:&|and|'n'?)\s*nut\b/i },
  { label: 'Roast Almond', regex: /\broast(?:ed)?\s*almond\b/i },
  { label: 'Original', regex: /\boriginal\b/i },
  { label: 'Zero Sugar / Diet', regex: /\b(?:diet|zero\s*sugar)\b/i },
  { label: 'Mango', regex: /\bmango\b/i },
  { label: 'Orange', regex: /\borange\b/i },
  { label: 'Apple', regex: /\bapple\b/i },
  { label: 'Mixed Fruit', regex: /\bmixed\s*fruit\b/i },
  { label: 'Strawberry', regex: /\bstrawberry\b/i },
  { label: 'Vanilla', regex: /\bvanilla\b/i },
  { label: 'Butter', regex: /\bbutter\b/i },
  // Partial flavour fragments that frequently appear alone when OCR misses half the banner
  {
    label: 'Cream & Onion',
    regex: /^\s*(?:sour\s*)?cream\s*$/i,
    ingredientSignals: [/\bonion\b/i, /\b(?:milk\s*solids|cream|whey)\b/i],
  },
  {
    label: 'Cream & Onion',
    regex: /^\s*onion\s*$/i,
    ingredientSignals: [/\bonion\b/i],
  },
];

// Legal / trademark statements (category: LEGAL_OR_TRADEMARK_TEXT)
const LEGAL_TRADEMARK_REGEX =
  /\b(?:is\s+a\s+(?:registered\s+)?trade\s*mark|registered\s+trade\s*mark|trade\s*mark\s+of|all\s+rights\s+reserved|copyright|licensed\s+(?:by|from)|under\s+licen[cs]e|proprietary\s+food)\b/i;

// Customer care / contact details (category: CUSTOMER_CARE_INFORMATION)
const CUSTOMER_CARE_REGEX =
  /\b(?:consumer\s*services?(?:\s*manager|\s*cell|\s*executive)?|customer\s*services?(?:\s*manager|\s*cell)?|consumer\s*care|customer\s*care|consumer\s*cell|customer\s*support|service\s*manager|care\s*manager|helpline|toll[\-\s]*free|for\s+feedback|feedback\s+or\s+queries|complaints?|write\s+to\s+us|contact\s+us|call\s+us|e[\-\s]?mail|www\.|\.com\b|\.in\b|\.co\.in\b)\b/i;

// Manufacturing / regulatory declarations (category: MANUFACTURER_INFORMATION)
const MANUFACTURER_REGEX =
  /\b(?:manufactured\s*by|mfd\.?\s*by|marketed\s*by|packed\s*by|pkd\.?\s*by|distributed\s*by|imported\s*by|made\s*by|regd\.?\s*office|corporate\s+office|head\s+office|fssai|lic\.?\s*no\.?|license\s*no\.?|batch\s*no|lot\s*no|mrp\b|incl\.?\s*of\s*all\s*taxes|best\s*before|use\s*by|pkd\.?\s*on|packed\s*on|mfg\.?\s*date|exp\.?\s*date|store\s+in\s+a\s+cool|keep\s+away\s+from\s+sunlight|see\s+bottom|see\s+pack|for\s+mfg\s+unit)\b/i;

// Address / geographic / street keywords (category: ADDRESS_OR_LOCATION)
const ADDRESS_STRUCTURE_REGEX =
  /\b(?:sector|phase|block|plot|floor|tower|building|bldg|complex|industrial\s+(?:area|estate|park)|tech\s*park|business\s*park|cyber\s*city|dlf|p\.?o\.?\s*box|pin\s*code|pincode|zip\s*code|dist\.|district|taluk|tehsil|village|highway|road|rd\.?|street|st\.?|avenue|ave\.?|lane|marg|nagar|enclave|colony|vihar|circle)\b/i;

const KNOWN_LOCATION_WORDS = [
  'gurugram',
  'gurgaon',
  'haryana',
  'delhi',
  'newdelhi',
  'mumbai',
  'maharashtra',
  'bengaluru',
  'bangalore',
  'karnataka',
  'chennai',
  'tamilnadu',
  'kolkata',
  'westbengal',
  'hyderabad',
  'telangana',
  'noida',
  'uttarpradesh',
  'pune',
  'ahmedabad',
  'gujarat',
  'chandigarh',
  'mohali',
  'jaipur',
  'rajasthan',
  'kochi',
  'kerala',
  'lucknow',
  'indore',
  'bhopal',
  'patna',
  'surat',
  'nagpur',
  'vadodara',
  'coimbatore',
  'faridabad',
  'ghaziabad',
  'panchkula',
  'panipat',
  'bhiwadi',
  'neemrana',
  'india',
  'united',
  'kingdom',
  'singapore',
  'dubai',
];

const CORPORATE_ENTITY_REGEX =
  /\b(?:pvt\.?\s*ltd\.?|private\s+limited|limited|ltd\.?|inc\.?|corp\.?|corporation|llc|holdings|industries|enterprises)\b/i;

// Pure flavour/variant descriptor words (never brand names on their own)
const FLAVOUR_DESCRIPTOR_WORDS = new Set([
  'cream',
  'onion',
  'sour',
  'chilli',
  'chili',
  'limon',
  'tomato',
  'tango',
  'magic',
  'masala',
  'cheese',
  'herb',
  'herbs',
  'peri',
  'barbecue',
  'barbeque',
  'bbq',
  'spicy',
  'hot',
  'sweet',
  'tangy',
  'salted',
  'classic',
  'american',
  'style',
  'spanish',
  'indias',
  'mango',
  'orange',
  'apple',
  'mixed',
  'strawberry',
  'vanilla',
  'butter',
  'almond',
  'cashew',
  'pistachio',
  'mint',
  'pudina',
  'lemon',
  'lime',
  'garlic',
  'pepper',
  'achaari',
  'masti',
  'tandoori',
  'chaat',
  'original',
  'dark',
  'milk',
  'white',
  'flavour',
  'flavor',
  'flavoured',
  'flavored',
  'taste',
  'zing',
  'zest',
  'treat',
]);

// Generic packaging, contact, address, and boilerplate tokens (never brand names)
const GENERIC_NON_BRAND_WORDS = new Set([
  ...FLAVOUR_DESCRIPTOR_WORDS,
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'your',
  'our',
  'you',
  'pack',
  'packet',
  'pouch',
  'bag',
  'box',
  'food',
  'foods',
  'snack',
  'snacks',
  'chips',
  'crisps',
  'potato',
  'potatoes',
  'biscuit',
  'biscuits',
  'cookie',
  'cookies',
  'chocolate',
  'chocolates',
  'juice',
  'drink',
  'drinks',
  'beverage',
  'beverages',
  'noodles',
  'pasta',
  'oats',
  'cereal',
  'bar',
  'bars',
  'net',
  'weight',
  'wt',
  'qty',
  'quantity',
  'grams',
  'natural',
  'healthy',
  'free',
  'added',
  'zero',
  'high',
  'low',
  'rich',
  'made',
  'real',
  'pure',
  'best',
  'before',
  'india',
  'product',
  'name',
  'brand',
  'nutrition',
  'nutritional',
  'information',
  'facts',
  'ingredients',
  'ingredient',
  'contains',
  'allergen',
  'allergens',
  'protein',
  'energy',
  'sugar',
  'sugars',
  'sodium',
  'salt',
  'fat',
  'fats',
  'trans',
  'saturated',
  'carbohydrate',
  'carbohydrates',
  'fibre',
  'fiber',
  'baked',
  'fried',
  'whole',
  'grain',
  'multigrain',
  'vegan',
  'vegetarian',
  'certified',
  'fssai',
  'trademark',
  'registered',
  'proprietary',
  'inc',
  'ltd',
  'pvt',
  'private',
  'limited',
  'llc',
  'corp',
  'corporation',
  'company',
  'holdings',
  'industries',
  'enterprises',
  'pepsico',
  'mondelez',
  'unilever',
  'itc',
  'fill',
  // Customer care / contact / address words
  'consumer',
  'customer',
  'services',
  'service',
  'manager',
  'care',
  'cell',
  'helpline',
  'support',
  'feedback',
  'complaint',
  'complaints',
  'queries',
  'address',
  'office',
  'regd',
  'corporate',
  'sector',
  'phase',
  'block',
  'plot',
  'floor',
  'tower',
  'building',
  'road',
  'street',
  'avenue',
  'lane',
  'park',
  'estate',
  'industrial',
  'dlf',
  'cyber',
  'city',
  'gurugram',
  'gurugran',
  'gurgaon',
  'haryana',
  'delhi',
  'mumbai',
  'bengaluru',
  'bangalore',
  'chennai',
  'kolkata',
  'hyderabad',
  'noida',
  'pune',
  'maharashtra',
  'karnataka',
  'gujarat',
  'super',
  'mega',
  'family',
  'party',
  'new',
  'tasty',
  'yummy',
  'crispy',
  'crunchy',
]);

const PURE_MARKETING_CLAIM_REGEX =
  /^(?:(?:100%\s*)?(?:natural|vegetarian|vegan|organic|real|pure)|no\s+added\s+(?:preservatives?|sugars?|colou?rs?|flavou?rs?|msg)|no\s+(?:preservatives?|trans\s*fat|artificial\s+(?:colou?rs?|flavou?rs?|sweeteners?))|zero\s+(?:added\s+)?(?:sugars?|trans\s*fat|cholesterol)|0%\s*(?:trans\s*fat|sugar|fat|cholesterol)|(?:trans\s*fat|sugar|preservative|gluten|cholesterol|guilt)[\-\s]+free|(?:high|rich)\s+(?:in\s+)?(?:protein|fib(?:er|re)|vitamins?|minerals?|calcium|iron|antioxidants?)|(?:low|less)\s+(?:fat|sugar|sodium|salt|calorie)|baked\s*(?:not\s+fried|only)?|healthy\s*(?:snack|choice|food|option|treat)?|heart\s*healthy|good\s+source\s+of\s+[a-z0-9\s]+)[!.]*$/i;

const NUTRITION_LINE_REGEX =
  /^(?:nutritional\s+information|nutrition\s+facts|approx\.?\s*values|serving\s*size|servings\s*per\s*pack|per\s*100\s*g|per\s*serve|%?\s*rda|%?\s*daily\s*value|(?:energy|calories|protein|total\s*carbohydrates?|carbohydrates?|total\s*sugars?|added\s*sugars?|sugars?|total\s*fat|saturated\s*fat|trans\s*fat|cholesterol|sodium|dietary\s*fib(?:er|re))\s*[:\-]?\s*[0-9])/i;

const INGREDIENT_LINE_REGEX =
  /^(?:ingredients?|contains|allergens?|allergen\s*advice|may\s*contain)\b\s*[:\-]?/i;

export function normalizeText(str: string | null | undefined): string {
  if (!str) return '';
  return str
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9\s&]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[n];
}

export function isLocationOrAddressLine(line: string): boolean {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  if (!trimmed) return false;
  if (ADDRESS_STRUCTURE_REGEX.test(trimmed)) return true;
  // Indian 6-digit PIN code or US/EU ZIP code paired with letters
  if (/\b[1-9][0-9]{2}\s?[0-9]{3}\b/.test(trimmed) && /[a-zA-Z]{2,}/.test(trimmed)) {
    return true;
  }

  const tokens = normalizeText(trimmed).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;

  let locationHits = 0;
  for (const tok of tokens) {
    if (KNOWN_LOCATION_WORDS.includes(tok)) {
      locationHits += 1;
      continue;
    }
    if (
      tok.length >= 5 &&
      KNOWN_LOCATION_WORDS.some((loc) => loc.length >= 5 && levenshtein(tok, loc) <= 1)
    ) {
      locationHits += 1;
    }
  }
  if (locationHits > 0 && (tokens.length <= 4 || locationHits >= 2)) {
    return true;
  }
  return false;
}

export function isCustomerCareLine(line: string): boolean {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  if (!trimmed) return false;
  if (CUSTOMER_CARE_REGEX.test(trimmed)) return true;
  if (/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-z]{2,}/.test(trimmed)) return true;
  // Titles like "THE CONSUMER SERVICES MANAGER," or "CONSUMER CELL"
  if (
    /\b(?:manager|officer|executive|representative|coordinator|supervisor)\b/i.test(trimmed) &&
    !/\b(?:chips|chocolate|biscuit|juice|noodle|oats|sauce|bread)\b/i.test(trimmed)
  ) {
    return true;
  }
  return false;
}

export function isLegalOrManufacturingBoilerplate(line: string): boolean {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  if (!trimmed) return true;
  if (LEGAL_TRADEMARK_REGEX.test(trimmed)) return true;
  if (MANUFACTURER_REGEX.test(trimmed)) return true;
  if (isCustomerCareLine(trimmed)) return true;
  if (isLocationOrAddressLine(trimmed)) return true;
  if (
    /[™®©]/.test(trimmed) &&
    /\b(?:of|inc|ltd|corp|trademark|rights|reserved|all)\b/i.test(trimmed)
  ) {
    return true;
  }
  if (CORPORATE_ENTITY_REGEX.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * Extracts a brand clue referenced in trademark notices such as
 * "Lay's is a Trade Mark of PepsiCo, Inc." without treating the sentence
 * itself as a product name.
 */
export function extractBrandFromTrademarkLine(line: string): string | null {
  const trimmed = line.replace(/\s+/g, ' ').trim();
  const m =
    trimmed.match(
      /^["'“”‘’*•\-]?\s*([A-Za-z][A-Za-z0-9'’&.!-]{1,28}(?:\s+[A-Za-z0-9'’&.!-]{1,20}){0,3})\s+(?:is|are)\s+a\s+(?:registered\s+)?trade\s*mark\b/i
    ) ||
    trimmed.match(
      /\b([A-Za-z][A-Za-z0-9'’&.!-]{1,28}(?:\s+[A-Za-z0-9'’&.!-]{1,20}){0,2})[®™]\s+(?:is|are)\s+a\s+(?:registered\s+)?trade\s*mark\b/i
    );
  if (!m) return null;
  const candidate = m[1].replace(/[®™©.,:;]+$/g, '').trim();
  if (candidate.length < 2 || isGenericNonBrandPhrase(candidate)) {
    return null;
  }
  return candidate;
}

export function isPureMarketingClaimLine(line: string, parsedClaims: string[] = []): boolean {
  const clean = line.replace(/^[\-\*\u2022·•\s]+/, '').replace(/[.!]+$/, '').trim();
  if (!clean) return false;
  if (PURE_MARKETING_CLAIM_REGEX.test(clean)) return true;
  const normLine = normalizeText(clean);
  if (!normLine) return false;
  return parsedClaims.some((c) => {
    const nc = normalizeText(c);
    return nc.length >= 4 && (nc === normLine || (normLine.length <= 45 && normLine === nc));
  });
}

export function isNoisyOcrLine(line: string): boolean {
  const clean = line.replace(/\s+/g, ' ').trim();
  if (clean.length < 3) return true;
  const alphaOnly = clean.replace(/[^a-zA-Z]/g, '');
  if (alphaOnly.length < 3) return true;

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const shortFragments = words.filter((w) => w.replace(/[^a-zA-Z]/g, '').length <= 2).length;
    if (shortFragments / words.length >= 0.5) return true;
  }
  // Mixed leading/trailing gibberish fragments like "BI AMERICAN STYLE fill", "Bl AMERICAN STYLE fill", or "x7 PQ"
  if (
    words.length >= 3 &&
    words[0].replace(/[^a-zA-Z0-9]/g, '').length <= 2 &&
    !/^(?:no|in|of|to|by|my|or|on|at|up|hi|a|an)$/i.test(words[0]) &&
    /^[a-z]{1,4}$/.test(words[words.length - 1])
  ) {
    return true;
  }
  return false;
}

export function isGenericNonBrandPhrase(phrase: string | null | undefined): boolean {
  const norm = normalizeText(phrase);
  if (!norm) return true;
  const tokens = norm.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((t) => GENERIC_NON_BRAND_WORDS.has(t) || /^[0-9]+$/.test(t));
}

export function isFlavourOnlyLine(line: string): boolean {
  const clean = line.replace(/\s+/g, ' ').trim();
  if (!clean) return false;
  // If the line explicitly names a product category (e.g., "Classic Salted Potato Chips"), it is a PRODUCT_NAME, not flavour-only
  if (PRODUCT_CATEGORIES.some((cat) => cat.textRegex.test(clean))) {
    return false;
  }
  const tokens = normalizeText(clean)
    .split(/\s+/)
    .filter((t) => t !== '&' && t !== 'and' && t !== 'n');
  if (tokens.length === 0) return false;
  if (tokens.every((t) => FLAVOUR_DESCRIPTOR_WORDS.has(t))) {
    return true;
  }
  return VARIANT_PATTERNS.some((vp) => {
    const stripped = clean
      .replace(vp.regex, '')
      .replace(/[\s&+\-.,!|]+/g, ' ')
      .trim();
    return stripped.length === 0 || isGenericNonBrandPhrase(stripped);
  });
}

// ============================================================================
// STAGE 2: 12-CATEGORY OCR TEXT CLASSIFICATION
// ============================================================================

export function classifyOcrLines(
  rawText: string,
  parsedClaims: string[] = []
): ClassifiedOcrLine[] {
  const rawLines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const initial: ClassifiedOcrLine[] = rawLines.map((line) => {
    if (isCustomerCareLine(line)) {
      return {
        text: line,
        category: 'CUSTOMER_CARE_INFORMATION',
        confidence: 'high',
        reason: 'Customer service / contact phrase detected',
      };
    }
    if (LEGAL_TRADEMARK_REGEX.test(line)) {
      return {
        text: line,
        category: 'LEGAL_OR_TRADEMARK_TEXT',
        confidence: 'high',
        reason: 'Trademark or legal declaration detected',
      };
    }
    if (MANUFACTURER_REGEX.test(line) || CORPORATE_ENTITY_REGEX.test(line)) {
      return {
        text: line,
        category: 'MANUFACTURER_INFORMATION',
        confidence: 'high',
        reason: 'Manufacturing, licensing, or corporate entity notice',
      };
    }
    if (isLocationOrAddressLine(line)) {
      return {
        text: line,
        category: 'ADDRESS_OR_LOCATION',
        confidence: 'high',
        reason: 'Address, street, postal code, or city/state token detected',
      };
    }
    if (NUTRITION_LINE_REGEX.test(line)) {
      return {
        text: line,
        category: 'NUTRITION_VALUE',
        confidence: 'high',
        reason: 'Nutrition panel header or nutrient figure',
      };
    }
    if (
      INGREDIENT_LINE_REGEX.test(line) ||
      ((line.match(/,/g) || []).length >= 2 &&
        /\b(?:potato|wheat|sugar|oil|salt|milk|cocoa|water|onion|spices?|flour|emulsifier|citric)\b/i.test(
          line
        ))
    ) {
      return {
        text: line,
        category: 'INGREDIENT',
        confidence: 'high',
        reason: 'Ingredients declaration or comma-separated ingredient list',
      };
    }
    if (isPureMarketingClaimLine(line, parsedClaims)) {
      return {
        text: line,
        category: 'MARKETING_CLAIM',
        confidence: 'high',
        reason: 'Front-of-pack nutritional or marketing claim',
      };
    }
    if (/^\s*(?:net\s*(?:wt|weight|qty|vol)|fssai|veg|non[\-\s]*veg)\b/i.test(line)) {
      return {
        text: line,
        category: 'OTHER_TEXT',
        confidence: 'high',
        reason: 'Weight or packaging badge metadata',
      };
    }
    if (isNoisyOcrLine(line)) {
      return {
        text: line,
        category: 'OTHER_TEXT',
        confidence: 'low',
        reason: 'Low-legibility or fragmented OCR artifact',
      };
    }
    if (isFlavourOnlyLine(line)) {
      return {
        text: line,
        category: 'FLAVOUR_OR_VARIANT',
        confidence: 'high',
        reason: 'Flavour or variant descriptor without brand/category noun',
      };
    }

    const hasCategoryNoun = PRODUCT_CATEGORIES.some((cat) => cat.textRegex.test(line));
    if (hasCategoryNoun) {
      const strippedCat = PRODUCT_CATEGORIES.reduce(
        (acc, cat) => acc.replace(cat.textRegex, ''),
        line
      )
        .replace(/[\s\-:,|]+/g, '')
        .trim();
      if (strippedCat.length <= 2) {
        return {
          text: line,
          category: 'PRODUCT_CATEGORY',
          confidence: 'high',
          reason: 'Generic food category label',
        };
      }
      return {
        text: line,
        category: 'PRODUCT_NAME',
        confidence: 'high',
        reason: 'Product title containing food category descriptor',
      };
    }

    // Explicit "Brand: X" or "Product: X"
    if (/^\s*brand(?:\s*name)?\s*[:\-]/i.test(line)) {
      return {
        text: line,
        category: 'BRAND_NAME',
        confidence: 'high',
        reason: 'Explicit Brand field',
      };
    }
    if (/^\s*product(?:\s*name)?\s*[:\-]/i.test(line)) {
      return {
        text: line,
        category: 'PRODUCT_NAME',
        confidence: 'high',
        reason: 'Explicit Product field',
      };
    }

    // Check if it carries ® or ™ on a non-generic phrase
    if (/[®™]/.test(line) && !isGenericNonBrandPhrase(line)) {
      return {
        text: line,
        category: 'BRAND_NAME',
        confidence: 'high',
        reason: 'Trademark-marked brand identifier',
      };
    }

    const words = line.split(/\s+/).filter(Boolean);
    if (
      words.length >= 1 &&
      words.length <= 3 &&
      !isGenericNonBrandPhrase(line) &&
      /^[A-Z]/.test(words[0])
    ) {
      return {
        text: line,
        category: 'BRAND_NAME',
        confidence: 'medium',
        reason: 'Clean non-generic header candidate',
      };
    }

    if (!isGenericNonBrandPhrase(line) && line.length >= 4 && line.length <= 70) {
      return {
        text: line,
        category: 'PRODUCT_NAME',
        confidence: 'medium',
        reason: 'Clean descriptive product line',
      };
    }

    return {
      text: line,
      category: 'OTHER_TEXT',
      confidence: 'low',
      reason: 'Unclassified supporting text',
    };
  });

  // Context pass: uppercase/comma-terminated lines immediately adjacent to MANUFACTURER_INFORMATION or CUSTOMER_CARE_INFORMATION
  // or ADDRESS_OR_LOCATION that have no food-category/trademark words are address/contact continuations (never brand/product)
  const isContactBlockCat = (c: OcrLineCategory) =>
    c === 'CUSTOMER_CARE_INFORMATION' ||
    c === 'MANUFACTURER_INFORMATION' ||
    c === 'ADDRESS_OR_LOCATION';

  for (let i = 0; i < initial.length; i += 1) {
    const cur = initial[i];
    if (cur.category !== 'BRAND_NAME' && cur.category !== 'PRODUCT_NAME') continue;
    const prevCat = i > 0 ? initial[i - 1].category : null;
    const nextCat = i + 1 < initial.length ? initial[i + 1].category : null;
    const inContactBlock = (prevCat && isContactBlockCat(prevCat)) || (nextCat && isContactBlockCat(nextCat));
    const hasCategoryWord = PRODUCT_CATEGORIES.some((cat) => cat.textRegex.test(cur.text));
    const hasTmMark = /[®™]/.test(cur.text);

    if (inContactBlock && !hasCategoryWord && !hasTmMark) {
      const looksLikeAddressOrContact =
        /[,!]$/.test(cur.text) ||
        /\d/.test(cur.text) ||
        /^[A-Z0-9\s,.\-!&]+$/.test(cur.text);
      if (looksLikeAddressOrContact) {
        initial[i] = {
          ...cur,
          category: 'ADDRESS_OR_LOCATION',
          confidence: 'medium',
          reason: 'Line inside manufacturer / customer-care / address block',
        };
      }
    }
  }

  return initial;
}

function tokenizeNormalized(str: string | null | undefined): string[] {
  return normalizeText(str)
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !GENERIC_NON_BRAND_WORDS.has(t) && !/^[0-9]+$/.test(t));
}

function brandsMatch(a: string | null | undefined, b: string | null | undefined): boolean {
  const na = normalizeText(a);
  const nb = normalizeText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;

  const ta = na.split(/\s+/).filter((t) => t.length >= 2);
  const tb = nb.split(/\s+/).filter((t) => t.length >= 2);
  for (const wa of ta) {
    for (const wb of tb) {
      if (wa === wb) return true;
      if (wa.length >= 4 && wb.length >= 4 && levenshtein(wa, wb) <= 1) return true;
    }
  }
  return false;
}

function detectCategoryFromTextAndIngredients(
  text: string,
  ingredients: string[] = []
): string | null {
  for (const cat of PRODUCT_CATEGORIES) {
    if (cat.textRegex.test(text)) {
      return cat.id;
    }
  }
  if (ingredients.length > 0) {
    const ingJoined = ingredients.join(', ');
    for (const cat of PRODUCT_CATEGORIES) {
      if (!cat.ingredientSignals || cat.ingredientSignals.length === 0) continue;
      const allMatched = cat.ingredientSignals.every((rx) => rx.test(ingJoined));
      if (allMatched) return cat.id;
    }
    if (
      /\bpotato(?:es)?\b/i.test(ingJoined) &&
      /\b(?:oil|palmolein|sunflower|corn\s*oil|salt)\b/i.test(ingJoined)
    ) {
      return 'chips_snacks';
    }
  }
  return null;
}

function categoryLabel(categoryId: string | null): string | null {
  if (!categoryId) return null;
  return PRODUCT_CATEGORIES.find((c) => c.id === categoryId)?.label ?? categoryId;
}

function extractVariantFromText(text: string): string | null {
  for (const vp of VARIANT_PATTERNS) {
    if (vp.regex.test(text)) {
      return vp.label;
    }
  }
  return null;
}

function checkVariantSupportedByIngredients(
  variant: string | null | undefined,
  ingredients: string[],
  backRawText: string
): boolean {
  if (!variant) return false;
  const spec = VARIANT_PATTERNS.find((vp) => vp.label.toLowerCase() === variant.toLowerCase());
  const corpus = `${ingredients.join(', ')} ${backRawText}`;
  if (spec?.ingredientSignals && spec.ingredientSignals.length > 0) {
    return spec.ingredientSignals.every((rx) => rx.test(corpus));
  }
  const tokens = normalizeText(variant)
    .split(/\s+/)
    .filter((t) => t.length >= 4 && t !== 'style' && t !== 'american');
  return tokens.length > 0 && tokens.some((t) => normalizeText(corpus).includes(t));
}

function variantsConflict(v1: string | null | undefined, v2: string | null | undefined): boolean {
  const n1 = normalizeText(v1);
  const n2 = normalizeText(v2);
  if (!n1 || !n2) return false;
  if (n1 === n2 || n1.includes(n2) || n2.includes(n1)) return false;

  const creamOnionGroup = new Set([
    'american style',
    'cream & onion',
    'cream and onion',
    'sour cream & onion',
  ]);
  if (creamOnionGroup.has(n1) && creamOnionGroup.has(n2)) return false;

  const classicSaltedGroup = new Set(['classic', 'classic salted', 'salted', 'original']);
  if (classicSaltedGroup.has(n1) && classicSaltedGroup.has(n2)) return false;

  return true;
}

function extractBrandFromClassifiedLines(
  classified: ClassifiedOcrLine[],
  rawText: string
): string | null {
  // 1. Explicit Brand field
  for (const item of classified) {
    if (item.category === 'BRAND_NAME') {
      const m = item.text.match(/^\s*brand(?:\s*name)?\s*[:\-]\s*(.+)$/i);
      if (m && m[1]) {
        const cleaned = m[1].replace(/[|]+$/g, '').trim();
        if (cleaned.length >= 2 && !isGenericNonBrandPhrase(cleaned) && !isLegalOrManufacturingBoilerplate(cleaned)) {
          return cleaned;
        }
      }
    }
  }

  // 2. Registered / TM symbol directly on a clean non-generic token
  const identityEligibleText = classified
    .filter(
      (c) =>
        c.category === 'BRAND_NAME' ||
        c.category === 'PRODUCT_NAME' ||
        c.category === 'PRODUCT_CATEGORY'
    )
    .map((c) => c.text)
    .join('\n');

  const tmRegex = /\b([A-Za-z][A-Za-z0-9'’&.-]{1,26})[®™]/g;
  for (const sourceText of [identityEligibleText, rawText]) {
    let m: RegExpExecArray | null;
    tmRegex.lastIndex = 0;
    while ((m = tmRegex.exec(sourceText)) !== null) {
      const cand = m[1].trim();
      if (!isGenericNonBrandPhrase(cand) && !isLocationOrAddressLine(cand) && !isCustomerCareLine(cand)) {
        return cand;
      }
    }
  }

  // 3. Trademark ownership notice ("Lay's is a Trade Mark of PepsiCo...")
  for (const item of classified) {
    if (item.category === 'LEGAL_OR_TRADEMARK_TEXT') {
      const tmBrand = extractBrandFromTrademarkLine(item.text);
      if (tmBrand) return tmBrand;
    }
  }

  // 4. First line explicitly classified as BRAND_NAME (never flavour, claim, address, customer care, mfg)
  const brandLine = classified.find((c) => c.category === 'BRAND_NAME');
  if (brandLine) {
    const clean = brandLine.text.replace(/^\s*brand(?:\s*name)?\s*[:\-]\s*/i, '').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    const firstToken = words[0]?.replace(/[^A-Za-z0-9'’&.!-]/g, '') ?? '';
    if (
      firstToken.length >= 3 &&
      !isGenericNonBrandPhrase(firstToken) &&
      !isLocationOrAddressLine(firstToken) &&
      !isCustomerCareLine(firstToken)
    ) {
      return words.length <= 2 && !isGenericNonBrandPhrase(clean) ? clean : firstToken;
    }
  }

  // 5. If a PRODUCT_NAME line starts with a capitalized proper-noun brand (e.g. "Tropicana 100% Orange Juice")
  for (const item of classified.filter((c) => c.category === 'PRODUCT_NAME').slice(0, 3)) {
    const clean = item.text.replace(/^\s*product(?:\s*name)?\s*[:\-]\s*/i, '').trim();
    const words = clean.split(/\s+/).filter(Boolean);
    if (words.length >= 2 && words.length <= 6) {
      const firstToken = words[0].replace(/[^A-Za-z0-9'’&.!-]/g, '');
      if (
        firstToken.length >= 3 &&
        /^[A-Z]/.test(firstToken) &&
        !isGenericNonBrandPhrase(firstToken) &&
        !isLocationOrAddressLine(firstToken) &&
        !isCustomerCareLine(firstToken) &&
        !PRODUCT_CATEGORIES.some((cat) => cat.textRegex.test(firstToken))
      ) {
        return firstToken;
      }
    }
  }

  return null;
}

function inferProductNameFromCategory(categoryId: string | null, ingredients: string[]): string | null {
  if (!categoryId) return null;
  if (categoryId === 'chips_snacks') {
    const ing = ingredients.join(' ').toLowerCase();
    if (ing.includes('potato')) return 'Potato Chips';
    if (ing.includes('corn') || ing.includes('masa')) return 'Corn / Tortilla Chips';
    return 'Savory Snack / Chips';
  }
  if (categoryId === 'biscuits_cookies') return 'Biscuits / Cookies';
  if (categoryId === 'chocolate_confectionery') return 'Chocolate';
  if (categoryId === 'beverages') return 'Beverage / Drink';
  if (categoryId === 'noodles_pasta') return 'Noodles / Pasta';
  if (categoryId === 'cereal_oats') return 'Breakfast Cereal / Oats';
  if (categoryId === 'nutrition_bars') return 'Nutrition Bar';
  if (categoryId === 'dairy_yogurt') return 'Dairy Product';
  if (categoryId === 'sauces_spreads') return 'Sauce / Spread';
  if (categoryId === 'bakery_bread') return 'Bakery Product';
  return null;
}

// ============================================================================
// STAGE 3: PRODUCT IDENTIFICATION (FRONT & BACK)
// ============================================================================

export function extractFrontIdentityFromOcr(
  frontOcr: OcrExtractionResult,
  frontParsed: FrontPackParsedOcr
): ProductIdentityProfile {
  const classifiedLines = classifyOcrLines(frontOcr.rawText, frontParsed.marketingClaims);
  const brandName = extractBrandFromClassifiedLines(classifiedLines, frontOcr.rawText);
  const normBrand = normalizeText(brandName);

  const identityLines = classifiedLines.filter(
    (c) =>
      c.category === 'PRODUCT_NAME' ||
      c.category === 'PRODUCT_CATEGORY' ||
      c.category === 'BRAND_NAME'
  );

  const explicitProductLine = classifiedLines.find(
    (c) =>
      c.category === 'PRODUCT_NAME' &&
      /^\s*product(?:\s*name)?\s*[:\-]/i.test(c.text)
  );
  const explicitProduct = explicitProductLine
    ? explicitProductLine.text.replace(/^\s*product(?:\s*name)?\s*[:\-]\s*/i, '').trim()
    : null;

  const categoryBearingLine = identityLines.find(
    (c) =>
      (c.category === 'PRODUCT_NAME' || c.category === 'PRODUCT_CATEGORY') &&
      normalizeText(c.text) !== normBrand &&
      PRODUCT_CATEGORIES.some((cat) => cat.textRegex.test(c.text)) &&
      c.text.length >= 4 &&
      c.text.length <= 70
  )?.text ?? null;

  const nonBrandProductLine = identityLines.find(
    (c) =>
      c.category === 'PRODUCT_NAME' &&
      normalizeText(c.text) !== normBrand &&
      c.text.length >= 4 &&
      c.text.length <= 70
  )?.text ?? null;

  const parsedProductIfValid =
    frontParsed.productName &&
    !isLegalOrManufacturingBoilerplate(frontParsed.productName) &&
    !isNoisyOcrLine(frontParsed.productName) &&
    !isPureMarketingClaimLine(frontParsed.productName, frontParsed.marketingClaims) &&
    !isFlavourOnlyLine(frontParsed.productName)
      ? frontParsed.productName
      : null;

  const cleanProductCandidate =
    explicitProduct ||
    categoryBearingLine ||
    nonBrandProductLine ||
    (parsedProductIfValid && normalizeText(parsedProductIfValid) !== normBrand
      ? parsedProductIfValid
      : null);

  const identityAndCategoryCorpus = classifiedLines
    .filter(
      (c) =>
        c.category === 'PRODUCT_NAME' ||
        c.category === 'PRODUCT_CATEGORY' ||
        c.category === 'BRAND_NAME' ||
        c.category === 'MARKETING_CLAIM'
    )
    .map((c) => c.text)
    .join(' ');

  const category = detectCategoryFromTextAndIngredients(
    `${cleanProductCandidate ?? ''} ${identityAndCategoryCorpus}`,
    []
  );

  // Extract flavour/variant from FLAVOUR_OR_VARIANT + PRODUCT_NAME + clean front lines (never legal/address lines)
  const flavourCorpus = classifiedLines
    .filter(
      (c) =>
        c.category === 'FLAVOUR_OR_VARIANT' ||
        c.category === 'PRODUCT_NAME' ||
        c.category === 'BRAND_NAME' ||
        c.category === 'OTHER_TEXT'
    )
    .map((c) => c.text)
    .join(' ');
  const variant = extractVariantFromText(flavourCorpus || frontOcr.rawText);
  const productName = cleanProductCandidate || inferProductNameFromCategory(category, []);

  const confidence: ProductIdentityProfile['confidence'] =
    (brandName && (productName || category)) || (frontOcr.confidence >= 75 && Boolean(productName))
      ? 'high'
      : brandName || productName || variant || category
      ? 'medium'
      : 'low';

  return {
    brandName,
    productName,
    variant,
    category,
    recognizableLogos: [],
    packagingText: identityLines.map((c) => c.text).slice(0, 6),
    classifiedLines,
    confidence,
    evidenceSource: 'ocr_only',
  };
}

export function extractBackIdentityFromOcr(backOcr: OcrExtractionResult): ProductIdentityProfile {
  const classifiedLines = classifyOcrLines(backOcr.rawText, []);
  const ingredients = backOcr.sections.ingredients.items;

  // Order of reliability for BACK image:
  // 1. Brand identity (excluding addresses, customer care, generic flavours)
  const brandName = extractBrandFromClassifiedLines(classifiedLines, backOcr.rawText);
  const normBrand = normalizeText(brandName);

  // 2. Printed product name strictly from PRODUCT_NAME / PRODUCT_CATEGORY (NEVER customer care, address, legal, mfg)
  const explicitProductLine = classifiedLines.find(
    (c) =>
      c.category === 'PRODUCT_NAME' &&
      /^\s*product(?:\s*name)?\s*[:\-]/i.test(c.text)
  );
  let printedProductName: string | null = explicitProductLine
    ? explicitProductLine.text.replace(/^\s*product(?:\s*name)?\s*[:\-]\s*/i, '').trim()
    : null;

  if (!printedProductName && backOcr.sections.productInfo.productName) {
    const cand = backOcr.sections.productInfo.productName;
    if (
      !isLegalOrManufacturingBoilerplate(cand) &&
      !isNoisyOcrLine(cand) &&
      !isFlavourOnlyLine(cand)
    ) {
      printedProductName = cand;
    }
  }

  if (!printedProductName) {
    const prodCandidate = classifiedLines.find(
      (c) =>
        (c.category === 'PRODUCT_NAME' || c.category === 'PRODUCT_CATEGORY') &&
        normalizeText(c.text) !== normBrand &&
        c.text.length >= 4 &&
        c.text.length <= 70
    );
    if (prodCandidate) {
      printedProductName = prodCandidate.text;
    }
  }

  // 3. Variant / flavour strictly from FLAVOUR_OR_VARIANT or PRODUCT_NAME (not legal/address/customer care)
  const nonBoilerplateIdentityText = classifiedLines
    .filter(
      (c) =>
        c.category === 'FLAVOUR_OR_VARIANT' ||
        c.category === 'PRODUCT_NAME' ||
        c.category === 'PRODUCT_CATEGORY'
    )
    .map((c) => c.text)
    .join(' ');
  const variant = extractVariantFromText(nonBoilerplateIdentityText || printedProductName || '');

  // 4. Category from clean identity text + ingredients composition
  const category = detectCategoryFromTextAndIngredients(
    `${printedProductName ?? ''} ${nonBoilerplateIdentityText}`,
    ingredients
  );

  // 5. Fallback generic product description ONLY from category + ingredients (never from address/customer care)
  const productName = printedProductName || inferProductNameFromCategory(category, ingredients);

  const supportLines = classifiedLines
    .filter(
      (c) =>
        c.category === 'BRAND_NAME' ||
        c.category === 'PRODUCT_NAME' ||
        c.category === 'PRODUCT_CATEGORY' ||
        c.category === 'FLAVOUR_OR_VARIANT'
    )
    .map((c) => c.text)
    .slice(0, 6);

  const confidence: ProductIdentityProfile['confidence'] =
    (brandName && (productName || category)) || (Boolean(productName) && ingredients.length > 0)
      ? 'high'
      : brandName || productName || category
      ? 'medium'
      : 'low';

  return {
    brandName,
    productName,
    variant,
    category,
    recognizableLogos: [],
    packagingText: supportLines,
    classifiedLines,
    confidence,
    evidenceSource: 'ocr_only',
  };
}

function extractNetWeightGrams(ocr: OcrExtractionResult): string | null {
  const m = ocr.rawText.match(
    /\bnet\s*(?:wt\.?|weight|qty\.?|quantity|vol\.?)\s*[:\-]?\s*([0-9]+(?:\.[0-9]+)?\s*(?:g|gm|kg|ml|l|oz))\b/i
  );
  return m ? m[1].replace(/\s+/g, '').toLowerCase() : null;
}

// ============================================================================
// STAGE 4: MULTI-SIGNAL MATCHING & FOUR-STATE DECISION
// ============================================================================

export function evaluateMultiSignalProductMatch(
  frontOcr: OcrExtractionResult,
  frontParsed: FrontPackParsedOcr,
  backOcr: OcrExtractionResult
): ProductVerificationResult {
  const frontIdentity = extractFrontIdentityFromOcr(frontOcr, frontParsed);
  const backIdentity = extractBackIdentityFromOcr(backOcr);

  console.info('[LieDetector ProductIdentity]', {
    front: {
      brand: frontIdentity.brandName,
      product: frontIdentity.productName,
      variant: frontIdentity.variant,
      category: frontIdentity.category,
      classifiedCount: frontIdentity.classifiedLines?.length ?? 0,
    },
    back: {
      brand: backIdentity.brandName,
      product: backIdentity.productName,
      variant: backIdentity.variant,
      category: backIdentity.category,
      classifiedCount: backIdentity.classifiedLines?.length ?? 0,
    },
  });

  const matchedSignals: string[] = [];
  const conflictingSignals: string[] = [];

  const backHasLabelStructure =
    !backOcr.sections.ingredients.unclear ||
    backOcr.sections.nutrition.rows.some((r) => !r.unclear) ||
    /\b(ingredients?|nutrition|energy|protein|carbohydrate|sugar|fat|sodium|allergen|fssai)\b/i.test(
      backOcr.rawText
    );

  // Blurry / unreadable front or back check
  if (!frontOcr.hasText || frontOcr.rawText.trim().length < 3) {
    return {
      status: 'INSUFFICIENT_INFORMATION',
      frontIdentity,
      backIdentity,
      reason:
        'Front of Pack text could not be clearly read by OCR. Upload a sharper front photo, wait for visual AI, or confirm below if both images belong to the same packet.',
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: true,
      canProceedToClaimAnalysis: false,
      geminiUsed: false,
    };
  }

  if (!backOcr.hasText || backOcr.rawText.trim().length < 10 || !backHasLabelStructure) {
    return {
      status: 'INSUFFICIENT_INFORMATION',
      frontIdentity,
      backIdentity,
      reason:
        'Back of Pack ingredients or nutrition table could not be clearly read. Please upload a sharper back-of-pack photo or confirm manually if both photos belong to the same packet.',
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: true,
      canProceedToClaimAnalysis: false,
      geminiUsed: false,
    };
  }

  // Signal A: Brand identity comparison (only across non-boilerplate identity text)
  const backIdentityCorpus = normalizeText(
    [
      backIdentity.brandName,
      backIdentity.productName,
      ...(backIdentity.packagingText || []),
      ...(backIdentity.classifiedLines
        ?.filter(
          (c) =>
            c.category === 'BRAND_NAME' ||
            c.category === 'PRODUCT_NAME' ||
            c.category === 'LEGAL_OR_TRADEMARK_TEXT'
        )
        .map((c) => c.text) ?? []),
    ]
      .filter(Boolean)
      .join(' ')
  );
  const frontIdentityCorpus = normalizeText(
    [
      frontIdentity.brandName,
      frontIdentity.productName,
      ...(frontIdentity.packagingText || []),
    ]
      .filter(Boolean)
      .join(' ')
  );

  const frontBrandInBack =
    Boolean(frontIdentity.brandName) &&
    backIdentityCorpus.includes(normalizeText(frontIdentity.brandName));
  const backBrandInFront =
    Boolean(backIdentity.brandName) &&
    frontIdentityCorpus.includes(normalizeText(backIdentity.brandName));

  const isBrandMatch =
    brandsMatch(frontIdentity.brandName, backIdentity.brandName) ||
    frontBrandInBack ||
    backBrandInFront;

  const isBrandConflict =
    Boolean(frontIdentity.brandName) &&
    Boolean(backIdentity.brandName) &&
    !isBrandMatch;

  if (isBrandMatch) {
    matchedSignals.push(`Brand matches (${frontIdentity.brandName || backIdentity.brandName})`);
  } else if (isBrandConflict) {
    conflictingSignals.push(
      `Brand conflict: Front "${frontIdentity.brandName}" vs Back "${backIdentity.brandName}"`
    );
  }

  // Signal B: Product category comparison
  const isCategoryMatch =
    Boolean(frontIdentity.category) &&
    Boolean(backIdentity.category) &&
    frontIdentity.category === backIdentity.category;
  const isCategoryConflict =
    Boolean(frontIdentity.category) &&
    Boolean(backIdentity.category) &&
    frontIdentity.category !== backIdentity.category;

  if (isCategoryMatch) {
    matchedSignals.push(`Category matches (${categoryLabel(frontIdentity.category)})`);
  } else if (isCategoryConflict) {
    conflictingSignals.push(
      `Category conflict: Front "${categoryLabel(frontIdentity.category)}" vs Back "${categoryLabel(backIdentity.category)}"`
    );
  }

  // Signal C: Product identity keyword overlap (excluding boilerplate/address/customer care)
  const frontTokens = tokenizeNormalized(frontIdentity.productName);
  const backTokens = tokenizeNormalized(backIdentity.productName);
  const backCleanTokens = new Set(
    tokenizeNormalized(
      backIdentity.classifiedLines
        ?.filter(
          (c) =>
            c.category === 'PRODUCT_NAME' ||
            c.category === 'PRODUCT_CATEGORY' ||
            c.category === 'FLAVOUR_OR_VARIANT'
        )
        .map((c) => c.text)
        .join(' ')
    )
  );
  const titleOverlap = frontTokens.filter(
    (t) => backTokens.includes(t) || backCleanTokens.has(t)
  );
  if (titleOverlap.length > 0) {
    matchedSignals.push(`Shared product keywords (${titleOverlap.slice(0, 3).join(', ')})`);
  }

  // Signal D: Flavour / variant comparison (supporting evidence, NOT sole basis for MISMATCH_CONFIRMED)
  const isDirectVariantMatch =
    Boolean(frontIdentity.variant) &&
    Boolean(backIdentity.variant) &&
    !variantsConflict(frontIdentity.variant, backIdentity.variant);

  const isIngredientFlavorMatch =
    !isDirectVariantMatch &&
    Boolean(frontIdentity.variant) &&
    checkVariantSupportedByIngredients(
      frontIdentity.variant,
      backOcr.sections.ingredients.items,
      backOcr.rawText
    );

  const isVariantMatch = isDirectVariantMatch || isIngredientFlavorMatch;
  const isVariantConflict = variantsConflict(frontIdentity.variant, backIdentity.variant);

  if (isDirectVariantMatch) {
    matchedSignals.push(`Variant aligns (${frontIdentity.variant})`);
  } else if (isIngredientFlavorMatch) {
    matchedSignals.push(`Flavour matches back ingredients (${frontIdentity.variant})`);
  } else if (isVariantConflict) {
    conflictingSignals.push(
      `Variant difference noted: Front "${frontIdentity.variant}" vs Back "${backIdentity.variant}"`
    );
  }

  // Signal E: Packaging net weight match if printed on both
  const frontWeight = extractNetWeightGrams(frontOcr);
  const backWeight = extractNetWeightGrams(backOcr);
  if (frontWeight && backWeight) {
    if (frontWeight === backWeight) {
      matchedSignals.push(`Net weight matches (${frontWeight})`);
    } else {
      conflictingSignals.push(`Net weight differs (${frontWeight} vs ${backWeight})`);
    }
  }

  // Decision Matrix across the 4 Verification States
  // Only strong brand or category conflicts trigger automatic MISMATCH_CONFIRMED
  if (isBrandConflict || isCategoryConflict) {
    return {
      status: 'MISMATCH_CONFIRMED',
      frontIdentity,
      backIdentity,
      reason: conflictingSignals.join('; ') + '. Please replace the mismatched image(s).',
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: false,
      canProceedToClaimAnalysis: false,
      geminiUsed: false,
    };
  }

  // Brand matches AND variant conflicts on same brand/category -> POSSIBLE_MATCH (flavour is supporting, not sole mismatch)
  if (isVariantConflict) {
    return {
      status: 'POSSIBLE_MATCH',
      frontIdentity,
      backIdentity,
      reason:
        `${conflictingSignals.join('; ')}. Please confirm below if both photos belong to the same packet or upload matching variant photos.`,
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: true,
      canProceedToClaimAnalysis: false,
      geminiUsed: false,
    };
  }

  // Strong positive evidence with zero conflicts -> MATCH_CONFIRMED
  if (
    (isBrandMatch && (isCategoryMatch || titleOverlap.length >= 1 || isVariantMatch)) ||
    (isCategoryMatch && titleOverlap.length >= 2) ||
    (titleOverlap.length >= 2 && !isBrandConflict && !isCategoryConflict)
  ) {
    return {
      status: 'MATCH_CONFIRMED',
      frontIdentity,
      backIdentity,
      reason: `Front and back packaging match (${matchedSignals.join(', ')}).`,
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: false,
      canProceedToClaimAnalysis: true,
      geminiUsed: false,
    };
  }

  // Partial positive evidence (e.g., brand matches with unclear back product name, or flavour matches back ingredients)
  if (isBrandMatch || isCategoryMatch || isVariantMatch || titleOverlap.length === 1) {
    return {
      status: 'POSSIBLE_MATCH',
      frontIdentity,
      backIdentity,
      reason:
        matchedSignals.length > 0
          ? `Compatible signals detected (${matchedSignals.join(', ')}), though full product identification is incomplete. Confirm below if both photos belong to the same packet.`
          : 'Product identity partially matches, with some details unclear from OCR.',
      matchedSignals,
      conflictingSignals,
      requiresManualConfirmation: true,
      canProceedToClaimAnalysis: false,
      geminiUsed: false,
    };
  }

  // No contradictions found, insufficient identity cues
  return {
    status: 'INSUFFICIENT_INFORMATION',
    frontIdentity,
    backIdentity,
    reason:
      'OCR could not read enough matching brand or product text across both photos (for example, a stylized front logo). Upload clearer photos or confirm below if both photos belong to the same packet.',
    matchedSignals,
    conflictingSignals,
    requiresManualConfirmation: true,
    canProceedToClaimAnalysis: false,
    geminiUsed: false,
  };
}

export interface ServerMultimodalVerifyResponse {
  status: ProductMatchStatus;
  front_identity: {
    brand_name: string | null;
    product_name: string | null;
    variant: string | null;
    category: string | null;
    recognizable_logos: string[];
    packaging_text: string[];
    confidence: 'high' | 'medium' | 'low';
  };
  back_identity: {
    brand_name: string | null;
    product_name: string | null;
    variant: string | null;
    category: string | null;
    packaging_text: string[];
    confidence: 'high' | 'medium' | 'low';
  };
  matched_signals: string[];
  conflicting_signals: string[];
  reason: string;
}

function sanitizeGeminiField(value: string | null | undefined, allowFlavour = false): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (isLegalOrManufacturingBoilerplate(trimmed)) return null;
  if (!allowFlavour && isGenericNonBrandPhrase(trimmed)) return null;
  return trimmed;
}

function mergeIdentity(
  ocrId: ProductIdentityProfile,
  geminiId: ServerMultimodalVerifyResponse['front_identity'] | ServerMultimodalVerifyResponse['back_identity'],
  isFront: boolean
): ProductIdentityProfile {
  const cleanGeminiBrand = sanitizeGeminiField(geminiId.brand_name, false);
  const cleanGeminiProduct =
    geminiId.product_name &&
    !isLegalOrManufacturingBoilerplate(geminiId.product_name) &&
    !isFlavourOnlyLine(geminiId.product_name)
      ? geminiId.product_name.trim()
      : null;

  return {
    brandName: cleanGeminiBrand || ocrId.brandName,
    productName: cleanGeminiProduct || ocrId.productName,
    variant: geminiId.variant || ocrId.variant,
    category: geminiId.category || ocrId.category,
    recognizableLogos:
      isFront && 'recognizable_logos' in geminiId
        ? geminiId.recognizable_logos
        : ocrId.recognizableLogos,
    packagingText: geminiId.packaging_text?.length ? geminiId.packaging_text : ocrId.packagingText,
    classifiedLines: ocrId.classifiedLines,
    confidence: geminiId.confidence || ocrId.confidence,
    evidenceSource: 'ocr_and_gemini',
  };
}

export function fuseMultimodalVerification(
  ocrBaseline: ProductVerificationResult,
  geminiData: ServerMultimodalVerifyResponse
): ProductVerificationResult {
  const frontIdentity = mergeIdentity(ocrBaseline.frontIdentity, geminiData.front_identity, true);
  const backIdentity = mergeIdentity(ocrBaseline.backIdentity, geminiData.back_identity, false);

  const brandConflict =
    Boolean(frontIdentity.brandName) &&
    Boolean(backIdentity.brandName) &&
    !brandsMatch(frontIdentity.brandName, backIdentity.brandName);
  const categoryConflict =
    Boolean(frontIdentity.category) &&
    Boolean(backIdentity.category) &&
    frontIdentity.category !== backIdentity.category;
  const variantConflict = variantsConflict(frontIdentity.variant, backIdentity.variant);

  const matchedSignals = Array.from(
    new Set([...ocrBaseline.matchedSignals, ...(geminiData.matched_signals || [])])
  );
  const conflictingSignals = Array.from(
    new Set([...ocrBaseline.conflictingSignals, ...(geminiData.conflicting_signals || [])])
  );
  if (brandConflict && !conflictingSignals.some((s) => /brand/i.test(s))) {
    conflictingSignals.push(
      `Brand conflict: Front "${frontIdentity.brandName}" vs Back "${backIdentity.brandName}"`
    );
  }
  if (categoryConflict && !conflictingSignals.some((s) => /category/i.test(s))) {
    conflictingSignals.push(
      `Category conflict: Front "${frontIdentity.category}" vs Back "${backIdentity.category}"`
    );
  }
  if (variantConflict && !conflictingSignals.some((s) => /variant/i.test(s))) {
    conflictingSignals.push(
      `Variant difference noted: Front "${frontIdentity.variant}" vs Back "${backIdentity.variant}"`
    );
  }

  let status: ProductMatchStatus = geminiData.status;
  if (brandConflict || categoryConflict || geminiData.status === 'MISMATCH_CONFIRMED') {
    status = 'MISMATCH_CONFIRMED';
  } else if (variantConflict && status === 'MATCH_CONFIRMED') {
    // Flavour/variant alone is supporting evidence; keep as POSSIBLE_MATCH rather than silent match or hard block
    status = 'POSSIBLE_MATCH';
  }

  return {
    status,
    frontIdentity,
    backIdentity,
    reason:
      status === 'MISMATCH_CONFIRMED' &&
      conflictingSignals.length > 0 &&
      geminiData.status !== 'MISMATCH_CONFIRMED'
        ? `${conflictingSignals.join('; ')}. Please upload matching front and back photos.`
        : geminiData.reason || ocrBaseline.reason,
    matchedSignals,
    conflictingSignals,
    requiresManualConfirmation:
      status === 'POSSIBLE_MATCH' || status === 'INSUFFICIENT_INFORMATION',
    canProceedToClaimAnalysis: status === 'MATCH_CONFIRMED',
    geminiUsed: true,
    geminiWarning: null,
  };
}
