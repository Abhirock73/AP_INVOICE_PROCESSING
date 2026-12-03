// Upgraded PO matcher with variance % computation and improved fuzzy threshold

import { AP_RULES } from "@/config/rules";

// ─── Levenshtein distance ────────────────────────────────────────────────────
function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) =>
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

function similarity(a, b) {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(a.toLowerCase(), b.toLowerCase()) / maxLen;
}

// Assumption: a bare "$" symbol is treated as USD (even though CAD, AUD, SGD, etc. also use "$").
const CURRENCY_SYMBOL_MAP = {
  "€": "EUR",
  "£": "GBP",
  "₹": "INR",
  "$": "USD",
};

export function normalizeCurrency(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) return "";
  if (CURRENCY_SYMBOL_MAP[trimmed]) return CURRENCY_SYMBOL_MAP[trimmed];
  return trimmed.toUpperCase();
}

function toUtcDayMs(dateStr) {
  if (!dateStr) return NaN;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr).trim());
  if (isoMatch) {
    return Date.UTC(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  }
  const parsed = Date.parse(dateStr);
  return Number.isNaN(parsed) ? NaN : parsed;
}

export function matchPO(
  invoice,
  purchaseOrders,
  vendors
) {
  const checks = [];
  const fuzzySuggestions = [];

  // ── 1. Vendor approval check ───────────────────────────────────────────────
  const vendor = vendors.find(
    (v) =>
      v.name.toLowerCase() === invoice.vendorName.toLowerCase() ||
      (invoice.vendorTaxId && v.taxId === invoice.vendorTaxId)
  );
  const vendorApproved = Boolean(vendor);

  if (!vendor) {
    checks.push({
      checkName: "Vendor Approval",
      passed: false,
      severity: "WARNING",
      message: `Vendor "${invoice.vendorName}" is not in the approved vendor list — manual approval required`,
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
      vendor: vendor ?? undefined,
      vendorApproved,
      vendorMismatch: false,
      poExpired: false,
      currencyMismatch: false,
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
      vendor: vendor ?? undefined,
      vendorApproved,
      vendorMismatch: false,
      poExpired: false,
      currencyMismatch: false,
      exceedsBudget: false,
      fuzzySuggestions: fuzzySuggestions.slice(0, AP_RULES.MAX_FUZZY_SUGGESTIONS),
      checks,
    };
  }

  // ── 4. Vendor-PO consistency ───────────────────────────────────────────────
  const vendorMismatch = Boolean(vendor && exactPO.vendorId !== vendor.id);
  if (vendorMismatch) {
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

  // ── 5. PO expiry check (invoice date after PO expiresAt) ───────────────────
  const invoiceDateMs = toUtcDayMs(invoice.invoiceDate);
  const poExpiresMs = toUtcDayMs(exactPO.expiresAt);
  const poExpired =
    !Number.isNaN(invoiceDateMs) &&
    !Number.isNaN(poExpiresMs) &&
    invoiceDateMs > poExpiresMs;

  if (exactPO.expiresAt) {
    checks.push({
      checkName: "PO Expiry",
      passed: !poExpired,
      severity: poExpired ? "WARNING" : "INFO",
      message: poExpired
        ? `Invoice date (${invoice.invoiceDate}) is after PO ${exactPO.poNumber} expiry date (${exactPO.expiresAt})`
        : `Invoice date (${invoice.invoiceDate}) is within PO ${exactPO.poNumber} validity (expires ${exactPO.expiresAt})`,
      details: { invoiceDate: invoice.invoiceDate, expiresAt: exactPO.expiresAt },
    });
  }

  // ── 6. Currency match check ────────────────────────────────────────────────
  const invoiceCurrency = normalizeCurrency(invoice.currency);
  const poCurrency = normalizeCurrency(exactPO.currency);
  const currencyMismatch = !invoiceCurrency || (Boolean(poCurrency) && invoiceCurrency !== poCurrency);

  if (poCurrency || !invoiceCurrency) {
    checks.push({
      checkName: "Currency Match",
      passed: !currencyMismatch,
      severity: currencyMismatch ? "WARNING" : "INFO",
      message: currencyMismatch
        ? `Invoice currency (${invoiceCurrency || "MISSING"}) does not match PO ${exactPO.poNumber} currency (${poCurrency || "MISSING"})`
        : `Invoice currency (${invoiceCurrency}) matches PO currency (${poCurrency})`,
      details: { invoiceCurrency, poCurrency },
    });
  }

  // ── 7. PO status check ─────────────────────────────────────────────────────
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
      vendorApproved,
      vendorMismatch,
      poExpired,
      currencyMismatch,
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

  // ── 8. Cumulative balance + variance computation ───────────────────────────
  const remainingBalance = exactPO.totalAmount - exactPO.billedAmount;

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

  if (currencyMismatch) {
    checks.push({
      checkName: "Budget Check",
      passed: false,
      severity: "WARNING",
      message: `Skipped automatic budget comparison: invoice is in ${invoiceCurrency || "MISSING"} while PO ${exactPO.poNumber} is in ${poCurrency || "MISSING"}`,
      details: { invoiceAmount: invoice.totalAmount, remainingBalance, invoiceCurrency, poCurrency },
    });

    return {
      matched: true,
      purchaseOrder: exactPO,
      vendor: vendor ?? undefined,
      vendorApproved,
      vendorMismatch,
      poExpired,
      currencyMismatch,
      cumulativeBilled: exactPO.billedAmount,
      remainingBalance,
      exceedsBudget: false,
      fuzzySuggestions: [],
      checks,
    };
  }

  const exceedsBudget = invoice.totalAmount > remainingBalance;
  const exceedAmount = exceedsBudget ? invoice.totalAmount - remainingBalance : undefined;
  const varianceAmount = exceedsBudget ? exceedAmount : undefined;
  const variancePercent = exceedsBudget && remainingBalance > 0
    ? ((invoice.totalAmount - remainingBalance) / remainingBalance) * 100
    : undefined;

  // Variance check: compare invoice total against remaining balance
  if (exceedsBudget && variancePercent !== undefined) {
    const isHardReject = variancePercent > AP_RULES.HARD_REJECT_OVERAGE_PERCENT;
    checks.push({
      checkName: "Budget Variance",
      passed: false,
      severity: isHardReject ? "CRITICAL" : "WARNING",
      message: isHardReject
        ? `Invoice $${invoice.totalAmount.toFixed(2)} exceeds remaining PO balance $${remainingBalance.toFixed(2)} by $${exceedAmount.toFixed(2)} (+${variancePercent.toFixed(1)}%) — HARD REJECT threshold exceeded`
        : `Invoice $${invoice.totalAmount.toFixed(2)} exceeds remaining PO balance $${remainingBalance.toFixed(2)} by $${exceedAmount.toFixed(2)} (+${variancePercent.toFixed(1)}%) — within review band`,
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
    vendorApproved,
    vendorMismatch,
    poExpired,
    currencyMismatch,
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
