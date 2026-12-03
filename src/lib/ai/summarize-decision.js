// Upgraded: always produces email draft for NEEDS_REVIEW or REJECTED
import { Type } from "@google/genai";
import { getAIClient, getModelName } from "./client";

function buildCheckSummary(result) {
  const lines = [];
  lines.push(`FINAL STATUS: ${result.status}`);
  lines.push(`RISK SCORE: ${result.riskScore}/100`);
  lines.push("");
  lines.push("--- DETERMINISTIC CHECK RESULTS ---");

  for (const check of result.checks) {
    const icon = check.passed ? "✓" : "✗";
    lines.push(`${icon} [${check.severity}] ${check.checkName}: ${check.message}`);
  }

  lines.push("");
  lines.push(`Math Verification: ${result.mathResult.passed ? "PASSED" : "FAILED"}`);
  if (!result.mathResult.passed) {
    lines.push(`  Delta: $${result.mathResult.deltaAmount.toFixed(2)} (${result.mathResult.deltaPercent.toFixed(2)}%)`);
  }
  lines.push(`Duplicate Check: ${result.duplicateResult.isDuplicate ? "DUPLICATE DETECTED" : "CLEAN"}`);
  if (result.duplicateResult.matchedRunId) {
    lines.push(`  Matched Run ID: ${result.duplicateResult.matchedRunId}`);
  }
  lines.push(`PO Match: ${result.poMatchResult.matched ? `MATCHED ${result.poMatchResult.purchaseOrder?.poNumber ?? ""}` : "NO PO FOUND"}`);
  if (result.poMatchResult.vendorApproved === false) {
    lines.push("  Vendor Status: UNAPPROVED / UNKNOWN VENDOR");
  }
  if (result.poMatchResult.vendorMismatch) {
    lines.push("  Vendor-PO Consistency: MISMATCH (PO belongs to a different vendor)");
  }
  if (result.poMatchResult.poExpired) {
    lines.push("  PO Validity: EXPIRED (invoice date is after PO expiry date)");
  }
  if (result.poMatchResult.currencyMismatch) {
    lines.push("  Currency Match: MISMATCH (invoice currency differs from PO currency)");
  }
  if (result.poMatchResult.exceedsBudget) {
    lines.push(`  Budget Exceeded by: $${result.poMatchResult.exceedAmount?.toFixed(2)} (+${result.poMatchResult.variancePercent?.toFixed(1)}%)`);
  }
  if (result.poMatchResult.fuzzySuggestions.length > 0) {
    lines.push(`  Suggested POs: ${result.poMatchResult.fuzzySuggestions.join(", ")}`);
  }

  return lines.join("\n");
}

const SYSTEM_PROMPT = `You are an experienced AP Manager writing concise briefings for non-technical accounts payable staff.

Given a deterministic rule-engine audit trace, produce:
1. executiveSummary (2–3 sentences): plain English summary of what happened and why
2. recommendedAction (1 sentence): clear next step for the AP reviewer
3. rejectionEmailDraft: REQUIRED for NEEDS_REVIEW or REJECTED status — a professional, courteous email to the vendor requesting correction/clarification. For AUTO_APPROVED, omit this field.

Rules:
- Do NOT perform arithmetic or reinterpret numbers — trust the rule engine results exactly
- Write for a non-technical reader; avoid jargon
- Be specific about dollar amounts and rule violations in the email
- Keep the email draft professional and concise (under 200 words), include To/Subject/Body format
- Return valid JSON with keys: executiveSummary, recommendedAction, rejectionEmailDraft`;

export async function summarizeDecision(
  invoice,
  result
) {
  const client = getAIClient();
  const model = getModelName();

  const checkSummary = buildCheckSummary(result);
  const invoiceContext = `Invoice #${invoice.invoiceNumber} from ${invoice.vendorName}, amount $${invoice.totalAmount.toFixed(2)} ${invoice.currency}, dated ${invoice.invoiceDate}`;
  const needsEmailDraft = result.status === "NEEDS_REVIEW" || result.status === "REJECTED";

  const prompt = `${invoiceContext}\n\n${checkSummary}\n\nIMPORTANT: This invoice has status ${result.status}. ${needsEmailDraft ? "You MUST include a rejectionEmailDraft field with a ready-to-send vendor email." : "No email draft needed."}`;

  const response = await client.models.generateContent({
    model,
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.3,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveSummary: { type: Type.STRING },
          recommendedAction: { type: Type.STRING },
          rejectionEmailDraft: { type: Type.STRING },
        },
        required: ["executiveSummary", "recommendedAction"],
      },
    },
  });

  const rawText = response.text ?? "";
  let parsed;
  try {
    parsed = JSON.parse(rawText) ;
  } catch {
    // Graceful fallback
    const fallbackEmail = needsEmailDraft
      ? `To: accounts@${invoice.vendorName.toLowerCase().replace(/\s+/g, "")}.com\nSubject: Invoice ${invoice.invoiceNumber} — Clarification Required\n\nDear ${invoice.vendorName} Accounts Team,\n\nWe have reviewed invoice ${invoice.invoiceNumber} dated ${invoice.invoiceDate} for $${invoice.totalAmount.toFixed(2)} and require clarification before processing payment. Please contact our AP team to resolve the flagged issues.\n\nThank you,\nAccounts Payable`
      : undefined;

    parsed = {
      executiveSummary: `Invoice ${invoice.invoiceNumber} has been processed with status: ${result.status}. ${result.failedCritical.length} critical issue(s) detected.`,
      recommendedAction: result.status === "AUTO_APPROVED"
        ? "No action required. Payment scheduled per terms."
        : "Please review the flagged issues before approving payment.",
      rejectionEmailDraft: fallbackEmail,
    };
  }

  // Guarantee email draft exists for non-approved statuses
  if (needsEmailDraft && !parsed.rejectionEmailDraft) {
    parsed.rejectionEmailDraft = `To: accounts@${invoice.vendorName.toLowerCase().replace(/[^a-z0-9]/g, "")}.com\nSubject: Invoice ${invoice.invoiceNumber} — Action Required\n\nDear ${invoice.vendorName} Finance Team,\n\nWe have reviewed invoice ${invoice.invoiceNumber} (dated ${invoice.invoiceDate}, total $${invoice.totalAmount.toFixed(2)}) and cannot process it without further clarification regarding the issues identified during our automated review.\n\nPlease review and resubmit with corrections at your earliest convenience.\n\nThank you,\nAccounts Payable Department`;
  }

  return parsed;
}
