// Centralized AP policy thresholds — single source of truth for all checks
// UPGRADED: new tolerance, overage, and confidence thresholds

export const AP_RULES = {
  // ── Invoice variance against PO ──────────────────────────────────────────
  TOLERANCE_PERCENT: 2.0,          // 2% max auto-approval variance against PO
  TOLERANCE_MAX_DOLLARS: 50.0,     // $50 absolute dollar cap on that tolerance
  HARD_REJECT_OVERAGE_PERCENT: 15.0, // >15% over remaining balance → REJECTED
                                     // 2%–15% → NEEDS_REVIEW

  // ── Math verification (internal invoice arithmetic) ──────────────────────
  LINE_ITEM_TOLERANCE_PERCENT: 2.0,
  TOTAL_TOLERANCE_PERCENT: 0.5,
  ABSOLUTE_ROUNDING_FLOOR_USD: 0.50,
  MAX_ROUNDING_ERROR_USD: 0.02,

  // ── Budget caps ───────────────────────────────────────────────────────────
  MAX_AUTO_APPROVE_USD: 50_000,
  MIN_INVOICE_AMOUNT_USD: 1.0,

  // ── AI confidence thresholds ─────────────────────────────────────────────
  MIN_CONFIDENCE_THRESHOLD: 0.78,  // any critical field below this → NEEDS_REVIEW
  MIN_FIELD_CONFIDENCE: 0.78,
  MIN_OVERALL_CONFIDENCE: 0.78,

  // ── Duplicate detection ──────────────────────────────────────────────────
  DUPLICATE_WINDOW_DAYS: 90,
  SOFT_DUPLICATE_AMOUNT_TOLERANCE_PERCENT: 1.0,
  SOFT_DUPLICATE_DATE_TOLERANCE_DAYS: 3,

  // ── PO matching ──────────────────────────────────────────────────────────
  FUZZY_MATCH_THRESHOLD: 0.65,
  MAX_FUZZY_SUGGESTIONS: 3,

  // ── Risk scoring weights (capped at 100) ─────────────────────────────────
  RISK_WEIGHTS: {
    mathFailed: 30,
    duplicateExact: 40,
    duplicateSoft: 20,
    poNotFound: 25,
    vendorPoMismatch: 35,
    vendorUnapproved: 20,
    poExpired: 20,
    currencyMismatch: 20,
    overBudget: 35,
    lowConfidence: 15,
    overCap: 10,
    varianceReview: 15,
  },

  // ── Stage names (for SSE events) ────────────────────────────────────────
  STAGES: [
    "AI Extraction",
    "Math Verification",
    "Duplicate Check",
    "PO Matching",
    "Decision Engine",
  ] ,
} ;

