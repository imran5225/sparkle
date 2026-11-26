import type { FrontPackParsedOcr } from '../types';
import {
  isFlavourOnlyLine,
  isLegalOrManufacturingBoilerplate,
  isNoisyOcrLine,
} from './productIdentity';

const CLAIM_PATTERNS: RegExp[] = [
  /\b(?:100%\s*)?natural\b/i,
  /\bno\s+added\s+preservatives?\b/i,
  /\bno\s+preservatives?\b/i,
  /\bpreservative[\-\s]+free\b/i,
  /\bzero\s+(?:added\s+)?sugars?\b/i,
  /\bsugar[\-\s]+free\b/i,
  /\bno\s+added\s+sugars?\b/i,
  /\blow\s+sugar\b/i,
  /\bhigh\s+protein\b/i,
  /\bprotein[\-\s]+rich\b/i,
  /\bsource\s+of\s+protein\b/i,
  /\blow\s+fat\b/i,
  /\bfat[\-\s]+free\b/i,
  /\bzero\s+trans\s*fat\b/i,
  /\btrans[\-\s]*fat[\-\s]+free\b/i,
  /\bno\s+trans\s*fat\b/i,
  /\bcholesterol[\-\s]+free\b/i,
  /\bhealthy\s*(?:snack|choice|food|option|treat)?\b/i,
  /\bguilt[\-\s]+free\b/i,
  /\brich\s+in\s+(?:vitamins?|minerals?|iron|calcium|fib(?:er|re)|antioxidants?|protein)\b/i,
  /\bgood\s+source\s+of\s+[a-z0-9\s]+\b/i,
  /\bhigh\s+in\s+fib(?:er|re)\b/i,
  /\bno\s+artificial\s+(?:colou?rs?|flavou?rs?|sweeteners?)\b/i,
  /\bno\s+added\s+(?:colou?rs?|flavou?rs?|msg)\b/i,
  /\bbaked\b[^.\n]{0,20}\bnot\s+fried\b/i,
  /\bbaked\s*(?:only|chips|snack|crisps)?\b/i,
  /\bmade\s+with\s+(?:real\s+[a-z]+|whole\s+grains?|oats|honey|millets?|fruits?)\b/i,
  /\b(?:100%\s*)?(?:whole\s+grain|whole\s+wheat|multigrain)\b/i,
  /\bgluten[\-\s]+free\b/i,
  /\blow\s+(?:sodium|salt)\b/i,
  /\b(?:usda\s+)?organic\b/i,
  /\bketo[\-\s]*(?:friendly)?\b/i,
  /\bimmunity\s*(?:boost(?:er|ing)?|support)\b/i,
  /\bheart\s*healthy\b/i,
  /\bdiabetic[\-\s]*(?:friendly)?\b/i,
  /\b0%\s*(?:sugar|trans\s*fat|cholesterol|fat)\b/i,
];

const BADGE_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'FSSAI', regex: /\bfssai\b/i },
  { label: 'USDA Organic', regex: /\busda\s+organic\b/i },
  { label: 'India Organic / Jaivik Bharat', regex: /\b(?:india\s+organic|jaivik\s+bharat)\b/i },
  { label: 'Non-GMO', regex: /\bnon[\-\s]*gmo\b/i },
  { label: 'Vegan', regex: /\b100%\s*vegan\b|\bvegan\b/i },
  { label: '100% Vegetarian', regex: /\b(?:100%\s*)?vegetarian\b/i },
  { label: 'Gluten-Free Certified', regex: /\bcertified\s+gluten[\-\s]*free\b|\bgluten[\-\s]*free\b/i },
  { label: 'Halal', regex: /\bhalal\b/i },
  { label: 'Kosher', regex: /\bkosher\b/i },
  { label: 'ISO Certified', regex: /\biso\s*[0-9]{4,5}\b/i },
];

export function parseFrontPackOcrText(rawText: string): FrontPackParsedOcr {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);

  const marketingClaims: string[] = [];
  const productDescriptions: string[] = [];
  const badgesAndCertifications: string[] = [];
  const seenLower = new Set<string>();

  const pushClaim = (candidate: string) => {
    const clean = candidate.replace(/^[\-\*\u2022·•\s]+/, '').replace(/[.!]+$/, '').trim();
    if (clean.length < 4 || clean.length > 90) return;
    const key = clean.toLowerCase();
    if (seenLower.has(key)) return;
    seenLower.add(key);
    marketingClaims.push(clean);
  };

  for (const line of lines) {
    // Detect badges
    for (const badge of BADGE_PATTERNS) {
      if (badge.regex.test(line) && !badgesAndCertifications.includes(badge.label)) {
        badgesAndCertifications.push(badge.label);
      }
    }

    // Split multi-claim lines separated by bullet, pipe, or slash
    const segments = line
      .split(/\s*[|\u2022•·\/]\s*|\s*,\s*(?=[A-Z0-9])/)
      .map((s) => s.trim())
      .filter(Boolean);

    let lineMatchedClaim = false;
    for (const seg of segments) {
      if (CLAIM_PATTERNS.some((p) => p.test(seg))) {
        pushClaim(seg);
        lineMatchedClaim = true;
      }
    }

    if (!lineMatchedClaim && CLAIM_PATTERNS.some((p) => p.test(line))) {
      pushClaim(line);
      lineMatchedClaim = true;
    }

    if (!lineMatchedClaim && line.length >= 6 && line.length <= 100) {
      productDescriptions.push(line);
    }
  }

  // Pick candidate product name: skip pure claims, badges, flavour-only lines, legal boilerplate, and noisy OCR fragments
  let productName: string | null = null;
  for (const line of lines.slice(0, 8)) {
    const isPureClaim = CLAIM_PATTERNS.some((p) => p.test(line)) && line.length < 42;
    const isBadgeOnly = /^(?:fssai|veg|non-veg|net\s*wt)/i.test(line);
    if (
      !isPureClaim &&
      !isBadgeOnly &&
      !isFlavourOnlyLine(line) &&
      !isLegalOrManufacturingBoilerplate(line) &&
      !isNoisyOcrLine(line) &&
      /[a-zA-Z]{3,}/.test(line) &&
      line.length >= 3 &&
      line.length <= 75
    ) {
      productName = line;
      break;
    }
  }

  return {
    productName,
    marketingClaims,
    productDescriptions: productDescriptions.filter((d) => d !== productName).slice(0, 8),
    badgesAndCertifications,
    unclear: lines.length === 0,
  };
}
