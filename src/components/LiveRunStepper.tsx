"use client";

import { Check, X, Loader2, AlertCircle } from "lucide-react";
import type { StreamEvent, StageStatus } from "@/types/invoice";
import { AP_RULES } from "@/config/rules";

interface LiveRunStepperProps {
  events: StreamEvent[];
  isProcessing: boolean;
}

const STAGE_ICONS = ["🤖", "🧮", "🔁", "📋", "⚖️"];
const STAGE_DESCRIPTIONS = [
  "Gemini multimodal extraction → strict JSON schema",
  "Recompute line sums + subtotal + tax = total",
  "SHA-256 + exact/soft invoice match detection",
  "Exact PO lookup, cumulative balance, fuzzy suggest",
  "Risk score + routing decision + AI executive summary",
];

function getStageStatus(stageNum: number, events: StreamEvent[]): {
  status: StageStatus;
  durationMs?: number;
  details?: unknown;
} {
  const stageEvents = events.filter((e) => e.stage === stageNum);
  const complete = stageEvents.find((e) => e.type === "stage_complete");
  const error = stageEvents.find((e) => e.type === "stage_error");
  const running = stageEvents.find((e) => e.type === "stage_start" && e.status === "running");

  if (error) return { status: "error", durationMs: error.durationMs, details: error.error };
  if (complete) return { status: "done", durationMs: complete.durationMs, details: complete.data };
  if (running) return { status: "running" };
  return { status: "pending" };
}

function StatusIcon({ status, idx }: { status: StageStatus; idx: number }) {
  if (status === "done")
    return (
      <div className="w-7 h-7 rounded-full bg-emerald-500 flex items-center justify-center shadow-sm">
        <Check className="w-3.5 h-3.5 text-white" />
      </div>
    );
  if (status === "error")
    return (
      <div className="w-7 h-7 rounded-full bg-rose-500 flex items-center justify-center shadow-sm">
        <X className="w-3.5 h-3.5 text-white" />
      </div>
    );
  if (status === "running")
    return (
      <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center shadow-sm ring-4 ring-indigo-100 animate-pulse">
        <Loader2 className="w-3.5 h-3.5 text-white animate-spin" />
      </div>
    );
  return (
    <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center">
      <span className="text-[10px] font-mono font-bold text-slate-400">
        {String(idx + 1).padStart(2, "0")}
      </span>
    </div>
  );
}

function DetailPills({ details }: { details: unknown }) {
  if (!details || typeof details !== "object") return null;
  const entries = Object.entries(details as Record<string, unknown>).slice(0, 4);
  return (
    <div className="flex flex-wrap gap-1 mt-2">
      {entries.map(([k, v]) => (
        <span key={k} className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 rounded text-xs font-mono text-slate-600">
          <span className="text-slate-400">{k}:</span>
          <span className="text-slate-800">
            {typeof v === "number" ? (Number.isInteger(v) ? v : v.toFixed(2)) : String(v)}
          </span>
        </span>
      ))}
    </div>
  );
}

export default function LiveRunStepper({ events, isProcessing }: LiveRunStepperProps) {
  const hasStarted = events.length > 0;

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
      {/* Header */}
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Live Execution Trace</h2>
          <p className="text-xs text-slate-500 mt-0.5">Real-time stage-by-stage pipeline progress</p>
        </div>
        {isProcessing && (
          <span className="flex items-center gap-1.5 text-xs text-indigo-600 font-medium bg-indigo-50 px-2.5 py-1 rounded-full border border-indigo-100">
            <Loader2 className="w-3 h-3 animate-spin" />
            Running…
          </span>
        )}
      </div>

      <div className="p-5">
        {!hasStarted ? (
          /* ── Idle: Static pipeline preview ── */
          <div className="space-y-0">
            {AP_RULES.STAGES.map((stageName, idx) => {
              const isLast = idx === AP_RULES.STAGES.length - 1;
              return (
                <div key={stageName} className="flex gap-3.5">
                  {/* connector */}
                  <div className="flex flex-col items-center">
                    <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0">
                      <span className="text-[10px] font-mono font-bold text-slate-400">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                    </div>
                    {!isLast && (
                      <div className="w-px flex-1 my-1 bg-slate-100" style={{ minHeight: "1.75rem" }} />
                    )}
                  </div>
                  {/* content */}
                  <div className={`flex-1 ${isLast ? "pb-0" : "pb-5"}`}>
                    <p className="text-xs font-semibold text-slate-400">
                      {STAGE_ICONS[idx]} {stageName}
                    </p>
                    <p className="text-[10px] text-slate-300 mt-0.5 italic">{STAGE_DESCRIPTIONS[idx]}</p>
                  </div>
                </div>
              );
            })}
            <div className="mt-4 pt-4 border-t border-slate-100 text-center">
              <p className="text-xs text-slate-400">Upload a PDF or load a sample scenario to begin</p>
            </div>
          </div>
        ) : (
          /* ── Active: Running pipeline ── */
          <ol className="relative space-y-0">
            {AP_RULES.STAGES.map((stageName, idx) => {
              const stageNum = idx + 1;
              const { status, durationMs, details } = getStageStatus(stageNum, events);
              const isLast = idx === AP_RULES.STAGES.length - 1;

              return (
                <li key={stageName} className="flex gap-3.5">
                  {/* Connector line */}
                  <div className="flex flex-col items-center">
                    <StatusIcon status={status} idx={idx} />
                    {!isLast && (
                      <div
                        className={`w-px flex-1 my-1 transition-colors duration-500 ${status === "done" ? "bg-emerald-200" : "bg-slate-100"}`}
                        style={{ minHeight: "2rem" }}
                      />
                    )}
                  </div>

                  {/* Stage content */}
                  <div className={`flex-1 ${isLast ? "pb-1" : "pb-5"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className={`text-sm font-semibold transition-colors ${
                          status === "done" ? "text-slate-900"
                          : status === "error" ? "text-rose-700"
                          : status === "running" ? "text-indigo-700"
                          : "text-slate-400"
                        }`}>
                          {STAGE_ICONS[idx]} {stageName}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">{STAGE_DESCRIPTIONS[idx]}</p>
                      </div>
                      {durationMs !== undefined && (
                        <span className="shrink-0 text-xs font-mono font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                          {durationMs}ms
                        </span>
                      )}
                    </div>

                    {status === "running" && (
                      <div className="mt-2 h-1 bg-slate-100 rounded-full overflow-hidden">
                        <div className="h-full bg-indigo-400 rounded-full animate-pulse w-2/3 transition-all" />
                      </div>
                    )}

                    {status === "done" && Boolean(details) && <DetailPills details={details} />}

                    {status === "error" && (
                      <div className="mt-2 flex items-start gap-1.5 text-xs text-rose-600 bg-rose-50 border border-rose-100 rounded-lg px-3 py-2">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span className="font-mono break-all">{String(details)}</span>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </div>
  );
}
