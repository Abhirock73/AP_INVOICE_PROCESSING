"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, X, CreditCard } from "lucide-react";

type BannerType = "missing_key" | "billing_error" | null;

export default function SetupBanner() {
  const [bannerType, setBannerType] = useState<BannerType>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    // Check if the API key is missing
    fetch("/api/check-setup")
      .then((r) => r.json())
      .then((data: { apiKeyMissing?: boolean }) => {
        if (data.apiKeyMissing) setBannerType("missing_key");
      })
      .catch(() => {}); // silent
  }, []);

  if (!bannerType || dismissed) return null;

  if (bannerType === "billing_error") {
    return (
      <div className="bg-rose-50 border-b border-rose-200 px-4 py-3">
        <div className="max-w-7xl mx-auto flex items-start gap-3">
          <CreditCard className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs text-rose-800">
            <span className="font-bold">Gemini API billing required: </span>
            The free tier is unavailable for this project. Please{" "}
            <a
              href="https://aistudio.google.com/billing"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold hover:text-rose-900"
            >
              upgrade to paid tier at aistudio.google.com/billing
            </a>{" "}
            to enable PDF extraction. All other app features (dashboard, PO ledger, policy rules) remain functional.
          </div>
          <button onClick={() => setDismissed(true)} className="shrink-0 text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-4 py-3">
      <div className="max-w-7xl mx-auto flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="flex-1 text-xs text-amber-800">
          <span className="font-bold">Setup required: </span>
          <code className="bg-amber-100 px-1 py-0.5 rounded font-mono">GEMINI_API_KEY</code> is missing or still a placeholder in{" "}
          <code className="bg-amber-100 px-1 py-0.5 rounded font-mono">.env.local</code>.
          {" "}The pipeline will fail until you add your key.
        </div>
        <button onClick={() => setDismissed(true)} className="shrink-0 text-amber-600 hover:text-amber-800">
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
