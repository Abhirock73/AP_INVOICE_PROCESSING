"use client";

import { useState, useCallback, useRef } from "react";
import { Upload, FileText, AlertCircle, Loader2, X, ChevronRight } from "lucide-react";
import type { StreamEvent, RunRecord } from "@/types/invoice";

interface SampleScenario {
  id: string;
  num: string;
  title: string;
  description: string;
  detail: string;
  expectedResult: "AUTO_APPROVED" | "NEEDS_REVIEW" | "REJECTED";
  resultLabel: string;
  resultCls: string;
}

const SAMPLES: SampleScenario[] = [
  {
    id: "01-happy-path-acme-cloud",
    num: "01",
    title: "Happy Path",
    description: "Acme Cloud Systems — exact PO match, $4,250.00",
    detail: "Clean digital PDF · PO-2026-1001 · All checks pass",
    expectedResult: "AUTO_APPROVED",
    resultLabel: "Auto Approved",
    resultCls: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "02-split-po-partial-billing",
    num: "02",
    title: "Split PO",
    description: "BluePeak Phase 2 — $3,400 of $3,500 remaining",
    detail: "Partial bill · Cumulative balance → $100 left after",
    expectedResult: "AUTO_APPROVED",
    resultLabel: "Auto Approved",
    resultCls: "bg-emerald-100 text-emerald-700",
  },
  {
    id: "03-tax-and-surcharge-variance",
    num: "03",
    title: "Surcharge Variance",
    description: "Clearview +$225 unapproved surcharge (+9%)",
    detail: "Exceeds 2% tolerance but < 15% → flagged for review",
    expectedResult: "NEEDS_REVIEW",
    resultLabel: "Needs Review",
    resultCls: "bg-amber-100 text-amber-700",
  },
  {
    id: "04-duplicate-invoice",
    num: "04",
    title: "Duplicate Invoice",
    description: "Northstar INV-88412 resubmission",
    detail: "Same invoice# as seeded historical run → rejected",
    expectedResult: "REJECTED",
    resultLabel: "Rejected",
    resultCls: "bg-rose-100 text-rose-700",
  },
  {
    id: "05-scanned-missing-po",
    num: "05",
    title: "Scanned / No PO",
    description: "Vertex Security — image-only PDF, missing PO#",
    detail: "Raster OCR · No PO# · Suggests PO-2026-1005",
    expectedResult: "NEEDS_REVIEW",
    resultLabel: "Needs Review",
    resultCls: "bg-amber-100 text-amber-700",
  },
];

interface UploadPanelProps {
  onEventsUpdate: (events: StreamEvent[], finalRun?: RunRecord) => void;
  onProcessingChange: (processing: boolean) => void;
  onReset: () => void;
}

export default function UploadPanel({ onEventsUpdate, onProcessingChange, onReset }: UploadPanelProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const startProcessing = useCallback(
    async (formData: FormData, name: string) => {
      setIsProcessing(true);
      setFileName(name);
      setError(null);
      onProcessingChange(true);
      onReset();

      const events: StreamEvent[] = [];
      let finalRun: RunRecord | undefined;

      try {
        const response = await fetch("/api/process-invoice", { method: "POST", body: formData });
        if (!response.ok || !response.body) throw new Error(`Server error: ${response.status}`);

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const parts = buffer.split("\n\n");
          buffer = parts.pop() ?? "";
          for (const part of parts) {
            const line = part.trim();
            if (!line.startsWith("data: ")) continue;
            try {
              const event = JSON.parse(line.slice(6)) as StreamEvent;
              events.push(event);
              if (event.type === "pipeline_complete" && event.data) {
                const data = event.data as { run?: RunRecord };
                if (data.run) finalRun = data.run;
              }
              onEventsUpdate([...events], finalRun);
            } catch { /* skip malformed */ }
          }
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Processing failed");
      } finally {
        setIsProcessing(false);
        onProcessingChange(false);
      }
    },
    [onEventsUpdate, onProcessingChange, onReset]
  );

  const handleFile = useCallback(
    (file: File) => {
      if (!file.name.endsWith(".pdf")) { setError("Please upload a PDF file"); return; }
      if (file.size > 20 * 1024 * 1024) { setError("File must be under 20 MB"); return; }
      const fd = new FormData();
      fd.append("file", file);
      void startProcessing(fd, file.name);
    },
    [startProcessing]
  );

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-[0_1px_3px_rgba(15,23,42,0.06)] overflow-hidden">
      {/* Card header */}
      <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Invoice Upload</h2>
          <p className="text-xs text-slate-500 mt-0.5">Upload a vendor PDF or load a sample scenario</p>
        </div>
        <div className="flex items-center gap-1.5">
          {["Digital PDF", "Scanned OCR", "Live SSE"].map((cap) => (
            <span key={cap} className="bg-slate-100 text-slate-500 rounded-full px-2 py-0.5 text-[10px] font-medium hidden sm:inline">
              {cap}
            </span>
          ))}
        </div>
      </div>

      <div className="p-5 space-y-4">
        {/* Drop Zone */}
        <div
          onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault(); setIsDragging(false);
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
          onClick={() => !isProcessing && fileInputRef.current?.click()}
          className={`relative border-2 border-dashed rounded-xl p-7 text-center cursor-pointer transition-all duration-200 ${
            isDragging
              ? "border-indigo-400 bg-indigo-50/70 scale-[1.01]"
              : isProcessing
              ? "border-indigo-200 bg-indigo-50/40 cursor-default"
              : "border-slate-300 hover:border-indigo-400 hover:bg-indigo-50/40 hover:shadow-sm"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
          />
          <div className="flex flex-col items-center gap-2.5">
            <div className={`p-3 rounded-xl transition-colors ${isProcessing ? "bg-indigo-100" : "bg-slate-100 group-hover:bg-indigo-100"}`}>
              {isProcessing
                ? <Loader2 className="w-7 h-7 text-indigo-600 animate-spin" />
                : <Upload className="w-7 h-7 text-slate-400" />}
            </div>
            {isProcessing ? (
              <>
                <p className="text-sm font-semibold text-indigo-700">
                  Processing <span className="font-mono">{fileName}</span>…
                </p>
                <p className="text-xs text-indigo-500">Watch the Live Execution Trace below</p>
              </>
            ) : (
              <>
                <p className="text-sm font-semibold text-slate-700">Drop PDF here or click to browse</p>
                <p className="text-xs text-slate-400">Text or scanned image PDF · Max 20 MB</p>
              </>
            )}
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="flex items-start gap-2 p-3 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 text-xs">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1">{error}</span>
            <button onClick={() => setError(null)} className="shrink-0 text-rose-500 hover:text-rose-700">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Sample Scenarios */}
        <div>
          <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest mb-2.5">
            Sample Scenarios
          </p>
          <div className="grid grid-cols-1 gap-2">
            {SAMPLES.map((s) => (
              <button
                key={s.id}
                onClick={async () => {
                  if (isProcessing) return;
                  // Fetch the PDF in the browser and send it as a real File upload.
                  // This avoids server-side fs.readFile which breaks on Vercel.
                  try {
                    const res = await fetch(`/samples/${s.id}.pdf`);
                    if (!res.ok) throw new Error(`Could not load sample PDF (${res.status})`);
                    const blob = await res.blob();
                    const pdfFile = new File([blob], `${s.id}.pdf`, { type: "application/pdf" });
                    const fd = new FormData();
                    fd.append("file", pdfFile);
                    void startProcessing(fd, `${s.id}.pdf`);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Failed to load sample PDF");
                  }
                }}
                disabled={isProcessing}
                className="group flex items-center gap-3 px-3.5 py-3 rounded-xl border border-slate-200 bg-white text-left transition-all hover:border-indigo-300 hover:shadow-md hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:shadow-none"
              >
                {/* Number badge */}
                <span className="shrink-0 w-7 h-7 flex items-center justify-center rounded-lg bg-slate-100 text-slate-600 font-mono text-xs font-bold group-hover:bg-indigo-100 group-hover:text-indigo-700 transition-colors">
                  {s.num}
                </span>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900">{s.title}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold ${s.resultCls}`}>
                      {s.resultLabel}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5 truncate">{s.description}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 italic truncate">{s.detail}</p>
                </div>

                {/* Arrow */}
                <FileText className="w-4 h-4 shrink-0 text-slate-300 group-hover:text-indigo-500 transition-colors" />
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-300 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
