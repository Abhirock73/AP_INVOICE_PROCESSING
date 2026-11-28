"use client";

import { useEffect, useState } from "react";
import { Clock, BookOpen, RefreshCw } from "lucide-react";
import type { POLedgerEntry } from "@/types/invoice";

const STATUS_COLORS: Record<string, string> = {
  OPEN: "bg-emerald-100 text-emerald-700 border-emerald-200",
  PARTIALLY_BILLED: "bg-amber-100 text-amber-700 border-amber-200",
  FULLY_BILLED: "bg-rose-100 text-rose-700 border-rose-200",
  CLOSED: "bg-slate-100 text-slate-600 border-slate-200",
};

function UtilizationBar({ pct }: { pct: number }) {
  const color = pct >= 90 ? "bg-rose-400" : pct >= 70 ? "bg-amber-400" : "bg-emerald-400";
  return (
    <div className="flex items-center gap-2">
      <div className="w-24 h-2 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full transition-all duration-500 ${color}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
      <span className="text-xs font-mono tabular-nums text-slate-600 w-10 text-right">{Math.round(pct)}%</span>
    </div>
  );
}

export default function POLedgerView() {
  const [entries, setEntries] = useState<POLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);

  function loadEntries() {
    setLoading(true);
    fetch("/api/pos")
      .then((r) => r.json() as Promise<POLedgerEntry[]>)
      .then(setEntries)
      .finally(() => setLoading(false));
  }

  useEffect(() => { loadEntries(); }, []);

  const totalBudget = entries.reduce((s, e) => s + e.totalAmount, 0);
  const totalBilled = entries.reduce((s, e) => s + e.billedAmount, 0);
  const totalRemaining = entries.reduce((s, e) => s + e.remainingBalance, 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-slate-400 gap-2">
        <Clock className="w-5 h-5 animate-spin" />
        <span className="text-sm">Loading PO ledger…</span>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Summary Cards */}
      <div className="grid grid-cols-3 gap-4">
        {[
          {
            label: "Total PO Budget",
            value: `$${totalBudget.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
            cls: "bg-white border-slate-200",
            valueCls: "text-slate-900",
          },
          {
            label: "Total Billed",
            value: `$${totalBilled.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
            cls: "bg-amber-50 border-amber-200",
            valueCls: "text-amber-800",
          },
          {
            label: "Remaining Available",
            value: `$${totalRemaining.toLocaleString("en-US", { minimumFractionDigits: 2 })}`,
            cls: "bg-emerald-50 border-emerald-200",
            valueCls: "text-emerald-800",
          },
        ].map((c) => (
          <div key={c.label} className={`rounded-xl border p-4 shadow-[0_1px_3px_rgba(15,23,42,0.06)] ${c.cls}`}>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{c.label}</p>
            <p className={`text-xl font-bold font-mono tabular-nums mt-1 ${c.valueCls}`}>{c.value}</p>
          </div>
        ))}
      </div>

      {/* PO Table */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Purchase Order Ledger</h2>
          <span className="ml-auto text-xs text-slate-400">{entries.length} purchase orders</span>
          <button
            onClick={loadEntries}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 transition-colors border border-indigo-100"
          >
            <RefreshCw className="w-3 h-3" />
            Refresh
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                {["PO Number", "Vendor", "Description", "Dept", "GL", "Total Budget", "Billed", "Remaining", "Utilization", "Status", "Expires"].map((h) => (
                  <th key={h} className="px-4 py-3 text-left text-[10px] font-semibold uppercase tracking-wider text-slate-500 whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.map((po) => (
                <tr key={po.id} className="hover:bg-indigo-50/40 transition-colors">
                  <td className="px-4 py-3.5 font-mono font-semibold text-slate-800 whitespace-nowrap">
                    {po.poNumber}
                  </td>
                  <td className="px-4 py-3.5 text-slate-600 max-w-[140px] truncate">{po.vendorName}</td>
                  <td className="px-4 py-3.5 text-slate-500 max-w-[180px] truncate">{po.description}</td>
                  <td className="px-4 py-3.5 text-slate-500 whitespace-nowrap">{po.department}</td>
                  <td className="px-4 py-3.5 font-mono text-slate-500">{po.glCode}</td>
                  <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-slate-800">
                    ${po.totalAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3.5 font-mono tabular-nums text-amber-700">
                    ${po.billedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3.5 font-mono tabular-nums font-semibold text-emerald-700">
                    ${po.remainingBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </td>
                  <td className="px-4 py-3.5">
                    <UtilizationBar pct={po.utilizationPercent} />
                  </td>
                  <td className="px-4 py-3.5">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${STATUS_COLORS[po.status] ?? "bg-slate-100 text-slate-600 border-slate-200"}`}>
                      {po.status.replace(/_/g, " ")}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-slate-400 font-mono whitespace-nowrap">{po.expiresAt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
