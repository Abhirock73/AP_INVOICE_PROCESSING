"use client";

import { useEffect, useState, useCallback } from "react";
import {
  CheckCircle, Clock, XCircle, AlertTriangle, TrendingUp,
  DollarSign, ChevronRight, X, RefreshCw
} from "lucide-react";
import type { RunRecord, DecisionStatus, RunsResponse, KPISummary } from "@/types/invoice";
import DecisionResultView from "./DecisionResultView";

interface DashboardViewProps {
  initialAuditRunId?: string | null;
  onAuditRunConsumed?: () => void;
}

const STATUS_CFG: Record<DecisionStatus, { label: string; pill: string; dot: string }> = {
  AUTO_APPROVED: {
    label: "Approved",
    pill: "text-emerald-700 bg-emerald-50 border border-emerald-200",
    dot: "bg-emerald-500",
  },
  NEEDS_REVIEW: {
    label: "Review",
    pill: "text-amber-700 bg-amber-50 border border-amber-200",
    dot: "bg-amber-500",
  },
  REJECTED: {
    label: "Rejected",
    pill: "text-rose-700 bg-rose-50 border border-rose-200",
    dot: "bg-rose-500",
  },
};

function KPICard({
  label, value, sub, icon, iconBg, border,
}: {
  label: string; value: string | number; sub?: string;
  icon: React.ReactNode; iconBg: string; border: string;
}) {
  return (
    <div className={`bg-white rounded-xl border p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ${border}`}>
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-0.5">{value}</p>
          {sub && <p className="text-xs text-slate-400 mt-0.5">{sub}</p>}
        </div>
        <div className={`p-2 rounded-lg ${iconBg}`}>{icon}</div>
      </div>
    </div>
  );
}

export default function DashboardView({ initialAuditRunId, onAuditRunConsumed }: DashboardViewProps) {
  const [data, setData] = useState<RunsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [filterStatus, setFilterStatus] = useState<DecisionStatus | "ALL">("ALL");
  const [selectedRun, setSelectedRun] = useState<RunRecord | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/runs");
      const json = await res.json() as RunsResponse;
      setData(json);
      if (initialAuditRunId) {
        const run = json.runs.find((r) => r.id === initialAuditRunId);
        if (run) setSelectedRun(run);
        onAuditRunConsumed?.();
      }
    } finally {
      setLoading(false);
    }
  }, [initialAuditRunId, onAuditRunConsumed]);

  useEffect(() => { void loadData(); }, [loadData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
        <Clock className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading dashboard…</span>
      </div>
    );
  }
  if (!data) return null;

  const kpi: KPISummary = data.kpi;
  const filteredRuns = data.runs.filter((r) => filterStatus === "ALL" || r.finalStatus === filterStatus);

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <KPICard
          label="Total Invoices"
          value={kpi.total}
          icon={<TrendingUp className="w-4 h-4 text-slate-600" />}
          iconBg="bg-slate-100"
          border="border-slate-200"
        />
        <KPICard
          label="Auto Approved"
          value={kpi.autoApproved}
          sub={kpi.total > 0 ? `${Math.round((kpi.autoApproved / kpi.total) * 100)}%` : "0%"}
          icon={<CheckCircle className="w-4 h-4 text-emerald-600" />}
          iconBg="bg-emerald-50"
          border="border-emerald-200"
        />
        <KPICard
          label="Needs Review"
          value={kpi.needsReview}
          icon={<AlertTriangle className="w-4 h-4 text-amber-600" />}
          iconBg="bg-amber-50"
          border="border-amber-200"
        />
        <KPICard
          label="Rejected"
          value={kpi.rejected}
          icon={<XCircle className="w-4 h-4 text-rose-600" />}
          iconBg="bg-rose-50"
          border="border-rose-200"
        />
        <KPICard
          label="Avg Risk Score"
          value={`${kpi.avgRiskScore}`}
          sub="out of 100"
          icon={<TrendingUp className="w-4 h-4 text-indigo-600" />}
          iconBg="bg-indigo-50"
          border="border-slate-200"
        />
        <KPICard
          label="Total Value"
          value={`$${(kpi.totalInvoiceValue / 1000).toFixed(1)}k`}
          icon={<DollarSign className="w-4 h-4 text-slate-600" />}
          iconBg="bg-slate-100"
          border="border-slate-200"
        />
      </div>

      {/* Run History Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between flex-wrap gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Run History</h2>
          <div className="flex items-center gap-1.5">
            {(["ALL", "AUTO_APPROVED", "NEEDS_REVIEW", "REJECTED"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${
                  filterStatus === s
                    ? "bg-slate-800 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {s === "ALL" ? "All" : STATUS_CFG[s].label}
              </button>
            ))}
            <button
              onClick={() => void loadData()}
              className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors border border-indigo-100"
            >
              <RefreshCw className="w-3 h-3" />
              Refresh
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["Date", "Invoice #", "Vendor", "Amount", "Status", "Risk", "Override", ""].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRuns.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-sm text-slate-400">No runs found</td></tr>
              ) : filteredRuns.map((run) => {
                const cfg = STATUS_CFG[run.finalStatus];
                return (
                  <tr
                    key={run.id}
                    className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                    onClick={() => setSelectedRun(run)}
                  >
                    <td className="px-4 py-3.5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(run.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3.5 font-mono font-semibold text-slate-800">
                      {run.extracted.invoiceNumber}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 max-w-[160px] truncate">
                      {run.extracted.vendorName}
                    </td>
                    <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-slate-800">
                      ${run.extracted.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-4 py-3.5">
                      <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${cfg.pill}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
                        {cfg.label}
                      </span>
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <div className="w-14 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              run.decisionResult.riskScore >= 60 ? "bg-rose-400"
                              : run.decisionResult.riskScore >= 30 ? "bg-amber-400"
                              : "bg-emerald-400"
                            }`}
                            style={{ width: `${run.decisionResult.riskScore}%` }}
                          />
                        </div>
                        <span className="font-mono tabular-nums text-slate-500">
                          {run.decisionResult.riskScore}
                        </span>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-slate-400">
                      {run.humanOverride
                        ? <span className="font-semibold text-indigo-600">{run.humanOverride.action}</span>
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5">
                      <ChevronRight className="w-4 h-4 text-slate-300" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audit Drawer */}
      {selectedRun && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px]"
            onClick={() => setSelectedRun(null)}
          />
          <div className="relative bg-white w-full max-w-2xl h-full overflow-y-auto shadow-2xl border-l border-slate-200">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-3.5 flex items-center justify-between z-10">
              <p className="text-sm font-semibold text-slate-900">
                Audit Detail —{" "}
                <span className="font-mono text-slate-500 text-xs">{selectedRun.id}</span>
              </p>
              <button
                onClick={() => setSelectedRun(null)}
                className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors"
              >
                <X className="w-4 h-4 text-slate-500" />
              </button>
            </div>
            <div className="p-5">
              <DecisionResultView
                run={selectedRun}
                onOverride={(updated) => { setSelectedRun(updated); void loadData(); }}
                onOpenAuditRun={(id) => {
                  const r = data.runs.find((run) => run.id === id);
                  if (r) setSelectedRun(r);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
