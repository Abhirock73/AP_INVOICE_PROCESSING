// Detects exact invoice # matches AND soft duplicates (vendor + amount + date)
import { createHash } from "crypto";
import type { ExtractedInvoice, DuplicateCheckResult, CheckResult, RunRecord } from "@/types/invoice";
import { AP_RULES } from "@/config/rules";

export function computeFileHash(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function daysBetween(dateA: string, dateB: string): number {
  const a = new Date(dateA).getTime();
  const b = new Date(dateB).getTime();
  return Math.abs((a - b) / (1000 * 60 * 60 * 24));
}

function amountWithinTolerance(a: number, b: number): boolean {
  if (a === 0 && b === 0) return true;
  const pct = (Math.abs(a - b) / Math.max(a, b)) * 100;
  return pct <= AP_RULES.SOFT_DUPLICATE_AMOUNT_TOLERANCE_PERCENT;
}

export function checkDuplicates(
  invoice: ExtractedInvoice,
  fileHash: string,
  existingRuns: RunRecord[]
): DuplicateCheckResult {
  const checks: CheckResult[] = [];
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - AP_RULES.DUPLICATE_WINDOW_DAYS);

  let exactMatch = false;
  let softMatch = false;
  let fileHashMatch = false;
  let matchedRunId: string | undefined;

  for (const run of existingRuns) {
    // Only check within the duplicate window
    const runDate = new Date(run.createdAt);
    if (runDate < cutoffDate) continue;

    // 1. File hash match (identical file uploaded twice)
    if (run.fileHash === fileHash && fileHash !== "SEED_HASH_001_PLACEHOLDER") {
      fileHashMatch = true;
      matchedRunId = run.id;
      checks.push({
        checkName: "File Hash Duplicate",
        passed: false,
        severity: "CRITICAL",
        message: `Identical PDF file already processed as run ${run.id} on ${run.createdAt}`,
        details: { matchedRunId: run.id, fileHash },
      });
      break;
    }

    // 2. Exact invoice number match
    if (
      run.extracted.invoiceNumber === invoice.invoiceNumber &&
      run.extracted.vendorName.toLowerCase() === invoice.vendorName.toLowerCase()
    ) {
      exactMatch = true;
      matchedRunId = run.id;
      checks.push({
        checkName: "Exact Invoice Number Duplicate",
        passed: false,
        severity: "CRITICAL",
        message: `Invoice #${invoice.invoiceNumber} from ${invoice.vendorName} was already processed (Run ${run.id}, ${run.createdAt})`,
        details: { matchedRunId: run.id, invoiceNumber: invoice.invoiceNumber },
      });
      break;
    }

    // 3. Soft duplicate: same vendor + similar amount + close date
    const sameVendor =
      run.extracted.vendorName.toLowerCase() === invoice.vendorName.toLowerCase();
    const closeAmount = amountWithinTolerance(
      run.extracted.totalAmount,
      invoice.totalAmount
    );
    const closeDate = daysBetween(run.extracted.invoiceDate, invoice.invoiceDate) <=
      AP_RULES.SOFT_DUPLICATE_DATE_TOLERANCE_DAYS;

    if (sameVendor && closeAmount && closeDate && !softMatch) {
      softMatch = true;
      if (!matchedRunId) matchedRunId = run.id;
      checks.push({
        checkName: "Soft Duplicate Detected",
        passed: false,
        severity: "WARNING",
        message: `Possible duplicate: same vendor (${invoice.vendorName}), similar amount ($${invoice.totalAmount.toFixed(2)} ≈ $${run.extracted.totalAmount.toFixed(2)}), close date (${invoice.invoiceDate} ≈ ${run.extracted.invoiceDate})`,
        details: { matchedRunId: run.id },
      });
    }
  }

  if (!exactMatch && !softMatch && !fileHashMatch) {
    checks.push({
      checkName: "Duplicate Check",
      passed: true,
      severity: "INFO",
      message: `No duplicates found in the past ${AP_RULES.DUPLICATE_WINDOW_DAYS} days`,
    });
  }

  const isDuplicate = exactMatch || fileHashMatch;

  return {
    isDuplicate,
    exactMatch,
    softMatch,
    fileHashMatch,
    fileHash,
    matchedRunId,
    checks,
  };
}

