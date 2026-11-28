"use client";

import { useState } from "react";
import Header from "@/components/Header";
import UploadPanel from "@/components/UploadPanel";
import LiveRunStepper from "@/components/LiveRunStepper";
import DecisionResultView from "@/components/DecisionResultView";
import DashboardView from "@/components/DashboardView";
import POLedgerView from "@/components/POLedgerView";
import PolicyModal from "@/components/PolicyModal";
import SetupBanner from "@/components/SetupBanner";
import type { StreamEvent, RunRecord } from "@/types/invoice";

export type TabId = "pipeline" | "dashboard" | "ledger";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<TabId>("pipeline");
  const [showPolicy, setShowPolicy] = useState(false);
  const [events, setEvents] = useState<StreamEvent[]>([]);
  const [currentRun, setCurrentRun] = useState<RunRecord | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [auditRunId, setAuditRunId] = useState<string | null>(null);

  function handleReset() { setEvents([]); setCurrentRun(null); }

  function handleNewEvents(newEvents: StreamEvent[], finalRun?: RunRecord) {
    setEvents(newEvents);
    if (finalRun) setCurrentRun(finalRun);
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <SetupBanner />
      <Header activeTab={activeTab} onTabChange={setActiveTab} onShowPolicy={() => setShowPolicy(true)} />

      <main className="flex-1 max-w-screen-2xl mx-auto w-full px-4 py-6 sm:px-6 lg:px-8">
        {activeTab === "pipeline" && (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            <div className="space-y-6">
              <UploadPanel
                onEventsUpdate={handleNewEvents}
                onProcessingChange={setIsProcessing}
                onReset={handleReset}
              />
              <LiveRunStepper events={events} isProcessing={isProcessing} />
            </div>
            <div>
              {currentRun ? (
                <DecisionResultView
                  run={currentRun}
                  onOverride={setCurrentRun}
                  onOpenAuditRun={(id) => { setAuditRunId(id); setActiveTab("dashboard"); }}
                />
              ) : (
                <div className="h-full min-h-[400px] flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-200 bg-white text-slate-400">
                  <svg className="w-14 h-14 mb-3 opacity-20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                  <p className="text-sm font-medium">No invoice processed yet</p>
                  <p className="text-xs mt-1">Upload a PDF or load a sample scenario</p>
                </div>
              )}
            </div>
          </div>
        )}
        {activeTab === "dashboard" && (
          <DashboardView initialAuditRunId={auditRunId} onAuditRunConsumed={() => setAuditRunId(null)} />
        )}
        {activeTab === "ledger" && <POLedgerView />}
      </main>

      {showPolicy && <PolicyModal onClose={() => setShowPolicy(false)} />}
    </div>
  );
}
