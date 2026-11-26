import type {
  FrontPackParsedOcr,
  HealthProfileOption,
  LieDetectorAlternativeItem,
  LieDetectorAttentionRow,
  LieDetectorAuditReport,
  LieDetectorClaimRow,
  LieDetectorClaimVerdict,
  LieDetectorNutritionRow,
  OcrExtractionResult,
  ProductMatchStatus,
  ProductVerificationResult,
} from '../types';
import { buildOfflineFoodHealthReport } from './foodHealthBuilder';
import { evaluateMultiSignalProductMatch } from './productIdentity';

export interface ProductMatchCheckResult {
  isMatch: boolean;
  status: ProductMatchStatus;
  frontProductName: string | null;
  backProductName: string | null;
  mismatchReason: string | null;
  verification: ProductVerificationResult;
}

export function checkFrontBackProductMatch(
  frontOcr: OcrExtractionResult,
  frontParsed: FrontPackParsedOcr,
  backOcr: OcrExtractionResult,
  manualConfirmed = false
): ProductMatchCheckResult {
  const verification = evaluateMultiSignalProductMatch(frontOcr, frontParsed, backOcr);
  const frontDisplay =
    [verification.frontIdentity.brandName, verification.frontIdentity.productName, verification.frontIdentity.variant]
      .filter(Boolean)
      .join(' · ') || null;
  const backDisplay =
    [verification.backIdentity.brandName, verification.backIdentity.productName, verification.backIdentity.variant]
      .filter(Boolean)
      .join(' · ') || null;

  const isMatch =
    verification.status === 'MATCH_CONFIRMED' ||
    (manualConfirmed && verification.status !== 'MISMATCH_CONFIRMED');

  return {
    isMatch,
    status: verification.status,
    frontProductName: frontDisplay,
    backProductName: backDisplay,
    mismatchReason: isMatch ? null : verification.reason,
    verification,
  };
}

function numFromCell(val: string | null | undefined): number | null {
  if (!val) return null;
  const m = val.replace(/,/g, '.').match(/([0-9]+(?:\.[0-9]+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

function findNutrientValue(
  rows: LieDetectorNutritionRow[],
  nutrient: LieDetectorNutritionRow['nutrient']
): { amount: number; display: string; basis: string } | null {
  const row = rows.find((r) => r.nutrient === nutrient);
  if (!row || row.amount === 'Not Disclosed') return null;
  const n = numFromCell(row.amount);
  if (n === null) return null;
  return { amount: n, display: row.amount, basis: row.reference_basis };
}

function evaluateClaimOffline(
  claim: string,
  backOcr: OcrExtractionResult,
  nutritionRows: LieDetectorNutritionRow[],
  additives: ReturnType<typeof buildOfflineFoodHealthReport>['ingredients_section']['preservatives_and_additives']
): LieDetectorClaimRow {
  const lower = claim.toLowerCase();
  const ingItems = backOcr.sections.ingredients.items;
  const hasIngredients = ingItems.length > 0;
  const ingText = ingItems.join(', ');
  const combinedBack = `${ingText} ${backOcr.rawText}`.toLowerCase();

  // 1. No Added Preservatives / No Preservatives
  if (/\b(?:no\s+(?:added\s+)?preservatives?|preservative[\-\s]+free)\b/i.test(lower)) {
    const preservatives = additives.filter((a) => /preservative/i.test(a.category_type));
    if (preservatives.length > 0) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Back label lists: ${preservatives.map((p) => (p.code ? `${p.name} (${p.code})` : p.name)).join(', ')}.`,
        verdict: 'Misleading',
        explanation:
          'The ingredients list on the back explicitly includes preservative additive(s), contradicting the front-pack claim.',
      };
    }
    if (hasIngredients) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Ingredients list (${ingItems.slice(0, 6).join(', ')}${ingItems.length > 6 ? '...' : ''}) shows no listed synthetic preservatives.`,
        verdict: 'Supported',
        explanation:
          'No common preservative ingredients or preservative E/INS codes appear in the readable back-pack ingredients list.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Ingredients list could not be cleanly extracted from the back image.',
      verdict: 'Unverifiable',
      explanation: 'Full ingredient text is required to verify whether preservatives are present.',
    };
  }

  // 2. No Artificial Colours / Flavours
  if (/\bno\s+(?:artificial|added)\s+(?:colou?rs?|flavou?rs?)\b/i.test(lower)) {
    const syntheticColors = additives.filter((a) => /artificial\s+color/i.test(a.category_type));
    const hasArtificialFlavourText = /\bartificial\s+(?:flavou?r|colou?r)/i.test(combinedBack);
    if (syntheticColors.length > 0 || hasArtificialFlavourText) {
      const evParts = [
        ...syntheticColors.map((c) => (c.code ? `${c.name} (${c.code})` : c.name)),
        ...(hasArtificialFlavourText ? ['Artificial flavour/colour statement in ingredients'] : []),
      ];
      return {
        marketing_claim: claim,
        back_pack_evidence: `Back label lists: ${evParts.join(', ')}.`,
        verdict: 'Misleading',
        explanation:
          'Artificial colorant or flavor ingredients appear on the back label, conflicting with the front claim.',
      };
    }
    if (hasIngredients) {
      return {
        marketing_claim: claim,
        back_pack_evidence: 'No synthetic dye E/INS codes or artificial colour/flavour statements found in back ingredients.',
        verdict: 'Supported',
        explanation: 'The readable ingredients list does not contain declared artificial colours or flavours.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Ingredients text was unreadable.',
      verdict: 'Unverifiable',
      explanation: 'Cannot confirm absence of artificial colours or flavours without readable ingredients.',
    };
  }

  // 3. Zero Sugar / Sugar Free
  if (/\b(?:zero\s+(?:added\s+)?sugars?|sugar[\-\s]+free|0%\s*sugar)\b/i.test(lower) && !/\bno\s+added\s+sugars?\b/i.test(lower)) {
    const totalSugar = findNutrientValue(nutritionRows, 'Total Sugar');
    const sugarAliases = ingItems.filter((i) =>
      /\b(?:sugar|glucose\s+syrup|invert|fructose|honey|jaggery|dextrose|maltodextrin|corn\s+syrup)\b/i.test(i)
    );
    if ((totalSugar && totalSugar.amount > 0.5) || sugarAliases.length > 0) {
      return {
        marketing_claim: claim,
        back_pack_evidence: [
          totalSugar ? `Total Sugar: ${totalSugar.display} (${totalSugar.basis})` : null,
          sugarAliases.length > 0 ? `Ingredients include: ${sugarAliases.join(', ')}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        verdict: 'Misleading',
        explanation:
          'Standard "sugar-free" criteria require <=0.5 g sugar per 100 g/ml; the back label shows higher sugar or sugar ingredients.',
      };
    }
    if (totalSugar && totalSugar.amount <= 0.5 && hasIngredients) {
      const hasSweetener = additives.some((a) => /sweetener/i.test(a.category_type));
      return {
        marketing_claim: claim,
        back_pack_evidence: `Total Sugar: ${totalSugar.display} (${totalSugar.basis}).${hasSweetener ? ' Uses non-sugar sweetener(s).' : ''}`,
        verdict: 'Supported',
        explanation: 'Nutrition facts confirm <=0.5 g sugar per 100 g / serving and no caloric sugar ingredients.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Sugar nutrition row or ingredients not clearly readable.',
      verdict: 'Unverifiable',
      explanation: 'Insufficient readable sugar data on the back label to verify a zero-sugar claim.',
    };
  }

  // 4. No Added Sugar
  if (/\bno\s+added\s+sugars?\b/i.test(lower)) {
    const addedSugar = findNutrientValue(nutritionRows, 'Added Sugar');
    const totalSugar = findNutrientValue(nutritionRows, 'Total Sugar');
    const addedSugarIngredients = ingItems.filter((i) =>
      /\b(?:sugar|cane\s+sugar|invert\s+syrup|liquid\s+glucose|glucose\s+syrup|corn\s+syrup|honey|jaggery|molasses|maltodextrin|dextrose|fruit\s+juice\s+concentrate)\b/i.test(i)
    );
    if (addedSugarIngredients.length > 0 || (addedSugar && addedSugar.amount > 0.5)) {
      return {
        marketing_claim: claim,
        back_pack_evidence: [
          addedSugar ? `Added Sugar: ${addedSugar.display} (${addedSugar.basis})` : null,
          addedSugarIngredients.length > 0 ? `Sweeteners in ingredients: ${addedSugarIngredients.join(', ')}` : null,
        ]
          .filter(Boolean)
          .join(' · '),
        verdict: 'Misleading',
        explanation:
          'Added sugar or caloric syrup/sweetener ingredients appear on the back label, contradicting "No Added Sugar".',
      };
    }
    if (hasIngredients && ((addedSugar && addedSugar.amount <= 0.5) || totalSugar)) {
      if (totalSugar && totalSugar.amount > 5) {
        return {
          marketing_claim: claim,
          back_pack_evidence: `No added sugar ingredients listed; Total Sugar is ${totalSugar.display} (${totalSugar.basis}) from naturally occurring sources.`,
          verdict: 'Partially true',
          explanation:
            '"No Added Sugar" does not mean sugar-free — no refined sugar was added, though naturally occurring sugars remain.',
        };
      }
      return {
        marketing_claim: claim,
        back_pack_evidence: `Added Sugar: ${addedSugar?.display ?? '0 g'}; no added sugar ingredients found.`,
        verdict: 'Supported',
        explanation: 'No added sugars or syrups appear in the ingredients list.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Ingredients or Added Sugar row not clearly readable.',
      verdict: 'Unverifiable',
      explanation: 'Could not read both the complete ingredients list and sugar breakdown.',
    };
  }

  // 5. High Protein
  if (/\b(?:high\s+protein|protein[\-\s]+rich|source\s+of\s+protein)\b/i.test(lower)) {
    const protein = findNutrientValue(nutritionRows, 'Protein');
    const energy = findNutrientValue(nutritionRows, 'Energy');
    if (!protein) {
      return {
        marketing_claim: claim,
        back_pack_evidence: 'Protein value was not clearly extracted from the nutrition table.',
        verdict: 'Unverifiable',
        explanation: 'Protein grams and reference basis are needed to evaluate a protein claim.',
      };
    }
    const isPer100 = /100/i.test(protein.basis);
    const pctEnergy =
      energy && energy.amount > 0 && protein.basis === energy.basis
        ? Math.round(((protein.amount * 4) / energy.amount) * 100)
        : null;
    if ((isPer100 && protein.amount >= 10) || (pctEnergy !== null && pctEnergy >= 20)) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Protein: ${protein.display} (${protein.basis})${pctEnergy !== null ? ` (~${pctEnergy}% of energy)` : ''}.`,
        verdict: 'Supported',
        explanation: 'Meets typical "high protein" thresholds (>=10 g/100 g or >=20% of total energy from protein).',
      };
    }
    if ((isPer100 && protein.amount >= 5) || (pctEnergy !== null && pctEnergy >= 12)) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Protein: ${protein.display} (${protein.basis})${pctEnergy !== null ? ` (~${pctEnergy}% of energy)` : ''}.`,
        verdict: 'Partially true',
        explanation: 'Provides a moderate source of protein, though below common "High Protein" thresholds (typically >=20% of energy or >=10 g/100 g).',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: `Protein: ${protein.display} (${protein.basis})${pctEnergy !== null ? ` (~${pctEnergy}% of energy)` : ''}.`,
      verdict: 'Misleading',
      explanation: 'Protein content is too low relative to total weight or calories to substantiate a "High Protein" claim.',
    };
  }

  // 6. Low Fat / Fat Free
  if (/\b(?:low\s+fat|fat[\-\s]+free|0%\s*fat)\b/i.test(lower)) {
    const fat = findNutrientValue(nutritionRows, 'Total Fat');
    if (!fat) {
      return {
        marketing_claim: claim,
        back_pack_evidence: 'Total Fat value was not clearly readable on the back label.',
        verdict: 'Unverifiable',
        explanation: 'Total Fat per 100 g or serving is required to evaluate this claim.',
      };
    }
    const isPer100 = /100/i.test(fat.basis);
    const wantsFatFree = /\b(?:fat[\-\s]+free|0%\s*fat)\b/i.test(lower);
    if ((wantsFatFree && fat.amount <= 0.5) || (!wantsFatFree && isPer100 && fat.amount <= 3)) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Total Fat: ${fat.display} (${fat.basis}).`,
        verdict: 'Supported',
        explanation: 'Nutrition values fall within standard low-fat / fat-free thresholds.',
      };
    }
    if (!wantsFatFree && isPer100 && fat.amount <= 8) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Total Fat: ${fat.display} (${fat.basis}).`,
        verdict: 'Partially true',
        explanation: 'Fat is moderate rather than strictly low-fat (typically <=3 g per 100 g for solid foods).',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: `Total Fat: ${fat.display} (${fat.basis}).`,
      verdict: 'Misleading',
      explanation: 'Measured fat content exceeds standard low-fat or fat-free criteria.',
    };
  }

  // 7. Zero Trans Fat
  if (/\b(?:zero\s+trans\s*fat|trans[\-\s]*fat[\-\s]+free|no\s+trans\s*fat)\b/i.test(lower)) {
    const trans = findNutrientValue(nutritionRows, 'Trans Fat');
    const hasHydrogenated = /\bhydrogenated\b/i.test(combinedBack);
    if (hasHydrogenated || (trans && trans.amount > 0.2)) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `${trans ? `Trans Fat: ${trans.display} (${trans.basis}). ` : ''}${hasHydrogenated ? 'Contains hydrogenated oil.' : ''}`.trim(),
        verdict: 'Misleading',
        explanation: 'Label reports trans fat >0.2 g or hydrogenated fats.',
      };
    }
    if (trans && trans.amount <= 0.2) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Trans Fat: ${trans.display} (${trans.basis}).`,
        verdict: 'Supported',
        explanation: 'Declared trans fat is at or near zero on the nutrition panel.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Trans fat value was not readable in the nutrition table.',
      verdict: 'Unverifiable',
      explanation: 'Trans fat figure is needed to verify this claim.',
    };
  }

  // 8. High Fibre / Rich in Fibre
  if (/\bfib(?:er|re)\b/i.test(lower)) {
    const fibre = findNutrientValue(nutritionRows, 'Fibre');
    if (!fibre) {
      return {
        marketing_claim: claim,
        back_pack_evidence: 'Dietary Fibre row not disclosed or unreadable.',
        verdict: 'Unverifiable',
        explanation: 'Cannot verify fibre content without a disclosed Dietary Fibre figure.',
      };
    }
    if (/100/i.test(fibre.basis) && fibre.amount >= 6) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Dietary Fibre: ${fibre.display} (${fibre.basis}).`,
        verdict: 'Supported',
        explanation: 'Meets typical high-fibre benchmarks (>=6 g per 100 g).',
      };
    }
    if (/100/i.test(fibre.basis) && fibre.amount >= 3) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Dietary Fibre: ${fibre.display} (${fibre.basis}).`,
        verdict: 'Partially true',
        explanation: 'Provides a source of fibre (3–5.9 g/100 g), though below high-fibre thresholds (>=6 g/100 g).',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: `Dietary Fibre: ${fibre.display} (${fibre.basis}).`,
      verdict: 'Misleading',
      explanation: 'Fibre amount is low relative to standard high-fibre claim levels.',
    };
  }

  // 9. Whole Grain / Multigrain / Made with Real Fruit
  if (/\b(?:whole\s+grain|whole\s+wheat|multigrain|real\s+fruit|made\s+with)\b/i.test(lower)) {
    if (!hasIngredients) {
      return {
        marketing_claim: claim,
        back_pack_evidence: 'Ingredients list unreadable.',
        verdict: 'Unverifiable',
        explanation: 'Full ingredient order and percentages are needed to check grain/fruit share.',
      };
    }
    const firstIng = (ingItems[0] || '').toLowerCase();
    const hasMaidaFirst = /\b(?:refined\s+wheat\s+flour|maida|sugar)\b/i.test(firstIng);
    if (hasMaidaFirst) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `First ingredient is "${ingItems[0]}". Full list: ${ingItems.slice(0, 5).join(', ')}.`,
        verdict: 'Partially true',
        explanation:
          'Even if whole grains or fruit powder appear later, the primary base ingredient is refined flour or sugar.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: `Ingredients begin with: ${ingItems.slice(0, 4).join(', ')}.`,
      verdict: 'Supported',
      explanation: 'Primary ingredients align with the front-pack grain/ingredient highlight.',
    };
  }

  // 10. Baked Not Fried
  if (/\bbaked\b/i.test(lower)) {
    const fat = findNutrientValue(nutritionRows, 'Total Fat');
    const hasPalmOil = /\bpalm/i.test(combinedBack);
    if (fat && /100/i.test(fat.basis) && fat.amount >= 15) {
      return {
        marketing_claim: claim,
        back_pack_evidence: `Total Fat: ${fat.display} (${fat.basis})${hasPalmOil ? '; contains palm oil' : ''}.`,
        verdict: 'Partially true',
        explanation:
          'While baking avoids deep-frying, the product still contains substantial added fat, so "baked" does not automatically mean low-fat.',
      };
    }
    return {
      marketing_claim: claim,
      back_pack_evidence: 'Cooking method (baked vs fried) is a manufacturing claim not independently verified in the ingredients table.',
      verdict: 'Unverifiable',
      explanation: 'Back-pack nutrition/ingredients do not confirm manufacturing process alone, though fat levels appear moderate/unverified.',
    };
  }

  // 11. 100% Natural / Healthy Snack / Guilt Free / Organic / Rich in Vitamins
  const totalSugar = findNutrientValue(nutritionRows, 'Total Sugar');
  const sodium = findNutrientValue(nutritionRows, 'Sodium');
  const hasSyntheticAdditives = additives.some((a) =>
    /artificial|preservative|flavor\s+enhancer/i.test(a.category_type)
  );
  if (
    (/\b(?:100%\s*natural|healthy|guilt[\-\s]+free)\b/i.test(lower) &&
      (hasSyntheticAdditives ||
        (totalSugar && totalSugar.amount >= 20) ||
        (sodium && sodium.amount >= 600)))
  ) {
    return {
      marketing_claim: claim,
      back_pack_evidence: [
        hasSyntheticAdditives
          ? `Synthetic additives detected: ${additives.slice(0, 3).map((a) => a.name).join(', ')}`
          : null,
        totalSugar ? `Total Sugar: ${totalSugar.display}` : null,
        sodium ? `Sodium: ${sodium.display}` : null,
      ]
        .filter(Boolean)
        .join(' · '),
      verdict: 'Misleading',
      explanation:
        'High sugar/sodium or synthetic additives on the back label conflict with an overall "natural" or "healthy" impression.',
    };
  }

  return {
    marketing_claim: claim,
    back_pack_evidence:
      'Back label does not contain independent certification or quantitative evidence for this broad claim.',
    verdict: 'Unverifiable',
    explanation:
      'Absence of contradiction on the back label does not confirm broad claims like "natural", "organic", or "healthy" without specific supporting data.',
  };
}

export function buildOfflineLieDetectorAudit(
  frontOcr: OcrExtractionResult,
  frontParsed: FrontPackParsedOcr,
  backOcr: OcrExtractionResult,
  profiles: HealthProfileOption[] = ['None'],
  verificationOverride?: ProductVerificationResult | null,
  manualConfirmed = false
): LieDetectorAuditReport {
  const matchCheck = verificationOverride
    ? {
        isMatch:
          verificationOverride.status === 'MATCH_CONFIRMED' ||
          (manualConfirmed && verificationOverride.status !== 'MISMATCH_CONFIRMED'),
        status: verificationOverride.status,
        frontProductName:
          [
            verificationOverride.frontIdentity.brandName,
            verificationOverride.frontIdentity.productName,
            verificationOverride.frontIdentity.variant,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        backProductName:
          [
            verificationOverride.backIdentity.brandName,
            verificationOverride.backIdentity.productName,
            verificationOverride.backIdentity.variant,
          ]
            .filter(Boolean)
            .join(' · ') || null,
        mismatchReason: verificationOverride.reason,
        verification: verificationOverride,
      }
    : checkFrontBackProductMatch(frontOcr, frontParsed, backOcr, manualConfirmed);
  const backHealthReport = buildOfflineFoodHealthReport(backOcr, profiles);

  const productName =
    [
      matchCheck.verification.frontIdentity.brandName ||
        matchCheck.verification.backIdentity.brandName,
      matchCheck.verification.frontIdentity.productName ||
        matchCheck.verification.backIdentity.productName,
      matchCheck.verification.frontIdentity.variant ||
        matchCheck.verification.backIdentity.variant,
    ]
      .filter(Boolean)
      .join(' ') ||
    frontParsed.productName ||
    backHealthReport.overall_assessment.product_name ||
    'Scanned Packaged Food';

  const nutritionRows: LieDetectorNutritionRow[] = backHealthReport.nutrition_section.rows.map(
    (r) => {
      const nutrientName: LieDetectorNutritionRow['nutrient'] =
        r.nutrient === 'Dietary Fibre' ? 'Fibre' : r.nutrient;

      if (r.per_100g && r.per_serving) {
        return {
          nutrient: nutrientName,
          amount: `${r.per_100g} (${r.per_serving} / serving)`,
          reference_basis: 'Per 100 g & Per serving',
          uncertain: r.uncertain,
        };
      }
      if (r.per_100g) {
        return {
          nutrient: nutrientName,
          amount: r.per_100g,
          reference_basis: 'Per 100 g',
          uncertain: r.uncertain,
        };
      }
      if (r.per_serving) {
        return {
          nutrient: nutrientName,
          amount: r.per_serving,
          reference_basis: backHealthReport.nutrition_section.serving_size
            ? `Per serving (${backHealthReport.nutrition_section.serving_size})`
            : 'Per serving',
          uncertain: r.uncertain,
        };
      }
      if (r.per_package) {
        return {
          nutrient: nutrientName,
          amount: r.per_package,
          reference_basis: 'Per package',
          uncertain: r.uncertain,
        };
      }
      return {
        nutrient: nutrientName,
        amount: 'Not Disclosed',
        reference_basis: 'Not Disclosed',
        uncertain: false,
      };
    }
  );

  const claims: LieDetectorClaimRow[] = matchCheck.isMatch
    ? frontParsed.marketingClaims.map((claim) =>
        evaluateClaimOffline(
          claim,
          backOcr,
          nutritionRows,
          backHealthReport.ingredients_section.preservatives_and_additives
        )
      )
    : [];

  const supportedCount = claims.filter((c) => c.verdict === 'Supported').length;
  const partiallyCount = claims.filter((c) => c.verdict === 'Partially true').length;
  const misleadingCount = claims.filter((c) => c.verdict === 'Misleading').length;
  const unverifiableCount = claims.filter((c) => c.verdict === 'Unverifiable').length;

  const noClaimsDetected = matchCheck.isMatch && claims.length === 0;

  let summaryExplanation = '';
  if (!matchCheck.isMatch) {
    summaryExplanation = matchCheck.mismatchReason || 'Front and back photos could not be matched.';
  } else if (noClaimsDetected) {
    summaryExplanation =
      'No identifiable marketing or nutrition claims were detected on the front-of-pack image. Back-pack ingredients, nutrition, and alternatives are still analyzed below.';
  } else {
    summaryExplanation = `Evaluated ${claims.length} front-pack claim${claims.length === 1 ? '' : 's'} against back-pack evidence: ${supportedCount} supported, ${partiallyCount} partially true, ${misleadingCount} misleading, and ${unverifiableCount} unverifiable.`;
  }

  const attentionItems: LieDetectorAttentionRow[] = backHealthReport.attention_section.items.map(
    (item) => ({
      ingredient: item.ingredient,
      why_attention: `${item.why_attention} (Depends on: ${item.depends_on})`,
      possible_health_concern: item.possible_health_concern,
      evidence_note: `${item.evidence_level} · ${item.evidence_reference}`,
    })
  );

  const alternatives: LieDetectorAlternativeItem[] = backHealthReport.alternatives_section.items.map(
    (alt) => ({
      name: alt.name,
      why_better: alt.why_better,
      concern_addressed: alt.concern_addressed,
      what_to_check: alt.what_to_check,
    })
  );

  const ocrWarnings: string[] = [...backHealthReport.overall_assessment.uncertain_ocr_warnings];
  if (frontOcr.hasText && frontOcr.confidence < 60) {
    ocrWarnings.unshift(
      `Front-pack OCR confidence is low (${frontOcr.confidence}%). Verify detected marketing claims via "View Extracted Text".`
    );
  }

  return {
    source: 'offline_ocr_only',
    product_match: {
      is_match: matchCheck.isMatch,
      status: matchCheck.status,
      front_product_name: matchCheck.frontProductName,
      back_product_name: matchCheck.backProductName,
      mismatch_reason: matchCheck.mismatchReason,
    },
    overall_assessment: {
      product_name: productName,
      total_claims: claims.length,
      supported_count: supportedCount,
      partially_true_count: partiallyCount,
      misleading_count: misleadingCount,
      unverifiable_count: unverifiableCount,
      no_claims_detected: noClaimsDetected,
      summary_explanation: summaryExplanation,
    },
    claims,
    ingredients_section: backHealthReport.ingredients_section,
    nutrition_section: {
      serving_size: backHealthReport.nutrition_section.serving_size,
      servings_per_pack: backHealthReport.nutrition_section.servings_per_pack,
      rows: nutritionRows,
    },
    attention_section: {
      items: attentionItems,
      all_clear_note: backHealthReport.attention_section.all_clear_note,
    },
    alternatives_section: {
      items: alternatives,
    },
    allergens_detected: backHealthReport.allergens_detected,
    ocr_warnings: ocrWarnings,
    guidance_disclaimer:
      'Claim comparison is based strictly on legible front and back packaging text. Not medical or legal advice.',
  };
}
