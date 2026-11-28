// Upgraded PO matcher with variance % computation and improved fuzzy threshold
import type {
  ExtractedInvoice,
  POMatchResult,
  PurchaseOrder,
  Vendor,
  CheckResult,
} from "@/types/invoice";
import { AP_RULES } from "@/config/rules";

// ─── Levenshtein distance ────────────────────────────────────────────────────
function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, (_, i) =>
    Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0))
  );
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a.toLowerCase(), b.toLowerCase()) / maxLen;
}

export function matchPO(
  invoice: ExtractedInvoice,
  purchaseOrders: PurchaseOrder[],
  vendors: Vendor[]
): POMatchResult {
  const checks: CheckResult[] = [];
  const fuzzySuggestions: string[] = [];

  // ── 1. Vendor approval check ───────────────────────────────────────────────
  const vendor = vendors.find(
    (v) =>
      v.name.toLowerCase() === invoice.vendorName.toLowerCase() ||
      (invoice.vendorTaxId && v.taxId === invoice.vendorTaxId)
  );

  if (!vendor) {
    checks.push({
      checkName: "Vendor Approval",
      passed: false,
      severity: "CRITICAL",
      message: `Vendor "${invoice.vendorName}" is not in the approved vendor list`,
      details: { vendorName: invoice.vendorName },
    });
  } else {
    checks.push({
      checkName: "Vendor Approval",
      passed: true,
      severity: "INFO",
      message: `Vendor "${vendor.name}" is approved (since ${vendor.approvedSince})`,
      details: { vendorId: vendor.id },
    });
  }

  // ── 2. No PO number on invoice ────────────────────────────────────────────
  if (!invoice.poNumber) {
    // Collect open POs for this vendor as suggestions
    for (const po of purchaseOrders) {
      if (vendor && po.vendorId === vendor.id && po.status !== "CLOSED" && po.status !== "FULLY_BILLED") {
        fuzzySuggestions.push(po.poNumber);
      }
    }

    checks.push({
      checkName: "PO Number Present",
      passed: false,
      severity: "CRITICAL",
      message: "No PO number found on invoice — manual confirmation required",
      details: { suggestions: fuzzySuggestions.slice(0, AP_RULES.MAX_FUZZY_SUGGESTIONS) },
    });

    return {
      matched: false,
      exceedsBudget: false,
      fuzzySuggestions: fuzzySuggestions.slice(0, AP_RULES.MAX_FUZZY_SUGGESTIONS),
      checks,
    };
  }

  // ── 3. Exact PO match ──────────────────────────────────────────────────────
  const exactPO = purchaseOrders.find(
    (po) => po.poNumber.toLowerCase() === invoice.poNumber.toLowerCase()
  );

  if (!exactPO) {
    // Build fuzzy suggestions sorted by similarity
    const scored = purchaseOrders.map((po) => ({
      poNumber: po.poNumber,
      sim: similarity(po.poNumber, invoice.poNumber),
    }));
    scored.sort((a, b) => b.sim - a.sim);
    for (const { poNumber, sim } of scored) {
      if (sim >= AP_RULES.FUZZY_MATCH_THRESHOLD) fuzzySuggestions.push(poNumber);
    }

    checks.push({
      checkName: "PO Match",
      passed: false,
      severity: "CRITICAL",
      message: `PO "${invoice.poNumber}" not found in system${fuzzySuggestions.length > 0 ? `. Did you mean: ${fuzzySuggestions.slice(0, AP_RULES.MAX_FUZZY_SUGGESTIONS).join(", ")}?` : ""}`,
      details: { poNumber: invoice.poNumber, suggestions: fuzzySuggestions },
    });

    return {
      matched: false,
      exceedsBudget: false,
      fuzzySuggestions: fuzzySuggestions.slice(0, AP_RULES.MAX_FUZZY_SUGGESTIONS),
      checks,
    };
  }

  // ── 4. PO status check ─────────────────────────────────────────────────────
  if (exactPO.status === "FULLY_BILLED" || exactPO.status === "CLOSED") {
    checks.push({
      checkName: "PO Status",
      passed: false,
      severity: "CRITICAL",
      message: `PO ${exactPO.poNumber} is ${exactPO.status} — no further billing allowed`,
      details: { poStatus: exactPO.status },
    });
    return {
      matched: true,
      purchaseOrder: exactPO,
      vendor: vendor ?? undefined,
      cumulativeBilled: exactPO.billedAmount,
      remainingBalance: 0,
      exceedsBudget: true,
      exceedAmount: invoice.totalAmount,
      varianceAmount: invoice.totalAmount,
      variancePercent: 100,
      fuzzySuggestions: [],
      checks,
    };
  }

  // ── 5. Vendor-PO consistency ───────────────────────────────────────────────
  if (vendor && exactPO.vendorId !== vendor.id) {
    checks.push({
      checkName: "Vendor-PO Consistency",
      passed: false,
      severity: "CRITICAL",
      message: `PO ${exactPO.poNumber} belongs to a different vendor than "${invoice.vendorName}"`,
      details: { pOVendorId: exactPO.vendorId, invoiceVendorId: vendor.id },
    });
  } else if (vendor) {
    checks.push({
      checkName: "Vendor-PO Consistency",
      passed: true,
      severity: "INFO",
      message: `PO ${exactPO.poNumber} matches vendor ${vendor.name}`,
    });
  }

  // ── 6. Cumulative balance + variance computation ───────────────────────────
  const remainingBalance = exactPO.totalAmount - exactPO.billedAmount;
  const exceedsBudget = invoice.totalAmount > remainingBalance;
  const exceedAmount = exceedsBudget ? invoice.totalAmount - remainingBalance : undefined;
  const varianceAmount = exceedsBudget ? exceedAmount : undefined;
  const variancePercent = exceedsBudget && remainingBalance > 0
    ? ((invoice.totalAmount - remainingBalance) / remainingBalance) * 100
    : undefined;

  checks.push({
    checkName: "PO Match",
    passed: true,
    severity: "INFO",
    message: `Matched PO ${exactPO.poNumber} — $${exactPO.billedAmount.toLocaleString()} billed of $${exactPO.totalAmount.toLocaleString()} total`,
    details: {
      poNumber: exactPO.poNumber,
      totalAmount: exactPO.totalAmount,
      billedAmount: exactPO.billedAmount,
      remainingBalance,
    },
  });

  // Variance check: compare invoice total against remaining balance
  if (exceedsBudget && variancePercent !== undefined) {
    const isHardReject = variancePercent > AP_RULES.HARD_REJECT_OVERAGE_PERCENT;
    checks.push({
      checkName: "Budget Variance",
      passed: false,
      severity: isHardReject ? "CRITICAL" : "WARNING",
      message: isHardReject
        ? `Invoice $${invoice.totalAmount.toFixed(2)} exceeds remaining PO balance $${remainingBalance.toFixed(2)} by $${exceedAmount!.toFixed(2)} (+${variancePercent.toFixed(1)}%) — HARD REJECT threshold exceeded`
        : `Invoice $${invoice.totalAmount.toFixed(2)} exceeds remaining PO balance $${remainingBalance.toFixed(2)} by $${exceedAmount!.toFixed(2)} (+${variancePercent.toFixed(1)}%) — within review band`,
      details: {
        invoiceAmount: invoice.totalAmount,
        remainingBalance,
        exceedAmount,
        variancePercent,
        tolerancePercent: AP_RULES.TOLERANCE_PERCENT,
        hardRejectPercent: AP_RULES.HARD_REJECT_OVERAGE_PERCENT,
      },
    });
  } else if (!exceedsBudget) {
    checks.push({
      checkName: "Budget Check",
      passed: true,
      severity: "INFO",
      message: `Invoice $${invoice.totalAmount.toFixed(2)} within remaining PO balance $${remainingBalance.toFixed(2)}`,
      details: { invoiceAmount: invoice.totalAmount, remainingBalance },
    });
  }

  return {
    matched: true,
    purchaseOrder: exactPO,
    vendor: vendor ?? undefined,
    cumulativeBilled: exactPO.billedAmount,
    remainingBalance,
    exceedsBudget,
    exceedAmount,
    varianceAmount,
    variancePercent,
    fuzzySuggestions: [],
    checks,
  };
}
