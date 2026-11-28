"use client";

import { FileText, LayoutDashboard, BookOpen, Shield, RotateCcw, Zap } from "lucide-react";
import type { TabId } from "@/app/page";

interface HeaderProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  onShowPolicy: () => void;
}

const TABS: { id: TabId; label: string; icon: React.ReactNode }[] = [
  { id: "pipeline", label: "Live Pipeline", icon: <FileText className="w-3.5 h-3.5" /> },
  { id: "dashboard", label: "Operations", icon: <LayoutDashboard className="w-3.5 h-3.5" /> },
  { id: "ledger", label: "PO Ledger", icon: <BookOpen className="w-3.5 h-3.5" /> },
];

export default function Header({ activeTab, onTabChange, onShowPolicy }: HeaderProps) {
  async function handleReset() {
    if (!confirm("Reset all demo data to initial seed state? This cannot be undone.")) return;
    try {
      await fetch("/api/reset", { method: "POST" });
      window.location.reload();
    } catch {
      alert("Reset failed — check console");
    }
  }

  return (
    <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">

          {/* ── Brand ── */}
          <div className="flex items-center gap-3 shrink-0">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center shadow-sm">
              <FileText className="w-4 h-4 text-white" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-sm font-bold text-slate-900 leading-tight">InvoiceFlow AP</h1>
              <p className="text-[10px] text-slate-500 leading-tight">Accounts Payable Automation</p>
            </div>
            <span className="hidden lg:inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 text-[10px] font-semibold rounded-full border border-indigo-100">
              <Zap className="w-2.5 h-2.5" />
              Hybrid AI + Deterministic
            </span>
          </div>

          {/* ── Tab Switcher ── */}
          <nav className="flex items-center bg-slate-100 p-1 rounded-xl gap-0.5">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
                  activeTab === tab.id
                    ? "bg-white text-slate-900 shadow-sm font-semibold"
                    : "text-slate-600 hover:text-slate-900 hover:bg-white/50"
                }`}
              >
                {tab.icon}
                {tab.label}
              </button>
            ))}
          </nav>

          {/* ── Actions ── */}
          <div className="flex items-center gap-2 shrink-0">
            {/* Gemini live indicator */}
            <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span className="text-[10px] font-medium text-slate-600">Gemini Live</span>
            </div>

            <button
              onClick={onShowPolicy}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Policy</span>
            </button>

            <button
              onClick={handleReset}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg transition-colors border border-amber-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Reset Demo</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
