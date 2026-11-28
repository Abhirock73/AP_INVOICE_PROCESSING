# InvoiceFlow AP — AI-Powered Accounts Payable Invoice Automation

> From messy digital or scanned vendor PDF invoices to auditable, reasoned AP decisions (`AUTO_APPROVED` / `NEEDS_REVIEW` / `REJECTED`) in real time — with every dollar of math verified deterministically and every exception routed to a human reviewer.

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?logo=typescript)
![Gemini SDK](https://img.shields.io/badge/@google%2Fgenai-0.14-orange?logo=google)
![Vitest](https://img.shields.io/badge/Vitest-2.0-green?logo=vitest)
![Vercel](https://img.shields.io/badge/Vercel-Live-black?logo=vercel)

| | |
|---|---|
| **🚀 Live App** | **https://ap-invoice-processing.vercel.app/** |
| **🎬 5-Minute Demo Video** | `[Add Loom Link Here]` |

---

## The Problem

AP teams at growing companies face a consistent set of bottlenecks:

- **Multi-vendor PDF chaos** — invoices arrive as clean text PDFs, low-res scans, or image-only faxes, each in a different format.
- **Split POs & cumulative billing** — a single Purchase Order may be billed across 3–5 partial invoices; teams lose track of remaining balances and accidentally over-approve.
- **Duplicate resubmissions** — vendors resubmit invoices with minor filename changes; without automated fingerprinting, AP clerks pay twice.
- **Manual Friday-afternoon errors** — arithmetic mistakes, unapproved surcharges, and missing PO numbers slip through when reviewers are rushed.

**InvoiceFlow AP** automates end-to-end triage: it extracts every field from any PDF format, verifies every dollar of arithmetic, checks for duplicates, matches live PO balances, scores risk deterministically, and routes to `AUTO_APPROVED`, `NEEDS_REVIEW`, or `REJECTED` — keeping humans in the loop only for the cases that genuinely need them.

---

## Architecture: Hybrid AI + Deterministic Engine

The core design principle: **AI extracts, deterministic code decides.**

```mermaid
flowchart TD
    A["📄 PDF Upload\n(digital or scanned)"] --> B

    subgraph SSE["5-Stage SSE Pipeline  (real-time events to browser)"]
        B["🤖 Stage 1 · AI Extraction\nGemini multimodal vision → strict JSON schema\nper-field confidence scores 0.0–1.0"]
        B --> C["🧮 Stage 2 · Math Verification\nRecompute every line: qty × unit = total\nsubtotal + tax = invoice total"]
        C --> D["🔁 Stage 3 · Duplicate Check\nSHA-256 file hash · exact invoice# match\nsoft duplicate: same vendor + ±1% amount + ±3 days"]
        D --> E["📋 Stage 4 · PO Matching\nExact PO lookup · cumulative split-PO balance\nLevenshtein fuzzy match → suggest alternatives"]
        E --> F["⚖️ Stage 5 · Decision Engine\nRisk score 0–100 · tolerance thresholds\nFinal routing: AUTO_APPROVED / NEEDS_REVIEW / REJECTED"]
    end

    F --> G["💬 AI Executive Summary\nPlain-English explanation + vendor email draft\n(generated from deterministic results, not raw invoice)"]
    G --> H["📊 Operations Dashboard\nAudit trail · KPIs · human override panel"]
    G --> I["📒 Live PO Ledger\nBilledAmount increments on approval"]
```

### AI vs. Deterministic — Why Both?

| Concern | AI Layer (`@google/genai`) | Deterministic Engine (`src/lib/engine/`) |
|---|---|---|
| **PDF ingestion** | Multimodal vision OCR for scanned/image PDFs | — |
| **Field extraction** | Invoice #, vendor, dates, PO#, line items, tax, totals | — |
| **Confidence scoring** | Per-field `0.0–1.0` confidence score | Rejects extraction if `overallConfidence < 0.78` |
| **Arithmetic** | ❌ Never — LLMs hallucinate sums | ✅ All math: `qty × unit`, subtotal + tax = total |
| **Duplicate detection** | — | ✅ SHA-256 file hash + exact invoice# + soft match |
| **PO balance tracking** | — | ✅ Cumulative `billedAmount` updated on every approval |
| **Approval decision** | ❌ Never decides status | ✅ Sole owner of `AUTO_APPROVED / NEEDS_REVIEW / REJECTED` |
| **Human communication** | ✅ Plain-English executive summary + vendor email draft | — |

> **Why this split?** LLMs are excellent at converting unstructured visual content into structured data. They are unreliable at arithmetic and must never own a financial routing decision. The deterministic engine has zero ambiguity, is fully unit-tested, and produces an auditable trail for every check.

---

## Business Rules & Policy Thresholds

All constants live in [`src/config/rules.ts`](src/config/rules.ts) — single source of truth for engine, tests, and UI.

| Rule | Value | Triggered Action |
|---|---|---|
| PO variance tolerance | **2.0 %** | Auto-approve if within cap |
| Tolerance dollar cap | **\$50.00** | Variance must also be ≤ \$50 to auto-approve |
| Hard-reject overage | **> 15.0 %** over remaining PO balance | → `REJECTED` |
| Review band | 2 %–15 % over remaining PO balance | → `NEEDS_REVIEW` |
| Min AI confidence | **0.78** (78 %) | Any critical field below → `NEEDS_REVIEW` |
| Auto-approve cap | **\$50,000** per invoice | Above cap → `NEEDS_REVIEW` |
| Duplicate window | **90 days** rolling | Exact duplicate → `REJECTED` |
| Soft-duplicate amount variance | **1.0 %** | Same vendor + similar amount + ±3 days → `NEEDS_REVIEW` |
| Rounding floor | **\$0.50** | Deltas below floor ignored as rounding |
| Fuzzy PO match threshold | **65 %** Levenshtein similarity | Suggests up to 3 alternative POs |

### Operational Assumptions

- **No authentication** — open demo for zero-friction evaluation; production path: SSO + RBAC (see Roadmap).
- **In-process JSON store** (`data/store.json`) — serverless-compatible, reset anytime via **Reset Demo Data**.
- **Currency** — all amounts normalised to USD; multi-currency conversion is a roadmap item.
- **PO ledger deduction** — `billedAmount` on the matched PO increments immediately upon `AUTO_APPROVED` decision or any human `APPROVE` / `CONFIRM_PO` override.
- **AI model** — `gemini-3.5-flash-lite` by default; override via `GEMINI_MODEL` env var.
- **SSE streaming** — real events, not fake progress bars. Each stage fires `stage_start` → `stage_complete` (or `stage_error`) with exact millisecond latency.

---

## Interactive Demo — Test in 60 Seconds

### 3 Steps

1. **Open the live app** → https://ap-invoice-processing.vercel.app/
2. **Click any sample scenario card** on the left panel (or drag-and-drop your own PDF). Watch the Live Execution Trace update stage-by-stage in real time.
3. **Inspect results** — check the Decision Result panel (right), flip to **Operations** for KPIs + audit drawer, then **PO Ledger** to see the live balance update. Hit **Reset Demo** anytime to restore seed data.

### 5 Built-in Sample PDFs

| # | File | Edge Case Demonstrated | Key Rule Triggered | Expected Decision |
|---|---|---|---|---|
| 01 | `01-happy-path-acme-cloud.pdf` | Clean digital PDF, exact PO match | All checks pass, risk score < 20 | ✅ `AUTO_APPROVED` |
| 02 | `02-split-po-partial-billing.pdf` | Phase 2 of multi-phase PO; \$6,500 already billed | Cumulative balance check; \$3,400 of \$3,500 remaining | ✅ `AUTO_APPROVED` |
| 03 | `03-tax-and-surcharge-variance.pdf` | Unapproved \$225 surcharge on \$2,500 PO (+9%) | Variance 2 %–15 % band → review | ⚠️ `NEEDS_REVIEW` |
| 04 | `04-duplicate-invoice.pdf` | Resubmission of INV-88412 (seeded historical run) | Exact invoice# duplicate within 90-day window | ❌ `REJECTED` |
| 05 | `05-scanned-missing-po.pdf` | Image-only raster scan, no PO# on invoice | Missing PO# + fuzzy suggestion PO-2026-1005 | ⚠️ `NEEDS_REVIEW` |

---

## Application Views & Key Features

**Live Pipeline tab**
- Dropzone accepts any PDF ≤ 20 MB (text or scanned image).
- Five sample scenario cards for instant demo with expected outcome badges.
- **Live Execution Trace** — real SSE events per stage with exact ms latency badges. Idle state shows static pipeline preview; active state shows pulsing indigo ring on current stage.

**Decision Result panel**
- Executive verdict banner: status badge, risk score `/100`, AI summary inline.
- Side-by-side extracted invoice vs. matched PO with all financial figures in `font-mono tabular-nums`.
- Line items table with per-item AI confidence badges.
- Rule Audit Checklist — every deterministic check expanded or collapsed.
- **Vendor Clarification Email Draft** — auto-generated for all `NEEDS_REVIEW` / `REJECTED` decisions; one-click Copy.
- **Human-in-the-Loop Override** — Approve, Reject, or Confirm Suggested PO with reviewer name + justification note. Override updates the PO ledger live.

**Operations Dashboard tab**
- 6 KPI cards: Total Invoices, Auto Approved (%), Needs Review, Rejected, Avg Risk Score, Total Value.
- Filterable run history table with risk score bars and status pills.
- **Audit Drawer** — slide-in full `DecisionResultView` for any historical run.

**PO Ledger tab**
- Live procurement ledger with Budget / Billed / Remaining for each PO.
- Colour-coded utilisation bars: green ≤ 70 %, amber 70–90 %, rose ≥ 90 %.
- One-click Refresh to reflect latest approvals.

**Policy Rules modal**
- Full threshold table pulled live from `AP_RULES` constants.
- Risk weight breakdown and routing logic decision tree.

---

## Tech Stack

| Layer | Technology | Version |
|---|---|---|
| Framework | Next.js (App Router) | ^15.0.0 |
| Language | TypeScript | ^5.6.0 |
| AI SDK | `@google/genai` | ^0.14.0 |
| Schema validation | Zod | ^3.23.8 |
| PDF generation (samples) | `pdf-lib` | ^1.17.1 |
| Image processing | `sharp` | ^0.33.5 |
| UI icons | `lucide-react` | ^0.469.0 |
| Styling | Tailwind CSS | ^3.4.0 |
| Testing | Vitest | ^2.0.0 |
| Script runner | tsx | ^4.19.0 |
| Runtime | React 19 / Node.js | ^19.0.0 |

### API Routes

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/process-invoice` | Accepts `multipart/form-data` (PDF file or `sampleId`). Streams SSE events. `maxDuration = 60s`. |
| `GET` | `/api/runs` | Returns all run records + KPI summary. |
| `PATCH` | `/api/runs/[id]` | Human override: `action` ∈ `{APPROVE, REJECT, CONFIRM_PO}`, optional `confirmedPoNumber`. |
| `GET` | `/api/pos` | Returns all PO ledger entries with computed `remainingBalance` and `utilizationPercent`. |
| `POST` | `/api/reset` | Resets in-memory store to `SEED_VENDORS`, `SEED_PURCHASE_ORDERS`, `SEED_RUNS`. |
| `GET` | `/api/check-setup` | Returns `{ apiKeyMissing: boolean }` for the setup banner. |

### Project Structure

```
invoiceflow-ap/
├── src/
│   ├── app/
│   │   ├── page.tsx                  # Main shell — 3-tab layout, SSE state
│   │   ├── layout.tsx                # Force light mode, metadata
│   │   ├── globals.css               # Tailwind base + light-mode lock
│   │   └── api/
│   │       ├── process-invoice/      # SSE pipeline endpoint
│   │       ├── runs/[id]/            # Human override PATCH
│   │       ├── runs/                 # Run history GET
│   │       ├── pos/                  # PO ledger GET
│   │       ├── reset/                # Demo reset POST
│   │       └── check-setup/          # API key probe GET
│   ├── components/
│   │   ├── Header.tsx                # Sticky glass nav + tab switcher
│   │   ├── UploadPanel.tsx           # Dropzone + 5 sample scenario cards
│   │   ├── LiveRunStepper.tsx        # Real-time SSE stage trace
│   │   ├── DecisionResultView.tsx    # Verdict banner + audit checklist + overrides
│   │   ├── DashboardView.tsx         # KPI cards + run history table + audit drawer
│   │   ├── POLedgerView.tsx          # Live PO budget/billed/remaining table
│   │   ├── PolicyModal.tsx           # AP_RULES thresholds modal
│   │   └── SetupBanner.tsx           # Missing API key / billing warning
│   ├── lib/
│   │   ├── ai/
│   │   │   ├── client.ts             # @google/genai singleton, reads GEMINI_API_KEY
│   │   │   ├── extract-invoice.ts    # Multimodal PDF → ExtractedInvoice (Zod-validated)
│   │   │   └── summarize-decision.ts # Executive summary + vendor email draft
│   │   ├── engine/
│   │   │   ├── pipeline.ts           # AsyncGenerator — 5 SSE stages with timing
│   │   │   ├── math-verifier.ts      # Line-item arithmetic + hidden fee detection
│   │   │   ├── duplicate-checker.ts  # SHA-256 + exact + soft duplicate detection
│   │   │   ├── po-matcher.ts         # Exact + Levenshtein fuzzy PO matching
│   │   │   └── decision-engine.ts    # Risk scoring + final routing status
│   │   └── storage/
│   │       └── repository.ts         # In-process JSON store + PO billedAmount updates
│   ├── config/
│   │   ├── rules.ts                  # AP_RULES — all policy constants
│   │   └── seed-data.ts              # SEED_VENDORS, SEED_PURCHASE_ORDERS, SEED_RUNS
│   └── types/
│       └── invoice.ts                # All shared TypeScript types
├── tests/
│   └── decision-engine.test.ts       # 25 Vitest unit tests
├── scripts/
│   └── generate-samples.ts           # Generates 5 PDFs in public/samples/
├── public/
│   └── samples/                      # 5 pre-built scenario PDFs
├── .env.local                        # GEMINI_API_KEY + GEMINI_MODEL (not committed)
└── data/
    └── store.json                    # Runtime state (auto-created, gitignored)
```

---

## Local Setup

### Prerequisites
- Node.js ≥ 18
- A [Google AI Studio](https://aistudio.google.com/) API key (Gemini)

### Install & Run

```bash
# 1. Clone
git clone https://github.com/your-username/invoiceflow-ap.git
cd invoiceflow-ap

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env.local
# Edit .env.local and add your key:
#   GEMINI_API_KEY=your_key_here
#   GEMINI_MODEL=gemini-3.5-flash-lite

# 4. Generate sample PDFs
npx tsx scripts/generate-samples.ts
# → creates public/samples/01-happy-path-acme-cloud.pdf … 05-scanned-missing-po.pdf

# 5. Run unit tests (25 deterministic tests, no API key needed)
npm test

# 6. Start dev server
npm run dev
# → http://localhost:3000
```

### Environment Variables (`.env.example`)

```env
# Required — Gemini API key from https://aistudio.google.com/
GEMINI_API_KEY=your_gemini_api_key_here

# Optional — defaults to gemini-3.5-flash-lite
GEMINI_MODEL=gemini-3.5-flash-lite
```

> **Note:** The Gemini API free tier may be unavailable depending on your Google Cloud project. If you see a 403 `PERMISSION_DENIED` error, upgrade billing at [aistudio.google.com/billing](https://aistudio.google.com/billing). All deterministic engine features and the dashboard work without a Gemini key.

### Unit Tests

```bash
npm test          # Run all 25 tests once
npm run test:watch  # Watch mode
npm run typecheck   # tsc --noEmit (0 errors)
```

**25 tests across 4 suites:**

| Suite | Tests | What It Covers |
|---|---|---|
| Math Verifier | 5 | Line-item arithmetic, hidden fees, rounding floor |
| Duplicate Checker | 5 | SHA-256, exact match, soft match, 90-day window |
| PO Matcher | 5 | Exact match, fuzzy suggest, cumulative balance, budget overage |
| Decision Engine | 10 | All 5 scenarios + tolerance bands, duplicate rejection, missing PO, over-cap |

---

## Production Roadmap

| Priority | Feature | Notes |
|---|---|---|
| **P0** | **PostgreSQL / Supabase persistence** | Replace `data/store.json`; enables multi-instance deployment, audit history at scale |
| **P1** | **SSO + RBAC** | Tiered approval limits (e.g., AP clerk ≤ \$5k, manager ≤ \$25k, CFO unlimited); integrate with Google Workspace / Okta |
| **P1** | **Email inbox ingestion** | Gmail / Outlook webhooks — invoices auto-extracted from attachments without manual upload |
| **P2** | **ERP sync** | Push approved invoices directly to NetSuite, QuickBooks, or SAP via their REST APIs; eliminate double-entry |
| **P2** | **Multi-currency normalisation** | Fixer.io / ECB exchange rates; store original currency + USD equivalent |

---

## License

MIT — built as a production portfolio demonstration of Hybrid AI + Deterministic engineering applied to real-world AP workflows.
