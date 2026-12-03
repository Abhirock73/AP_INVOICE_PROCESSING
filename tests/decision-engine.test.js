// Upgraded Vitest suite covering all 5 scenarios + upgraded edge rules
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { promises as fs } from "fs";
import os from "os";
import path from "path";
import { verifyMath } from "@/lib/engine/math-verifier";
import { checkDuplicates } from "@/lib/engine/duplicate-checker";
import { matchPO, normalizeCurrency } from "@/lib/engine/po-matcher";
import { runDecisionEngine } from "@/lib/engine/decision-engine";
import {
  saveRun,
  getRunById,
  getAllPOs,
  applyHumanOverride,
} from "@/lib/storage/repository";
import { PATCH as patchRunOverride } from "@/app/api/runs/[id]/route";

import { SEED_VENDORS, SEED_PURCHASE_ORDERS, SEED_RUNS } from "@/config/seed-data";
import { AP_RULES } from "@/config/rules";

// ─── Fixtures ─────────────────────────────────────────────────────────────────
function makeInvoice(overrides = {}) {
  return {
    invoiceNumber: "INV-TEST-001",
    invoiceDate: "2026-11-25",
    dueDate: "2026-12-25",
    vendorName: "Acme Cloud Systems Inc.",
    vendorTaxId: "12-3456789",
    poNumber: "PO-2026-1001",
    lineItems: [
      { description: "Cloud Compute", quantity: 500, unitPrice: 5.00, total: 2500.00, confidence: 0.98 },
      { description: "Managed K8s", quantity: 1, unitPrice: 1200.00, total: 1200.00, confidence: 0.97 },
      { description: "Support Tier", quantity: 1, unitPrice: 550.00, total: 550.00, confidence: 0.96 },
    ],
    subtotal: 4250.00,
    taxAmount: 0.00,
    totalAmount: 4250.00,
    currency: "USD",
    paymentTerms: "NET30",
    overallConfidence: 0.97,
    extractionNotes: "Clean text PDF",
    ...overrides,
  };
}

function makeRun(overrides = {}) {
  const inv = makeInvoice();
  return {
    id: "run-fixture-001",
    createdAt: new Date().toISOString(),
    fileName: "test.pdf",
    fileHash: "test-hash-001",
    extracted: inv,
    decisionResult: {
      status: "AUTO_APPROVED",
      riskScore: 5,
      checks: [],
      mathResult: { computedSubtotal: 4250, computedTotal: 4250, declaredTotal: 4250, deltaAmount: 0, deltaPercent: 0, passed: true, checks: [] },
      duplicateResult: { isDuplicate: false, exactMatch: false, softMatch: false, fileHashMatch: false, fileHash: "test-hash-001", checks: [] },
      poMatchResult: { matched: true, exceedsBudget: false, fuzzySuggestions: [], checks: [] },
      failedCritical: [],
      failedWarnings: [],
    },
    aiSummary: { executiveSummary: "", recommendedAction: "" },
    stageTiming: {},
    finalStatus: "AUTO_APPROVED",
    ...overrides,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// 1. Math Verifier
// ═══════════════════════════════════════════════════════════════════════════

describe("Math Verifier", () => {
  it("passes on correct invoice (Scenario 1 — happy path)", () => {
    const result = verifyMath(makeInvoice());
    expect(result.passed).toBe(true);
    expect(result.deltaAmount).toBeLessThanOrEqual(0.50);
  });

  it("fails when line item qty×unit ≠ declared total", () => {
    const inv = makeInvoice({
      lineItems: [
        { description: "Cloud Compute", quantity: 500, unitPrice: 5.00, total: 9999.00, confidence: 0.9 }, // wrong
        { description: "Managed K8s", quantity: 1, unitPrice: 1200.00, total: 1200.00, confidence: 0.9 },
        { description: "Support Tier", quantity: 1, unitPrice: 550.00, total: 550.00, confidence: 0.9 },
      ],
    });
    const result = verifyMath(inv);
    const lineCheck = result.checks.find((c) => c.checkName.startsWith("Line Item #1"));
    expect(lineCheck?.passed).toBe(false);
  });

  it("fails when subtotal + tax ≠ total (Scenario 3 — surcharge)", () => {
    const inv = makeInvoice({
      subtotal: 2725.00,
      taxAmount: 0.00,
      totalAmount: 2500.00, // wrong intentionally
    });
    const result = verifyMath(inv);
    const totalCheck = result.checks.find((c) => c.checkName === "Subtotal + Tax = Total");
    expect(totalCheck?.passed).toBe(false);
    expect(result.passed).toBe(false);
  });

  it("allows minor rounding (< $0.50 floor) without failing", () => {
    const result = verifyMath(makeInvoice({ totalAmount: 4250.49 }));
    const totalCheck = result.checks.find((c) => c.checkName === "Subtotal + Tax = Total");
    expect(totalCheck?.passed).toBe(true);
  });

  it("detects hidden fees when total exceeds line+tax", () => {
    const inv = makeInvoice({ subtotal: 2500, taxAmount: 0, totalAmount: 2725 });
    const result = verifyMath(inv);
    const hiddenFee = result.checks.find((c) => c.checkName === "Hidden Fee Detection");
    expect(hiddenFee?.passed).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 2. Duplicate Checker
// ═══════════════════════════════════════════════════════════════════════════

describe("Duplicate Checker", () => {
  it("clean when no runs exist", () => {
    const result = checkDuplicates(makeInvoice(), "newhash", []);
    expect(result.isDuplicate).toBe(false);
    expect(result.exactMatch).toBe(false);
  });

  it("Scenario 4 — detects exact INV-88412 duplicate from seed run", () => {
    const invoice = makeInvoice({
      invoiceNumber: "INV-88412",
      vendorName: "Northstar Logistics LLC",
    });
    const result = checkDuplicates(invoice, "different-file-hash", SEED_RUNS);
    expect(result.exactMatch).toBe(true);
    expect(result.isDuplicate).toBe(true);
    expect(result.matchedRunId).toBe("run-seed-dup-88412");
  });

  it("detects file hash duplicate (same bytes, different name)", () => {
    const sameHash = "sha256-abc123-unique-hash";
    const existingRun = makeRun({ fileHash: sameHash });
    const invoice = makeInvoice({ invoiceNumber: "INV-BRAND-NEW" });
    const result = checkDuplicates(invoice, sameHash, [existingRun]);
    expect(result.fileHashMatch).toBe(true);
    expect(result.isDuplicate).toBe(true);
  });

  it("detects soft duplicate (same vendor + amount ±1% + date ±3d)", () => {
    const existingRun = makeRun({
      extracted: makeInvoice({ invoiceNumber: "INV-OLD-123", invoiceDate: "2026-11-23", totalAmount: 4290.00 }),
    });
    const invoice = makeInvoice({ invoiceNumber: "INV-NEW-999", invoiceDate: "2026-11-25", totalAmount: 4250.00 });
    const result = checkDuplicates(invoice, "completely-new-hash", [existingRun]);
    expect(result.softMatch).toBe(true);
    expect(result.isDuplicate).toBe(false); // soft match doesn't set isDuplicate
  });

  it("does NOT flag soft duplicate for different vendor", () => {
    const existingRun = makeRun({
      extracted: makeInvoice({ vendorName: "COMPLETELY DIFFERENT VENDOR LLC", totalAmount: 4250.00 }),
    });
    const invoice = makeInvoice({ totalAmount: 4250.00 });
    const result = checkDuplicates(invoice, "new-hash-xyz", [existingRun]);
    expect(result.softMatch).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 3. PO Matcher (upgraded with variance fields)
// ═══════════════════════════════════════════════════════════════════════════

describe("PO Matcher", () => {
  it("Scenario 1 — matches PO-2026-1001 exactly, no overage", () => {
    const inv = makeInvoice({ poNumber: "PO-2026-1001", totalAmount: 4250.00 });
    const result = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    expect(result.matched).toBe(true);
    expect(result.exceedsBudget).toBe(false);
    expect(result.purchaseOrder?.poNumber).toBe("PO-2026-1001");
  });

  it("Scenario 2 — split-PO: $3,400 against $3,500 remaining (PO-2026-1002)", () => {
    const inv = makeInvoice({
      vendorName: "BluePeak Engineering Ltd.",
      vendorTaxId: "98-7654321",
      poNumber: "PO-2026-1002",
      totalAmount: 3400.00,
    });
    const result = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    expect(result.matched).toBe(true);
    expect(result.exceedsBudget).toBe(false);
    expect(result.remainingBalance).toBe(3500.00); // 10000 - 6500
  });

  it("Scenario 3 — PO-2026-1003: invoice $2,725 vs PO $2,500 (9% over)", () => {
    const inv = makeInvoice({
      vendorName: "Clearview Compliance LLC",
      vendorTaxId: "55-1122334",
      poNumber: "PO-2026-1003",
      totalAmount: 2725.00,
    });
    const result = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    expect(result.matched).toBe(true);
    expect(result.exceedsBudget).toBe(true);
    expect(result.exceedAmount).toBeCloseTo(225.00, 1);
    expect(result.variancePercent).toBeCloseTo(9.0, 0);
  });

  it("Scenario 5 — missing PO# returns suggestions for Vertex Security vendor", () => {
    const inv = makeInvoice({
      vendorName: "Vertex Security Partners",
      vendorTaxId: "44-5566778",
      poNumber: "", // missing
      totalAmount: 6800.00,
    });
    const result = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    expect(result.matched).toBe(false);
    // Should suggest PO-2026-1005 (open PO for this vendor)
    expect(result.fuzzySuggestions).toContain("PO-2026-1005");
  });

  it("flags a fully billed PO as over budget", () => {
    // PO-2026-1004 billedAmount == 1890, totalAmount == 8000 (from seed)
    // Let's force a FULLY_BILLED scenario by using the closed state
    const closedPO = SEED_PURCHASE_ORDERS.map((p) =>
      p.poNumber === "PO-2026-1001" ? { ...p, status: "FULLY_BILLED" , billedAmount: 10000 } : p
    );
    const inv = makeInvoice({ poNumber: "PO-2026-1001", totalAmount: 100 });
    const result = matchPO(inv, closedPO, SEED_VENDORS);
    expect(result.exceedsBudget).toBe(true);
  });

  it("provides fuzzy suggestions for a typo'd PO number", () => {
    const inv = makeInvoice({ poNumber: "PO-2026-100X" }); // close to PO-2026-1001
    const result = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    expect(result.matched).toBe(false);
    expect(result.fuzzySuggestions.length).toBeGreaterThan(0);
  });

  it("hard-reject: >15% overage sets REJECTED via decision engine", () => {
    // PO-2026-1003 total $2,500, remaining $2,500 (unbilled)
    // Invoice $3,000 = +$500 = +20% → HARD_REJECT_OVERAGE_PERCENT exceeded
    const inv = makeInvoice({
      vendorName: "Clearview Compliance LLC",
      vendorTaxId: "55-1122334",
      poNumber: "PO-2026-1003",
      lineItems: [{ description: "Compliance Audit", quantity: 1, unitPrice: 3000, total: 3000, confidence: 0.95 }],
      subtotal: 3000,
      taxAmount: 0,
      totalAmount: 3000.00,
    });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "hash", []);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("REJECTED");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 4. Decision Engine — all 5 scenarios
// ═══════════════════════════════════════════════════════════════════════════

describe("Decision Engine — 5 scenarios", () => {
  function runAll(inv, runs = []) {
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "unique-hash-" + inv.invoiceNumber, runs);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    return runDecisionEngine(inv, math, dup, po);
  }

  it("Scenario 1 — AUTO_APPROVED: Acme Cloud, PO-2026-1001, $4,250", () => {
    const inv = makeInvoice();
    const result = runAll(inv);
    expect(result.status).toBe("AUTO_APPROVED");
    expect(result.riskScore).toBeLessThan(20);
    expect(result.failedCritical.length).toBe(0);
  });

  it("Scenario 2 — AUTO_APPROVED: BluePeak split-PO Phase 2, $3,400", () => {
    const inv = makeInvoice({
      vendorName: "BluePeak Engineering Ltd.",
      vendorTaxId: "98-7654321",
      poNumber: "PO-2026-1002",
      lineItems: [
        { description: "API Integration Phase 2", quantity: 1, unitPrice: 2200, total: 2200, confidence: 0.98 },
        { description: "QA Sprint", quantity: 1, unitPrice: 850, total: 850, confidence: 0.97 },
        { description: "Docs", quantity: 1, unitPrice: 350, total: 350, confidence: 0.96 },
      ],
      subtotal: 3400,
      taxAmount: 0,
      totalAmount: 3400.00,
    });
    const result = runAll(inv);
    expect(result.status).toBe("AUTO_APPROVED");
    expect(result.poMatchResult.exceedsBudget).toBe(false);
  });

  it("Scenario 3 — NEEDS_REVIEW: Clearview surcharge +9% variance", () => {
    const inv = makeInvoice({
      vendorName: "Clearview Compliance LLC",
      vendorTaxId: "55-1122334",
      poNumber: "PO-2026-1003",
      lineItems: [
        { description: "Annual Audit", quantity: 1, unitPrice: 2000, total: 2000, confidence: 0.96 },
        { description: "SOC-2 Prep", quantity: 1, unitPrice: 500, total: 500, confidence: 0.95 },
        { description: "Expedited Surcharge", quantity: 1, unitPrice: 225, total: 225, confidence: 0.94 },
      ],
      subtotal: 2725,
      taxAmount: 0,
      totalAmount: 2725.00,
    });
    const result = runAll(inv);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(result.poMatchResult.exceedsBudget).toBe(true);
    expect(result.poMatchResult.variancePercent).toBeCloseTo(9.0, 0);
  });

  it("Scenario 4 — REJECTED: INV-88412 duplicate from seed", () => {
    const inv = makeInvoice({
      invoiceNumber: "INV-88412",
      vendorName: "Northstar Logistics LLC",
      vendorTaxId: "77-9988776",
      poNumber: "PO-2026-1004",
      lineItems: [
        { description: "Domestic Freight", quantity: 1, unitPrice: 1250, total: 1250, confidence: 0.97 },
        { description: "Fuel Surcharge", quantity: 1, unitPrice: 100, total: 100, confidence: 0.95 },
        { description: "Residential Delivery Fee", quantity: 1, unitPrice: 540, total: 540, confidence: 0.96 },
      ],
      subtotal: 1890,
      taxAmount: 0,
      totalAmount: 1890.00,
    });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "new-file-hash", SEED_RUNS);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("REJECTED");
    expect(result.duplicateResult.exactMatch).toBe(true);
    expect(result.duplicateResult.matchedRunId).toBe("run-seed-dup-88412");
  });

  it("Scenario 5 — NEEDS_REVIEW: Vertex Security missing PO, low confidence", () => {
    const inv = makeInvoice({
      vendorName: "Vertex Security Partners",
      vendorTaxId: "44-5566778",
      poNumber: "",
      lineItems: [
        { description: "IP Camera System Installation", quantity: 1, unitPrice: 4200.00, total: 4200.00, confidence: 0.75 },
        { description: "Access Control Panels", quantity: 1, unitPrice: 1850.00, total: 1850.00, confidence: 0.70 },
        { description: "Monitoring Setup", quantity: 1, unitPrice: 750.00, total: 750.00, confidence: 0.72 },
      ],
      subtotal: 6800.00,
      taxAmount: 0.00,
      totalAmount: 6800.00,
      overallConfidence: 0.72, // below 0.78 threshold (scanned)
    });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "scan-hash", []);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(po.fuzzySuggestions).toContain("PO-2026-1005");
  });

  it("low confidence alone triggers NEEDS_REVIEW", () => {
    const inv = makeInvoice({ overallConfidence: AP_RULES.MIN_CONFIDENCE_THRESHOLD - 0.01 });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "h", []);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("invoice over auto-approve cap triggers NEEDS_REVIEW", () => {
    const bigPO = {
      id: "po-big-cap",
      poNumber: "PO-BIG-CAP",
      vendorId: "v-001",
      description: "Large infrastructure contract",
      totalAmount: 100_000.00,
      billedAmount: 0,
      currency: "USD",
      createdAt: "2026-01-01",
      expiresAt: "2026-12-31",
      status: "OPEN",
      glCode: "7300",
      department: "Engineering",
    };
    const inv = makeInvoice({
      poNumber: "PO-BIG-CAP",
      lineItems: [{ description: "Enterprise Cloud Cluster", quantity: 1, unitPrice: 55000, total: 55000, confidence: 0.99 }],
      subtotal: 55000,
      taxAmount: 0,
      totalAmount: 55000.00,
    });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "h", []);
    const po = matchPO(inv, [...SEED_PURCHASE_ORDERS, bigPO], SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("NEEDS_REVIEW");
    expect(result.checks.find((c) => c.checkName === "Invoice Amount Cap")?.passed).toBe(false);
  });

  it("math error (subtotal+tax≠total) always REJECTED regardless of PO match", () => {
    const inv = makeInvoice({
      subtotal: 4250,
      taxAmount: 0,
      totalAmount: 9999.00, // wrong
    });
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "h", []);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    const result = runDecisionEngine(inv, math, dup, po);
    expect(result.status).toBe("REJECTED");
    expect(result.failedCritical.length).toBeGreaterThan(0);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 5. Hard Gates: Vendor, Vendor-PO Consistency, Expiry, Currency
// ═══════════════════════════════════════════════════════════════════════════

describe("Decision Engine — Hard Gates (vendor, PO ownership, expiry, currency)", () => {
  function runWithPO(inv) {
    const math = verifyMath(inv);
    const dup = checkDuplicates(inv, "gate-hash-" + inv.invoiceNumber, []);
    const po = matchPO(inv, SEED_PURCHASE_ORDERS, SEED_VENDORS);
    return runDecisionEngine(inv, math, dup, po);
  }

  it("Unknown vendor with valid PO routes to NEEDS_REVIEW", () => {
    const inv = makeInvoice({
      vendorName: "Unregistered Shadow Corp",
      vendorTaxId: "99-9999999",
      poNumber: "PO-2026-1001",
    });
    const result = runWithPO(inv);
    expect(result.poMatchResult.vendorApproved).toBe(false);
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("Another vendor's PO (vendor-PO mismatch) hard-rejects as REJECTED", () => {
    const inv = makeInvoice({
      vendorName: "BluePeak Engineering Ltd.",
      vendorTaxId: "98-7654321",
      poNumber: "PO-2026-1001", // owned by v-001 Acme Cloud, not v-002 BluePeak
    });
    const result = runWithPO(inv);
    expect(result.poMatchResult.vendorMismatch).toBe(true);
    expect(result.status).toBe("REJECTED");
  });

  it("Invoice date after PO expiry routes to NEEDS_REVIEW", () => {
    const inv = makeInvoice({
      invoiceDate: "2027-01-05", // PO-2026-1001 expires 2026-12-31
      dueDate: "2027-02-04",
      poNumber: "PO-2026-1001",
    });
    const result = runWithPO(inv);
    expect(result.poMatchResult.poExpired).toBe(true);
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("Invoice date equal to PO expiry date is still valid (AUTO_APPROVED)", () => {
    const inv = makeInvoice({
      invoiceDate: "2026-12-31",
      dueDate: "2027-01-30",
      poNumber: "PO-2026-1001",
    });
    const result = runWithPO(inv);
    expect(result.poMatchResult.poExpired).toBe(false);
    expect(result.status).toBe("AUTO_APPROVED");
  });

  it("Same currency (USD vs USD) passes Currency Match and auto-approves", () => {
    const inv = makeInvoice({ currency: "USD", poNumber: "PO-2026-1001" });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(true);
    expect(result.poMatchResult.currencyMismatch).toBe(false);
    expect(result.status).toBe("AUTO_APPROVED");
  });

  it("Lowercase and padded currency code (\" usd \") normalizes to USD and auto-approves", () => {
    const inv = makeInvoice({ currency: " usd ", poNumber: "PO-2026-1001" });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(true);
    expect(currencyCheck?.details?.invoiceCurrency).toBe("USD");
    expect(result.poMatchResult.currencyMismatch).toBe(false);
    expect(result.status).toBe("AUTO_APPROVED");
  });

  it("Bare \"$\" symbol normalizes to USD and auto-approves (by assumption)", () => {
    const inv = makeInvoice({ currency: "$", poNumber: "PO-2026-1001" });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(true);
    expect(currencyCheck?.details?.invoiceCurrency).toBe("USD");
    expect(result.status).toBe("AUTO_APPROVED");
  });

  it("Unambiguous symbols (€, £, ₹) normalize to ISO codes and route to NEEDS_REVIEW", () => {
    expect(normalizeCurrency("€")).toBe("EUR");
    expect(normalizeCurrency("£")).toBe("GBP");
    expect(normalizeCurrency("₹")).toBe("INR");

    for (const [symbol, code] of [["€", "EUR"], ["£", "GBP"], ["₹", "INR"]]) {
      const inv = makeInvoice({ currency: symbol, poNumber: "PO-2026-1001" });
      const result = runWithPO(inv);
      const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
      expect(currencyCheck?.passed).toBe(false);
      expect(currencyCheck?.details?.invoiceCurrency).toBe(code);
      expect(result.poMatchResult.currencyMismatch).toBe(true);
      expect(result.status).toBe("NEEDS_REVIEW");
    }
  });

  it("Missing invoice currency routes to NEEDS_REVIEW with Currency Match failed", () => {
    const inv = makeInvoice({ currency: "", poNumber: "PO-2026-1001" });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(false);
    expect(currencyCheck?.details?.invoiceCurrency).toBe("");
    expect(result.poMatchResult.currencyMismatch).toBe(true);
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("Invoice currency different from PO currency routes to NEEDS_REVIEW", () => {
    const inv = makeInvoice({
      currency: "EUR", // PO-2026-1001 is USD
      poNumber: "PO-2026-1001",
    });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(false);
    expect(result.poMatchResult.currencyMismatch).toBe(true);
    expect(result.status).toBe("NEEDS_REVIEW");
  });

  it("Currency mismatch together with a math failure still returns REJECTED", () => {
    const inv = makeInvoice({
      currency: "EUR",
      subtotal: 4250,
      taxAmount: 0,
      totalAmount: 9999.00, // math failure
      poNumber: "PO-2026-1001",
    });
    const result = runWithPO(inv);
    const currencyCheck = result.checks.find((c) => c.checkName === "Currency Match");
    expect(currencyCheck?.passed).toBe(false);
    expect(result.poMatchResult.currencyMismatch).toBe(true);
    expect(result.status).toBe("REJECTED");
  });

  it("Currency mismatch with larger nominal amount (e.g. INR vs USD) routes to NEEDS_REVIEW instead of false budget REJECTED", () => {
    const inv = makeInvoice({
      currency: "INR",
      lineItems: [
        { description: "Cloud Compute", quantity: 1, unitPrice: 45000, total: 45000, confidence: 0.98 },
      ],
      subtotal: 45000,
      taxAmount: 0,
      totalAmount: 45000,
      poNumber: "PO-2026-1001", // $10,000 USD PO
    });
    const result = runWithPO(inv);
    expect(result.poMatchResult.currencyMismatch).toBe(true);
    expect(result.poMatchResult.exceedsBudget).toBe(false);
    expect(result.status).toBe("NEEDS_REVIEW");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// 6. Human Override Currency Guard (isolated temp store; never touches data/store.json)
// ═══════════════════════════════════════════════════════════════════════════

describe("Human Override Currency Guard", () => {
  let tmpDir;
  let storePath;
  let prevStoreEnv;

  beforeEach(async () => {
    prevStoreEnv = process.env.INVOICEFLOW_STORE_PATH;
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "invoiceflow-test-"));
    storePath = path.join(tmpDir, "store.json");
    process.env.INVOICEFLOW_STORE_PATH = storePath;
  });

  afterEach(async () => {
    if (prevStoreEnv === undefined) {
      delete process.env.INVOICEFLOW_STORE_PATH;
    } else {
      process.env.INVOICEFLOW_STORE_PATH = prevStoreEnv;
    }
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it("blocks APPROVE on mismatched currency, leaves state & billedAmount unchanged, saves nothing, and returns 409", async () => {
    const run = makeRun({
      id: "run-eur-mismatch",
      finalStatus: "NEEDS_REVIEW",
      extracted: makeInvoice({ currency: "€", poNumber: "PO-2026-1001", totalAmount: 4250 }),
    });
    await saveRun(run);
    const beforeFile = await fs.readFile(storePath, "utf-8");
    const poBefore = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");

    const req = new Request("http://localhost/api/runs/run-eur-mismatch", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "APPROVE", by: "Reviewer", note: "Try force approve" }),
    });
    const res = await patchRunOverride(req, { params: Promise.resolve({ id: "run-eur-mismatch" }) });
    const payload = await res.json();

    expect(res.status).toBe(409);
    expect(payload.error).toContain("EUR");
    expect(payload.error).toContain("USD");

    const afterFile = await fs.readFile(storePath, "utf-8");
    expect(afterFile).toBe(beforeFile);

    const savedRun = await getRunById("run-eur-mismatch");
    const poAfter = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");
    expect(savedRun.finalStatus).toBe("NEEDS_REVIEW");
    expect(savedRun.humanOverride).toBeUndefined();
    expect(poAfter.billedAmount).toBe(poBefore.billedAmount);
  });

  it("blocks APPROVE on missing invoice currency and leaves billedAmount unchanged", async () => {
    const run = makeRun({
      id: "run-missing-currency",
      finalStatus: "NEEDS_REVIEW",
      extracted: makeInvoice({ currency: "", poNumber: "PO-2026-1001", totalAmount: 1000 }),
    });
    await saveRun(run);
    const beforeFile = await fs.readFile(storePath, "utf-8");
    const poBefore = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");

    await expect(
      applyHumanOverride("run-missing-currency", {
        action: "APPROVE",
        by: "Reviewer",
        note: "Missing currency",
        at: new Date().toISOString(),
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    const afterFile = await fs.readFile(storePath, "utf-8");
    expect(afterFile).toBe(beforeFile);

    const savedRun = await getRunById("run-missing-currency");
    const poAfter = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");
    expect(savedRun.finalStatus).toBe("NEEDS_REVIEW");
    expect(savedRun.humanOverride).toBeUndefined();
    expect(poAfter.billedAmount).toBe(poBefore.billedAmount);
  });

  it("blocks CONFIRM_PO on mismatched/missing currency and leaves billedAmount unchanged", async () => {
    const run = makeRun({
      id: "run-confirm-po-mismatch",
      finalStatus: "NEEDS_REVIEW",
      extracted: makeInvoice({ currency: "GBP", poNumber: "", totalAmount: 2000 }),
    });
    await saveRun(run);
    const beforeFile = await fs.readFile(storePath, "utf-8");
    const poBefore = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");

    await expect(
      applyHumanOverride("run-confirm-po-mismatch", {
        action: "CONFIRM_PO",
        by: "Reviewer",
        note: "Confirming USD PO for GBP invoice",
        confirmedPoNumber: "PO-2026-1001",
        at: new Date().toISOString(),
      })
    ).rejects.toMatchObject({ statusCode: 409 });

    const afterFile = await fs.readFile(storePath, "utf-8");
    expect(afterFile).toBe(beforeFile);

    const savedRun = await getRunById("run-confirm-po-mismatch");
    const poAfter = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");
    expect(savedRun.finalStatus).toBe("NEEDS_REVIEW");
    expect(savedRun.humanOverride).toBeUndefined();
    expect(poAfter.billedAmount).toBe(poBefore.billedAmount);
  });

  it("allows same-currency APPROVE (including normalized \" usd \" / \"$\") and updates billedAmount", async () => {
    const run = makeRun({
      id: "run-usd-ok",
      finalStatus: "NEEDS_REVIEW",
      extracted: makeInvoice({ currency: " usd ", poNumber: "PO-2026-1001", totalAmount: 1500 }),
    });
    await saveRun(run);
    const poBefore = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");

    const updated = await applyHumanOverride("run-usd-ok", {
      action: "APPROVE",
      by: "Reviewer",
      note: "Verified",
      at: new Date().toISOString(),
    });

    const poAfter = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");
    expect(updated.finalStatus).toBe("AUTO_APPROVED");
    expect(updated.humanOverride.action).toBe("APPROVE");
    expect(poAfter.billedAmount).toBe(poBefore.billedAmount + 1500);
  });

  it("allows REJECT on a mismatched-currency run and keeps PO billedAmount unchanged", async () => {
    const run = makeRun({
      id: "run-eur-reject",
      finalStatus: "NEEDS_REVIEW",
      extracted: makeInvoice({ currency: "EUR", poNumber: "PO-2026-1001", totalAmount: 4250 }),
    });
    await saveRun(run);
    const poBefore = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");

    const updated = await applyHumanOverride("run-eur-reject", {
      action: "REJECT",
      by: "Reviewer",
      note: "Wrong currency",
      at: new Date().toISOString(),
    });

    const poAfter = (await getAllPOs()).find((p) => p.poNumber === "PO-2026-1001");
    expect(updated.finalStatus).toBe("REJECTED");
    expect(updated.humanOverride.action).toBe("REJECT");
    expect(poAfter.billedAmount).toBe(poBefore.billedAmount);
  });
});
