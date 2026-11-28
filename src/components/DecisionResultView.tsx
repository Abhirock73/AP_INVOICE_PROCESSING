"use client";

import { useState } from "react";
import {
  Check, X, AlertTriangle, Info, ChevronDown, ChevronUp,
  User, ThumbsUp, ThumbsDown, FileCheck, ExternalLink, Copy, CheckCheck,
  TrendingDown
} from "lucide-react";
import type { RunRecord, DecisionStatus, CheckResult } from "@/types/invoice";

interface DecisionResultViewProps {
  run: RunRecord;
  onOverride: (updated: RunRecord) => void;
  onOpenAuditRun?: (runId: string) => void;
}

// ─── Status config ────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<DecisionStatus, {
  label: string; color: string; bg: string; border: string;
  icon: React.ReactNode; badgeCls: string;
}> = {
  AUTO_APPROVED: {
    label: "Auto Approved",
    color: "text-emerald-700",
    bg: "bg-emerald-50",
    border: "border-emerald-200",
    icon: <Check className="w-5 h-5 text-emerald-600" />,
    badgeCls: "bg-emerald-100 text-emerald-700 border-emerald-200",
  },
  NEEDS_REVIEW: {
    label: "Needs Review",
    color: "text-amber-700",
    bg: "bg-amber-50",
    border: "border-amber-200",
    icon: <AlertTriangle className="w-5 h-5 text-amber-600" />,
    badgeCls: "bg-amber-100 text-amber-700 border-amber-200",
  },
  REJECTED: {
    label: "Rejected",
    color: "text-rose-700",
    bg: "bg-rose-50",
    border: "border-rose-200",
    icon: <X className="w-5 h-5 text-rose-600" />,
    badgeCls: "bg-rose-100 text-rose-700 border-rose-200",
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────
function ConfidenceBadge({ value }: { value: number }) {
  const pct = Math.round(value * 100);
  const cls = pct >= 90 ? "bg-emerald-100 text-emerald-700" : pct >= 78 ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700";
  return (
    <span className={`inline-block px-1.5 py-0.5 text-xs rounded font-mono font-semibold tabular-nums ${cls}`}>
      {pct}%
    </span>
  );
}

function Num({ v, prefix = "$", cls = "" }: { v: number; prefix?: string; cls?: string }) {
  return (
    <span className={`font-mono tabular-nums ${cls}`}>
      {prefix}{v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
    </span>
  );
}

function CheckRow({ check }: { check: CheckResult }) {
  const [expanded, setExpanded] = useState(false);
  const icon = check.passed
    ? <Check className="w-3.5 h-3.5 text-emerald-600" />
    : check.severity === "CRITICAL"
    ? <X className="w-3.5 h-3.5 text-rose-600" />
    : check.severity === "WARNING"
    ? <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
    : <Info className="w-3.5 h-3.5 text-sky-500" />;

  const rowBg = check.passed
    ? "bg-white border-slate-100"
    : check.severity === "CRITICAL"
    ? "bg-rose-50 border-rose-100"
    : "bg-amber-50 border-amber-100";

  return (
    <div className={`rounded-lg border px-3 py-2.5 ${rowBg}`}>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 shrink-0">{icon}</span>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-700">{check.checkName}</span>
            {!check.passed && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold border ${
                check.severity === "CRITICAL"
                  ? "bg-rose-100 text-rose-700 border-rose-200"
                  : "bg-amber-100 text-amber-700 border-amber-200"
              }`}>
                {check.severity}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{check.message}</p>
        </div>
        {check.details && (
          <button
            onClick={() => setExpanded(!expanded)}
            className="shrink-0 text-slate-400 hover:text-slate-600 transition-colors"
          >
            {expanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        )}
      </div>
      {expanded && check.details && (
        <pre className="mt-2 text-xs font-mono bg-slate-900 text-emerald-400 rounded-lg p-3 overflow-x-auto leading-relaxed">
          {JSON.stringify(check.details, null, 2)}
        </pre>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function DecisionResultView({ run, onOverride, onOpenAuditRun }: DecisionResultViewProps) {
  const [overrideNote, setOverrideNote] = useState("");
  const [overrideBy, setOverrideBy] = useState("AP Reviewer");
  const [confirmedPO, setConfirmedPO] = useState(run.decisionResult.poMatchResult.fuzzySuggestions[0] ?? "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showEmailDraft, setShowEmailDraft] = useState(false);
  const [copied, setCopied] = useState(false);

  const cfg = STATUS_CONFIG[run.finalStatus];
  const po = run.decisionResult.poMatchResult;
  const dup = run.decisionResult.duplicateResult;

  const isMissingPO = !po.matched && !run.extracted.poNumber;
  const isDuplicateRejected = run.finalStatus === "REJECTED" && (dup.exactMatch || dup.fileHashMatch);

  async function submitOverride(action: "APPROVE" | "REJECT" | "CONFIRM_PO") {
    setIsSubmitting(true);
    try {
      const body: Record<string, string> = { action, by: overrideBy, note: overrideNote };
      if (action === "CONFIRM_PO" && confirmedPO) body.confirmedPoNumber = confirmedPO;
      const res = await fetch(`/api/runs/${run.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("Override failed");
      const updated = await res.json() as RunRecord;
      onOverride(updated);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Override failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  function copyEmail() {
    if (run.aiSummary.rejectionEmailDraft) {
      void navigator.clipboard.writeText(run.aiSummary.rejectionEmailDraft);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">

      {/* ── Executive Verdict Banner ── */}
      <div className={`px-5 py-4 border-b ${cfg.border} ${cfg.bg}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className={`p-1.5 rounded-lg ${cfg.bg} border ${cfg.border} shrink-0 mt-0.5`}>
              {cfg.icon}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-1">
                <span className={`text-sm font-bold ${cfg.color}`}>{cfg.label}</span>
                <span className={`text-xs px-2 py-0.5 rounded-full font-mono font-semibold border ${cfg.badgeCls}`}>
                  Risk {run.decisionResult.riskScore}/100
                </span>
              </div>
              <p className="text-xs text-slate-700 leading-relaxed max-w-sm">
                {run.aiSummary.executiveSummary}
              </p>
              <p className="text-xs text-slate-500 mt-1 font-mono">
                #{run.extracted.invoiceNumber} · {run.extracted.vendorName}
              </p>
            </div>
          </div>
          <div className="text-right shrink-0">
            <Num v={run.extracted.totalAmount} cls="text-xl font-bold text-slate-900" />
            <p className="text-xs text-slate-400 mt-0.5">{run.extracted.currency}</p>
            <p className="text-[10px] text-slate-400 mt-1 max-w-[140px] truncate">{run.fileName}</p>
          </div>
        </div>

        {/* Recommended action */}
        <div className={`mt-3 pt-3 border-t ${cfg.border} flex items-center gap-1.5`}>
          <TrendingDown className="w-3 h-3 text-slate-400" />
          <p className={`text-xs font-semibold ${cfg.color}`}>→ {run.aiSummary.recommendedAction}</p>
        </div>
      </div>

      <div className="p-5 space-y-5">

        {/* ── Duplicate Alert ── */}
        {isDuplicateRejected && dup.matchedRunId && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-rose-700">Duplicate Invoice Detected</p>
                <p className="text-xs text-rose-600 mt-0.5">
                  Previously processed as Run ID:{" "}
                  <span className="font-mono font-semibold">{dup.matchedRunId}</span>
                </p>
                {onOpenAuditRun && (
                  <button
                    onClick={() => onOpenAuditRun(dup.matchedRunId!)}
                    className="mt-2 inline-flex items-center gap-1.5 text-xs text-rose-700 hover:text-rose-900 font-semibold"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Inspect original run in audit drawer
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ── Side-by-side: Invoice vs PO ── */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-3">Extracted Invoice</p>
            <dl className="space-y-1.5 text-xs">
              {[
                ["Invoice #", run.extracted.invoiceNumber],
                ["Date", run.extracted.invoiceDate],
                ["Due Date", run.extracted.dueDate],
                ["PO #", run.extracted.poNumber || "—"],
                ["Terms", run.extracted.paymentTerms],
                ["Tax ID", run.extracted.vendorTaxId || "—"],
              ].map(([label, value]) => (
                <div key={label} className="flex justify-between gap-2">
                  <dt className="text-slate-400 shrink-0">{label}</dt>
                  <dd className="font-mono font-medium text-slate-700 text-right truncate">{value}</dd>
                </div>
              ))}
              <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center">
                <dt className="text-slate-400">AI Confidence</dt>
                <dd><ConfidenceBadge value={run.extracted.overallConfidence} /></dd>
              </div>
            </dl>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-3">Matched PO</p>
            {po.purchaseOrder ? (
              <dl className="space-y-1.5 text-xs">
                {[
                  ["PO Number", po.purchaseOrder.poNumber],
                  ["Dept", po.purchaseOrder.department],
                  ["GL Code", po.purchaseOrder.glCode],
                  ["PO Total", `$${po.purchaseOrder.totalAmount.toLocaleString()}`],
                  ["Prev Billed", `$${po.purchaseOrder.billedAmount.toLocaleString()}`],
                  ["Remaining", `$${(po.remainingBalance ?? 0).toLocaleString()}`],
                ].map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-2">
                    <dt className="text-slate-400 shrink-0">{label}</dt>
                    <dd className="font-mono font-medium text-slate-700 text-right truncate">{value}</dd>
                  </div>
                ))}
                <div className="pt-1.5 border-t border-slate-200 flex justify-between items-center">
                  <dt className="text-slate-400">Status</dt>
                  <dd className="font-semibold text-slate-700">{po.purchaseOrder.status.replace(/_/g, " ")}</dd>
                </div>
              </dl>
            ) : (
              <div className="space-y-2">
                <p className="text-xs text-slate-400 italic">No PO matched</p>
                {isMissingPO && po.fuzzySuggestions.length > 0 && (
                  <div className="mt-2">
                    <p className="text-xs font-semibold text-amber-700 mb-1.5">Suggested PO Candidates:</p>
                    <div className="flex flex-wrap gap-1">
                      {po.fuzzySuggestions.map((s) => (
                        <span key={s} className="px-2 py-0.5 bg-amber-100 text-amber-800 text-xs font-mono rounded-full font-semibold border border-amber-200">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* ── Variance Banner ── */}
        {po.variancePercent !== undefined && po.exceedsBudget && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-center gap-3">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <p className="text-xs text-amber-800">
              Invoice exceeds PO by{" "}
              <span className="font-mono font-bold tabular-nums">
                +${(po.exceedAmount ?? 0).toFixed(2)}
              </span>{" "}
              (<span className="font-mono font-bold">+{po.variancePercent.toFixed(1)}%</span>){" "}
              — tolerance is 2% / $50.
            </p>
          </div>
        )}

        {/* ── Line Items Table ── */}
        <div>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2">Line Items</p>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  {["Description", "Qty", "Unit Price", "Total", "Conf."].map((h) => (
                    <th key={h} className="px-3 py-2.5 text-left text-slate-500 font-semibold uppercase tracking-wider text-[10px] first:text-left last:text-right [&:not(:first-child)]:text-right">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {run.extracted.lineItems.map((item, i) => (
                  <tr key={i} className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2.5 text-slate-700 max-w-[180px] truncate">{item.description}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">{item.quantity}</td>
                    <td className="px-3 py-2.5 text-right"><Num v={item.unitPrice} cls="text-slate-600" /></td>
                    <td className="px-3 py-2.5 text-right"><Num v={item.total} cls="font-semibold text-slate-800" /></td>
                    <td className="px-3 py-2.5 text-right"><ConfidenceBadge value={item.confidence} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50">
                <tr>
                  <td colSpan={3} className="px-3 py-1.5 text-slate-500 text-xs">Subtotal</td>
                  <td className="px-3 py-1.5 text-right"><Num v={run.extracted.subtotal} cls="font-semibold text-slate-700" /></td>
                  <td />
                </tr>
                <tr>
                  <td colSpan={3} className="px-3 py-1 text-slate-500 text-xs">Tax</td>
                  <td className="px-3 py-1 text-right"><Num v={run.extracted.taxAmount} cls="text-slate-600" /></td>
                  <td />
                </tr>
                <tr className="border-t border-slate-200">
                  <td colSpan={3} className="px-3 py-2 font-bold text-slate-800 text-xs">TOTAL</td>
                  <td className="px-3 py-2 text-right"><Num v={run.extracted.totalAmount} cls="font-bold text-slate-900 text-sm" /></td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* ── Rule Audit Checklist ── */}
        <div>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2">Rule Audit Checklist</p>
          <div className="space-y-1.5">
            {run.decisionResult.checks.map((check, i) => <CheckRow key={i} check={check} />)}
          </div>
        </div>

        {/* ── Vendor Clarification Email Draft ── */}
        {run.aiSummary.rejectionEmailDraft && (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-50 border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
              <p className="text-xs font-semibold text-slate-700">Vendor Clarification Email Draft</p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowEmailDraft(!showEmailDraft)}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-medium"
                >
                  {showEmailDraft ? "Hide" : "Show"}
                </button>
                <button
                  onClick={copyEmail}
                  className="flex items-center gap-1 text-xs font-medium px-2 py-1 rounded-lg bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors"
                >
                  {copied ? <CheckCheck className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>
            {showEmailDraft && (
              <pre className="text-xs font-mono text-slate-700 p-4 whitespace-pre-wrap leading-relaxed bg-white">
                {run.aiSummary.rejectionEmailDraft}
              </pre>
            )}
          </div>
        )}

        {/* ── Stage Timing ── */}
        <div>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2">Stage Timing</p>
          <div className="flex flex-wrap gap-2">
            {Object.entries(run.stageTiming).map(([stage, ms]) => (
              <div key={stage} className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-100 rounded-lg">
                <span className="text-xs text-slate-500">{stage}</span>
                <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">{ms}ms</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Human Override Panel ── */}
        {!run.humanOverride && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-xs font-semibold text-slate-700 mb-3 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-500" />
              Human-in-the-Loop Override
            </p>
            <div className="space-y-2 mb-3">
              <input
                className="w-full text-xs rounded-lg border border-slate-200 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 font-mono text-slate-800 placeholder-slate-400"
                placeholder="Reviewer name"
                value={overrideBy}
                onChange={(e) => setOverrideBy(e.target.value)}
              />
              <textarea
                className="w-full text-xs rounded-lg border border-slate-200 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-300 resize-none text-slate-800 placeholder-slate-400"
                rows={2}
                placeholder="Justification note (optional)"
                value={overrideNote}
                onChange={(e) => setOverrideNote(e.target.value)}
              />
            </div>

            {/* Missing-PO: Confirm Suggested PO */}
            {isMissingPO && (
              <div className="mb-3 p-3 bg-amber-50 border border-amber-200 rounded-xl">
                <p className="text-xs font-semibold text-amber-700 mb-2">Confirm Suggested PO</p>
                <div className="flex gap-2">
                  <input
                    className="flex-1 text-xs rounded-lg border border-amber-200 bg-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-amber-300 font-mono text-slate-800"
                    placeholder="Enter or confirm PO number"
                    value={confirmedPO}
                    onChange={(e) => setConfirmedPO(e.target.value)}
                  />
                  <button
                    onClick={() => submitOverride("CONFIRM_PO")}
                    disabled={isSubmitting || !confirmedPO}
                    className="flex items-center gap-1.5 px-3 py-2 bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold rounded-lg disabled:opacity-50 transition-colors whitespace-nowrap"
                  >
                    <FileCheck className="w-3.5 h-3.5" />
                    Confirm & Approve
                  </button>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              {run.finalStatus !== "AUTO_APPROVED" && (
                <button
                  onClick={() => submitOverride("APPROVE")}
                  disabled={isSubmitting}
                  className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg disabled:opacity-50 transition-colors"
                >
                  <ThumbsUp className="w-3.5 h-3.5" />
                  Approve
                </button>
              )}
              <button
                onClick={() => {
                  if (run.aiSummary.rejectionEmailDraft) copyEmail();
                  void submitOverride("REJECT");
                }}
                disabled={isSubmitting}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold rounded-lg disabled:opacity-50 transition-colors ${run.finalStatus !== "AUTO_APPROVED" ? "flex-1" : "w-full"}`}
              >
                <ThumbsDown className="w-3.5 h-3.5" />
                {run.aiSummary.rejectionEmailDraft ? "Reject & Copy Email" : "Reject"}
              </button>
            </div>
          </div>
        )}

        {/* ── Override Applied Badge ── */}
        {run.humanOverride && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
            <p className="text-xs font-semibold text-indigo-700 mb-1 flex items-center gap-1.5">
              <FileCheck className="w-3.5 h-3.5" />
              Human Override Applied
            </p>
            <p className="text-xs text-indigo-600">
              <span className="font-semibold font-mono">{run.humanOverride.action}</span>
              {" "}by <span className="font-semibold">{run.humanOverride.by}</span>
              {" "}at {new Date(run.humanOverride.at).toLocaleString()}
            </p>
            {run.humanOverride.confirmedPoNumber && (
              <p className="text-xs text-indigo-500 mt-0.5">
                Confirmed PO: <span className="font-mono font-semibold">{run.humanOverride.confirmedPoNumber}</span>
              </p>
            )}
            {run.humanOverride.note && (
              <p className="text-xs text-indigo-500 mt-0.5 italic">&ldquo;{run.humanOverride.note}&rdquo;</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
