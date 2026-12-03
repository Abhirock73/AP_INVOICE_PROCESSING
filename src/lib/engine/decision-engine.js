// Upgraded decision engine with PO variance rules and new confidence thresholds

import { AP_RULES } from "@/config/rules";

function computeRiskScore(
  invoice,
  math,
  duplicate,
  po
) {
  let score = 0;
  const W = AP_RULES.RISK_WEIGHTS;

  if (!math.passed) score += W.mathFailed;
  if (duplicate.exactMatch || duplicate.fileHashMatch) score += W.duplicateExact;
  else if (duplicate.softMatch) score += W.duplicateSoft;
  if (!po.matched) score += W.poNotFound;
  if (po.vendorMismatch) score += W.vendorPoMismatch;
  if (po.vendorApproved === false) score += W.vendorUnapproved;
  if (po.poExpired) score += W.poExpired;
  if (po.currencyMismatch) score += W.currencyMismatch;
  if (po.exceedsBudget) score += W.overBudget;
  if (invoice.overallConfidence < AP_RULES.MIN_CONFIDENCE_THRESHOLD) score += W.lowConfidence;
  if (invoice.totalAmount > AP_RULES.MAX_AUTO_APPROVE_USD) score += W.overCap;
  // Variance within review band
  if (po.variancePercent !== undefined && po.variancePercent > AP_RULES.TOLERANCE_PERCENT) {
    score += W.varianceReview;
  }

  return Math.min(score, 100);
}

function computeStatus(
  invoice,
  math,
  duplicate,
  po,
  riskScore
) {
  // ── Hard REJECTED conditions ─────────────────────────────────────────────
  if (!math.passed) return "REJECTED";
  if (duplicate.exactMatch || duplicate.fileHashMatch) return "REJECTED";

  // PO not found (non-empty PO#) → REJECTED
  if (!po.matched && invoice.poNumber) return "REJECTED";

  // Vendor-PO mismatch (invoice vendor owns a different vendor's PO) → REJECTED
  if (po.vendorMismatch) return "REJECTED";

  // PO overage check: >15% over remaining balance → REJECTED
  if (po.exceedsBudget && po.variancePercent !== undefined && po.variancePercent > AP_RULES.HARD_REJECT_OVERAGE_PERCENT) {
    return "REJECTED";
  }

  // ── NEEDS_REVIEW conditions ───────────────────────────────────────────────
  if (po.vendorApproved === false) return "NEEDS_REVIEW";        // unknown vendor
  if (!po.matched && !invoice.poNumber) return "NEEDS_REVIEW";   // missing PO#
  if (po.poExpired) return "NEEDS_REVIEW";                       // invoice date after PO expiry
  if (po.currencyMismatch) return "NEEDS_REVIEW";                // invoice currency ≠ PO currency
  if (po.exceedsBudget) return "NEEDS_REVIEW";                    // 2–15% over
  if (po.variancePercent !== undefined && po.variancePercent > AP_RULES.TOLERANCE_PERCENT &&
      (po.varianceAmount === undefined || po.varianceAmount > AP_RULES.TOLERANCE_MAX_DOLLARS)) {
    return "NEEDS_REVIEW";
  }
  if (duplicate.softMatch) return "NEEDS_REVIEW";
  if (invoice.overallConfidence < AP_RULES.MIN_CONFIDENCE_THRESHOLD) return "NEEDS_REVIEW";
  if (invoice.totalAmount > AP_RULES.MAX_AUTO_APPROVE_USD) return "NEEDS_REVIEW";
  if (riskScore >= 20) return "NEEDS_REVIEW";

  return "AUTO_APPROVED";
}

export function runDecisionEngine(
  invoice,
  math,
  duplicate,
  po
) {
  const riskScore = computeRiskScore(invoice, math, duplicate, po);
  const status = computeStatus(invoice, math, duplicate, po, riskScore);

  // Aggregate all checks
  const allChecks = [
    ...math.checks,
    ...duplicate.checks,
    ...po.checks,
  ];

  // Global checks
  allChecks.push({
    checkName: "AI Confidence",
    passed: invoice.overallConfidence >= AP_RULES.MIN_CONFIDENCE_THRESHOLD,
    severity: invoice.overallConfidence >= AP_RULES.MIN_CONFIDENCE_THRESHOLD ? "INFO" : "WARNING",
    message: `Overall AI extraction confidence: ${(invoice.overallConfidence * 100).toFixed(0)}% (minimum: ${AP_RULES.MIN_CONFIDENCE_THRESHOLD * 100}%)`,
    details: { overallConfidence: invoice.overallConfidence },
  });

  allChecks.push({
    checkName: "Invoice Amount Cap",
    passed: invoice.totalAmount <= AP_RULES.MAX_AUTO_APPROVE_USD,
    severity: invoice.totalAmount > AP_RULES.MAX_AUTO_APPROVE_USD ? "WARNING" : "INFO",
    message: invoice.totalAmount <= AP_RULES.MAX_AUTO_APPROVE_USD
      ? `Invoice $${invoice.totalAmount.toFixed(2)} within auto-approve cap of $${AP_RULES.MAX_AUTO_APPROVE_USD.toLocaleString()}`
      : `Invoice $${invoice.totalAmount.toFixed(2)} exceeds auto-approve cap of $${AP_RULES.MAX_AUTO_APPROVE_USD.toLocaleString()} — requires human review`,
    details: { totalAmount: invoice.totalAmount, cap: AP_RULES.MAX_AUTO_APPROVE_USD },
  });

  const failedCritical = allChecks.filter((c) => !c.passed && c.severity === "CRITICAL");
  const failedWarnings = allChecks.filter((c) => !c.passed && c.severity === "WARNING");

  return {
    status,
    riskScore,
    checks: allChecks,
    mathResult: math,
    duplicateResult: duplicate,
    poMatchResult: po,
    failedCritical,
    failedWarnings,
  };
}
