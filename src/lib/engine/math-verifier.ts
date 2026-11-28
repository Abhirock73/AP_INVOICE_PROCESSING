// Recomputes sum(lineItems) + tax == total; detects hidden fees and rounding errors
import type { ExtractedInvoice, MathVerificationResult, CheckResult } from "@/types/invoice";
import { AP_RULES } from "@/config/rules";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function verifyMath(invoice: ExtractedInvoice): MathVerificationResult {
  const checks: CheckResult[] = [];

  // ── 1. Recompute subtotal from line items ────────────────────────────────
  const computedSubtotal = round2(
    invoice.lineItems.reduce((sum, item) => {
      const lineTotal = round2(item.quantity * item.unitPrice);
      return round2(sum + lineTotal);
    }, 0)
  );

  const subtotalDelta = round2(Math.abs(computedSubtotal - invoice.subtotal));
  const subtotalDeltaPct = invoice.subtotal > 0
    ? (subtotalDelta / invoice.subtotal) * 100
    : 0;

  const subtotalOk =
    subtotalDelta <= AP_RULES.ABSOLUTE_ROUNDING_FLOOR_USD ||
    subtotalDeltaPct <= AP_RULES.LINE_ITEM_TOLERANCE_PERCENT;

  checks.push({
    checkName: "Line Item Sum",
    passed: subtotalOk,
    severity: subtotalOk ? "INFO" : "CRITICAL",
    message: subtotalOk
      ? `Line items sum to $${computedSubtotal.toFixed(2)}, matching declared subtotal $${invoice.subtotal.toFixed(2)}`
      : `Line items sum to $${computedSubtotal.toFixed(2)} but declared subtotal is $${invoice.subtotal.toFixed(2)} (Δ$${subtotalDelta.toFixed(2)}, ${subtotalDeltaPct.toFixed(2)}%)`,
    details: { computedSubtotal, declaredSubtotal: invoice.subtotal, delta: subtotalDelta },
  });

  // ── 2. Verify individual line item math (qty × unit = total) ─────────────
  invoice.lineItems.forEach((item, idx) => {
    const expected = round2(item.quantity * item.unitPrice);
    const delta = round2(Math.abs(expected - item.total));
    const pct = item.total > 0 ? (delta / item.total) * 100 : 0;
    const ok = delta <= AP_RULES.ABSOLUTE_ROUNDING_FLOOR_USD || pct <= AP_RULES.LINE_ITEM_TOLERANCE_PERCENT;

    if (!ok) {
      checks.push({
        checkName: `Line Item #${idx + 1} Math`,
        passed: false,
        severity: "CRITICAL",
        message: `"${item.description}": ${item.quantity} × $${item.unitPrice} = $${expected.toFixed(2)} but declared as $${item.total.toFixed(2)} (Δ$${delta.toFixed(2)})`,
        details: { idx, expected, declared: item.total, delta },
      });
    }
  });

  // ── 3. Check subtotal + tax = total ─────────────────────────────────────
  const computedTotal = round2(invoice.subtotal + invoice.taxAmount);
  const totalDelta = round2(Math.abs(computedTotal - invoice.totalAmount));
  const totalDeltaPct = invoice.totalAmount > 0
    ? (totalDelta / invoice.totalAmount) * 100
    : 0;

  const totalOk =
    totalDelta <= AP_RULES.ABSOLUTE_ROUNDING_FLOOR_USD ||
    totalDeltaPct <= AP_RULES.TOTAL_TOLERANCE_PERCENT;

  checks.push({
    checkName: "Subtotal + Tax = Total",
    passed: totalOk,
    severity: totalOk ? "INFO" : "CRITICAL",
    message: totalOk
      ? `$${invoice.subtotal.toFixed(2)} + $${invoice.taxAmount.toFixed(2)} tax = $${computedTotal.toFixed(2)} ✓`
      : `$${invoice.subtotal.toFixed(2)} + $${invoice.taxAmount.toFixed(2)} = $${computedTotal.toFixed(2)} but invoice total is $${invoice.totalAmount.toFixed(2)} (Δ$${totalDelta.toFixed(2)})`,
    details: { subtotal: invoice.subtotal, tax: invoice.taxAmount, computedTotal, declaredTotal: invoice.totalAmount, delta: totalDelta },
  });

  // ── 4. Hidden fee detection (computedTotal vs declared total using computed subtotal) ──
  const fullComputedTotal = round2(computedSubtotal + invoice.taxAmount);
  const hiddenFee = round2(invoice.totalAmount - fullComputedTotal);
  if (Math.abs(hiddenFee) > AP_RULES.ABSOLUTE_ROUNDING_FLOOR_USD) {
    checks.push({
      checkName: "Hidden Fee Detection",
      passed: false,
      severity: "WARNING",
      message: `Unexplained amount of $${Math.abs(hiddenFee).toFixed(2)} detected. Total ($${invoice.totalAmount.toFixed(2)}) exceeds sum of lines + tax ($${fullComputedTotal.toFixed(2)})`,
      details: { hiddenFee, fullComputedTotal, declaredTotal: invoice.totalAmount },
    });
  }

  const allPassed = checks.every((c) => c.passed);

  return {
    computedSubtotal,
    computedTotal,
    declaredTotal: invoice.totalAmount,
    deltaAmount: totalDelta,
    deltaPercent: totalDeltaPct,
    passed: allPassed,
    checks,
  };
}

