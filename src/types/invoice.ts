// Upgraded invoice types with variance fields for PO matching
export type DecisionStatus = "AUTO_APPROVED" | "NEEDS_REVIEW" | "REJECTED";
export type StageStatus = "pending" | "running" | "done" | "error";
export type OverrideAction = "APPROVE" | "REJECT" | "CONFIRM_PO";

// ─── Vendor ───────────────────────────────────────────────────────────────────
export interface Vendor {
  id: string;
  name: string;
  taxId: string;
  approvedSince: string;
  paymentTerms: string;
  defaultGlCode: string;
}

// ─── Purchase Order ───────────────────────────────────────────────────────────
export interface PurchaseOrder {
  id: string;
  poNumber: string;
  vendorId: string;
  description: string;
  totalAmount: number;
  billedAmount: number;
  currency: string;
  createdAt: string;
  expiresAt: string;
  status: "OPEN" | "PARTIALLY_BILLED" | "FULLY_BILLED" | "CLOSED";
  glCode: string;
  department: string;
}

// ─── Extracted Invoice (AI output) ───────────────────────────────────────────
export interface ExtractedLineItem {
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
  confidence: number;
}

export interface ExtractedInvoice {
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  vendorName: string;
  vendorTaxId: string;
  poNumber: string;
  lineItems: ExtractedLineItem[];
  subtotal: number;
  taxAmount: number;
  totalAmount: number;
  currency: string;
  paymentTerms: string;
  overallConfidence: number;
  extractionNotes: string;
}

// ─── Deterministic Check Results ─────────────────────────────────────────────
export interface CheckResult {
  checkName: string;
  passed: boolean;
  severity: "INFO" | "WARNING" | "CRITICAL";
  message: string;
  details?: Record<string, unknown>;
}

export interface MathVerificationResult {
  computedSubtotal: number;
  computedTotal: number;
  declaredTotal: number;
  deltaAmount: number;
  deltaPercent: number;
  passed: boolean;
  checks: CheckResult[];
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  exactMatch: boolean;
  softMatch: boolean;
  matchedRunId?: string;
  fileHashMatch: boolean;
  fileHash: string;
  checks: CheckResult[];
}

export interface POMatchResult {
  matched: boolean;
  purchaseOrder?: PurchaseOrder;
  vendor?: Vendor;
  remainingBalance?: number;
  cumulativeBilled?: number;
  exceedsBudget: boolean;
  exceedAmount?: number;
  varianceAmount?: number;   // how much over PO total (dollar)
  variancePercent?: number;  // how much over PO total (percent)
  fuzzySuggestions: string[];
  checks: CheckResult[];
}

export interface DecisionEngineResult {
  status: DecisionStatus;
  riskScore: number;
  checks: CheckResult[];
  mathResult: MathVerificationResult;
  duplicateResult: DuplicateCheckResult;
  poMatchResult: POMatchResult;
  failedCritical: CheckResult[];
  failedWarnings: CheckResult[];
}

// ─── AI Summary ──────────────────────────────────────────────────────────────
export interface AISummary {
  executiveSummary: string;
  recommendedAction: string;
  rejectionEmailDraft?: string;
}

// ─── Run Record ───────────────────────────────────────────────────────────────
export interface RunRecord {
  id: string;
  createdAt: string;
  fileName: string;
  fileHash: string;
  extracted: ExtractedInvoice;
  decisionResult: DecisionEngineResult;
  aiSummary: AISummary;
  stageTiming: Record<string, number>;
  humanOverride?: {
    action: OverrideAction;
    by: string;
    at: string;
    note: string;
    confirmedPoNumber?: string;
  };
  finalStatus: DecisionStatus;
}

// ─── SSE Stream Events ────────────────────────────────────────────────────────
export type StreamEventType =
  | "stage_start"
  | "stage_complete"
  | "stage_error"
  | "pipeline_complete"
  | "pipeline_error";

export interface StreamEvent {
  type: StreamEventType;
  stage: number;
  stageName: string;
  status: StageStatus;
  durationMs?: number;
  data?: unknown;
  error?: string;
}

// ─── API Response Types ───────────────────────────────────────────────────────
export interface KPISummary {
  total: number;
  autoApproved: number;
  needsReview: number;
  rejected: number;
  avgRiskScore: number;
  totalInvoiceValue: number;
}

export interface RunsResponse {
  runs: RunRecord[];
  kpi: KPISummary;
}

export interface POLedgerEntry extends PurchaseOrder {
  vendorName: string;
  remainingBalance: number;
  utilizationPercent: number;
}
