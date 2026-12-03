"use client";

import { X, Shield, Cpu, Database } from "lucide-react";
import { AP_RULES } from "@/config/rules";

export default function PolicyModal({ onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto">

        {/* Header */}
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between rounded-t-2xl z-10">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-indigo-50 rounded-lg">
              <Shield className="w-4 h-4 text-indigo-600" />
            </div>
            <h2 className="text-base font-bold text-slate-900">AP Policy Rules & Architecture</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>

        <div className="p-6 space-y-6">

          {/* Architecture */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <Cpu className="w-4 h-4 text-indigo-500" />
              Hybrid AI + Deterministic Architecture
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-4">
                <p className="text-xs font-bold text-indigo-700 mb-2">🤖 AI Layer (Gemini)</p>
                <ul className="text-xs text-indigo-600 space-y-1 list-disc list-inside">
                  <li>Multimodal PDF extraction (text + scanned)</li>
                  <li>Per-field confidence scoring</li>
                  <li>Executive AP summary generation</li>
                  <li>Rejection email drafting</li>
                </ul>
                <p className="text-xs text-indigo-400 mt-2 italic">Never performs arithmetic or decides approval</p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
                <p className="text-xs font-bold text-slate-700 mb-2">⚙️ Deterministic Engine (TypeScript)</p>
                <ul className="text-xs text-slate-600 space-y-1 list-disc list-inside">
                  <li>All math verification (no AI arithmetic)</li>
                  <li>Duplicate detection (SHA-256 + soft)</li>
                  <li>PO matching & balance tracking</li>
                  <li>Final routing decision</li>
                </ul>
                <p className="text-xs text-slate-400 mt-2 italic">Single source of truth for all business logic</p>
              </div>
            </div>
          </section>

          {/* Thresholds */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2">
              <Database className="w-4 h-4 text-slate-500" />
              Policy Thresholds
            </h3>
            <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200">
                    <th className="px-4 py-2.5 text-left text-slate-500 font-semibold uppercase tracking-wider text-[10px]">Rule</th>
                    <th className="px-4 py-2.5 text-right text-slate-500 font-semibold uppercase tracking-wider text-[10px]">Threshold</th>
                    <th className="px-4 py-2.5 text-left text-slate-500 font-semibold uppercase tracking-wider text-[10px]">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                  {[
                    ["PO variance tolerance", `${AP_RULES.TOLERANCE_PERCENT}%`, "Auto-approve if within cap"],
                    ["Tolerance dollar cap", `$${AP_RULES.TOLERANCE_MAX_DOLLARS.toFixed(2)}`, "Max variance allowed"],
                    ["Hard reject overage", `>${AP_RULES.HARD_REJECT_OVERAGE_PERCENT}%`, "→ REJECTED (>15% over remaining)"],
                    ["Line item math tolerance", `${AP_RULES.LINE_ITEM_TOLERANCE_PERCENT}%`, "Flag if exceeded"],
                    ["Total math tolerance", `${AP_RULES.TOTAL_TOLERANCE_PERCENT}%`, "Flag if exceeded"],
                    ["Rounding floor", `$${AP_RULES.ABSOLUTE_ROUNDING_FLOOR_USD}`, "Minimum delta to flag"],
                    ["Auto-approve cap", `$${AP_RULES.MAX_AUTO_APPROVE_USD.toLocaleString()}`, "→ NEEDS_REVIEW"],
                    ["Min AI confidence", `${Math.round(AP_RULES.MIN_CONFIDENCE_THRESHOLD * 100)}%`, "→ NEEDS_REVIEW (<78%)"],
                    ["Duplicate window", `${AP_RULES.DUPLICATE_WINDOW_DAYS} days`, "→ REJECTED"],
                    ["Soft dup. amount var.", `${AP_RULES.SOFT_DUPLICATE_AMOUNT_TOLERANCE_PERCENT}%`, "→ NEEDS_REVIEW"],
                    ["Fuzzy PO match", `≥${Math.round(AP_RULES.FUZZY_MATCH_THRESHOLD * 100)}% similarity`, "Suggest alternatives"],
                  ].map(([rule, threshold, action]) => (
                    <tr key={rule} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-2.5 text-slate-700 font-medium">{rule}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-indigo-700">{threshold}</td>
                      <td className="px-4 py-2.5 text-slate-500">{action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Risk Weights */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-3">Risk Score Weights (0–100)</h3>
            <div className="grid grid-cols-2 gap-2">
              {Object.entries(AP_RULES.RISK_WEIGHTS).map(([key, weight]) => (
                <div key={key} className="flex items-center justify-between px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg">
                  <span className="text-xs text-slate-600 capitalize">{key.replace(/([A-Z])/g, " $1")}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden">
                      <div className="h-full bg-indigo-400 rounded-full" style={{ width: `${weight}%` }} />
                    </div>
                    <span className="text-xs font-mono font-semibold text-slate-700">{weight}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Routing Logic */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-3">Decision Routing Logic</h3>
            <div className="space-y-2">
              {[
                {
                  status: "REJECTED",
                  cls: "bg-rose-50 border-rose-200",
                  textCls: "text-rose-700",
                  conditions: [
                    "Math verification fails (sum ≠ total)",
                    "Exact duplicate invoice # detected",
                    "File hash duplicate (same PDF)",
                    "PO not found in system (non-empty PO#)",
                    "PO belongs to a different vendor (vendor-PO mismatch)",
                    "Invoice exceeds PO remaining balance by >15%",
                    "PO is FULLY_BILLED or CLOSED",
                  ],
                },
                {
                  status: "NEEDS_REVIEW",
                  cls: "bg-amber-50 border-amber-200",
                  textCls: "text-amber-700",
                  conditions: [
                    "Risk score ≥ 20",
                    "AI confidence < 78%",
                    "Unknown / unapproved vendor",
                    "Missing PO # on invoice",
                    "Invoice date after PO expiry date",
                    "Invoice currency differs from PO currency",
                    "PO variance between 2% and 15%",
                    "Invoice > $50,000 (auto-approve cap)",
                    "Soft duplicate detected",
                  ],
                },
                {
                  status: "AUTO_APPROVED",
                  cls: "bg-emerald-50 border-emerald-200",
                  textCls: "text-emerald-700",
                  conditions: [
                    "All checks pass",
                    "Risk score < 20",
                    "AI confidence ≥ 78%",
                    "Invoice ≤ $50,000",
                    "PO matched within 2% / $50 tolerance",
                    "No duplicates found",
                  ],
                },
              ].map((item) => (
                <div key={item.status} className={`rounded-xl border p-3.5 ${item.cls}`}>
                  <p className={`text-xs font-bold mb-2 ${item.textCls}`}>{item.status}</p>
                  <ul className="text-xs text-slate-600 space-y-0.5">
                    {item.conditions.map((c) => (
                      <li key={c} className="flex items-start gap-1.5">
                        <span className="mt-0.5 shrink-0">•</span>
                        {c}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
