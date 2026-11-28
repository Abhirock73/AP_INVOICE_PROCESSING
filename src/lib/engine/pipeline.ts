// Orchestrates all 5 stages sequentially and yields typed SSE events with timing
import type { ExtractedInvoice, StreamEvent, RunRecord, DecisionEngineResult, AISummary } from "@/types/invoice";
import type { PurchaseOrder, Vendor } from "@/types/invoice";
import { extractInvoiceFromPDF } from "@/lib/ai/extract-invoice";
import { summarizeDecision } from "@/lib/ai/summarize-decision";
import { verifyMath } from "./math-verifier";
import { checkDuplicates, computeFileHash } from "./duplicate-checker";
import { matchPO } from "./po-matcher";
import { runDecisionEngine } from "./decision-engine";
import { AP_RULES } from "@/config/rules";

export interface PipelineInput {
  pdfBuffer: Buffer;
  fileName: string;
  existingRuns: RunRecord[];
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
}

export interface PipelineOutput {
  runId: string;
  extracted: ExtractedInvoice;
  decisionResult: DecisionEngineResult;
  aiSummary: AISummary;
  stageTiming: Record<string, number>;
  fileHash: string;
}

function makeEvent(
  stage: number,
  status: StreamEvent["status"],
  durationMs?: number,
  data?: unknown,
  error?: string
): StreamEvent {
  return {
    type:
      status === "done"
        ? "stage_complete"
        : status === "error"
        ? "stage_error"
        : status === "running"
        ? "stage_start"
        : "stage_start",
    stage,
    stageName: AP_RULES.STAGES[stage - 1],
    status,
    durationMs,
    data,
    error,
  };
}

export async function* runPipeline(
  input: PipelineInput
): AsyncGenerator<StreamEvent, PipelineOutput, unknown> {
  const stageTiming: Record<string, number> = {};
  const pdfBase64 = input.pdfBuffer.toString("base64");
  const fileHash = computeFileHash(input.pdfBuffer);

  // ── Stage 1: AI Extraction ────────────────────────────────────────────────
  yield makeEvent(1, "running");
  const t1Start = Date.now();
  let extracted: ExtractedInvoice;
  try {
    extracted = await extractInvoiceFromPDF(pdfBase64);
    stageTiming[AP_RULES.STAGES[0]] = Date.now() - t1Start;
    yield makeEvent(1, "done", stageTiming[AP_RULES.STAGES[0]], {
      invoiceNumber: extracted.invoiceNumber,
      vendor: extracted.vendorName,
      total: extracted.totalAmount,
      confidence: extracted.overallConfidence,
    });
  } catch (err) {
    stageTiming[AP_RULES.STAGES[0]] = Date.now() - t1Start;
    yield makeEvent(1, "error", stageTiming[AP_RULES.STAGES[0]], undefined, String(err));
    throw err;
  }

  // ── Stage 2: Math Verification ────────────────────────────────────────────
  yield makeEvent(2, "running");
  const t2Start = Date.now();
  const mathResult = verifyMath(extracted);
  stageTiming[AP_RULES.STAGES[1]] = Date.now() - t2Start;
  yield makeEvent(2, "done", stageTiming[AP_RULES.STAGES[1]], {
    passed: mathResult.passed,
    delta: mathResult.deltaAmount,
    checkCount: mathResult.checks.length,
  });

  // ── Stage 3: Duplicate Check ───────────────────────────────────────────────
  yield makeEvent(3, "running");
  const t3Start = Date.now();
  const duplicateResult = checkDuplicates(extracted, fileHash, input.existingRuns);
  stageTiming[AP_RULES.STAGES[2]] = Date.now() - t3Start;
  yield makeEvent(3, "done", stageTiming[AP_RULES.STAGES[2]], {
    isDuplicate: duplicateResult.isDuplicate,
    softMatch: duplicateResult.softMatch,
  });

  // ── Stage 4: PO Matching ───────────────────────────────────────────────────
  yield makeEvent(4, "running");
  const t4Start = Date.now();
  const poMatchResult = matchPO(extracted, input.purchaseOrders, input.vendors);
  stageTiming[AP_RULES.STAGES[3]] = Date.now() - t4Start;
  yield makeEvent(4, "done", stageTiming[AP_RULES.STAGES[3]], {
    matched: poMatchResult.matched,
    poNumber: poMatchResult.purchaseOrder?.poNumber,
    remainingBalance: poMatchResult.remainingBalance,
    exceedsBudget: poMatchResult.exceedsBudget,
  });

  // ── Stage 5: Decision Engine ───────────────────────────────────────────────
  yield makeEvent(5, "running");
  const t5Start = Date.now();
  const decisionResult = runDecisionEngine(extracted, mathResult, duplicateResult, poMatchResult);

  // AI summary runs within stage 5 timing
  const aiSummary = await summarizeDecision(extracted, decisionResult);
  stageTiming[AP_RULES.STAGES[4]] = Date.now() - t5Start;

  yield makeEvent(5, "done", stageTiming[AP_RULES.STAGES[4]], {
    status: decisionResult.status,
    riskScore: decisionResult.riskScore,
    criticalFailures: decisionResult.failedCritical.length,
  });

  const runId = `run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  // Final pipeline_complete event
  const output: PipelineOutput = {
    runId,
    extracted,
    decisionResult,
    aiSummary,
    stageTiming,
    fileHash,
  };

  yield {
    type: "pipeline_complete",
    stage: 5,
    stageName: "Decision Engine",
    status: "done",
    data: output,
  };

  return output;
}

