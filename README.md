# InvoiceFlow AP

**AI-assisted accounts payable triage:** upload a vendor invoice PDF, Gemini extracts it into structured data, and plain JavaScript rules route it to `AUTO_APPROVED`, `NEEDS_REVIEW` or `REJECTED`.

> **Status: portfolio prototype, not production software.** It has no authentication, no database and several known gaps in its approval rules. Read [Known limitations](#known-limitations) before relying on any decision. Do not upload real or confidential invoices.

| | |
|---|---|
| **Live demo** | https://ap-invoice-processing.vercel.app/ |
| **Demo video** | https://www.loom.com/share/c3b90df237de4d868e3f9e9186b901de |

## Contents
[Problem](#the-problem) · [How it works](#how-it-works) · [Decision rules](#decision-rules) · [Demo](#try-the-demo) · [UI](#user-interface) · [API](#api) · [Data](#data-and-storage) · [Setup](#local-setup) · [Tests](#testing) · [Limitations](#known-limitations) · [Roadmap](#roadmap)

---

## The problem

Accounts payable staff receive invoices as digital or scanned PDFs, then check the arithmetic, look for resubmissions, match a purchase order (PO) and track how much of that PO is already billed. This project automates a first pass over those checks and leaves exceptions to a person.

## How it works

**Design principle: the model extracts, code decides.** The model never sets the approval status and is not asked to do arithmetic. The rules are only as good as the extracted values, so a consistent misread can still pass.

```mermaid
flowchart TD
    A[PDF upload] --> B[1. AI extraction<br/>Gemini, JSON schema + Zod]
    B --> C[2. Math verification]
    C --> D[3. Duplicate check]
    D --> E[4. PO matching]
    E --> F[5. Decision engine<br/>+ AI summary and email draft]
    F --> G[(JSON store)]
    G --> H[Dashboard and PO ledger]
    G --> I[Human override]
```

Progress is streamed to the browser as Server-Sent Events, with the measured time for each stage.

| Stage | What it does | Code |
|---|---|---|
| 1. Extraction | Sends the PDF to Gemini (temperature 0.1) and validates the JSON with Zod. Works on the PDF directly, so there is no separate OCR step. | `lib/ai/extract-invoice.js` |
| 2. Math | Recomputes line totals, subtotal and invoice total. | `lib/engine/math-verifier.js` |
| 3. Duplicates | SHA-256 of the file, vendor + invoice number, and a soft match. | `lib/engine/duplicate-checker.js` |
| 4. PO matching | Vendor list check, exact PO lookup, vendor-PO ownership, PO expiry, currency match, remaining balance, suggestions. | `lib/engine/po-matcher.js` |
| 5. Decision | Risk score and status. Then a second Gemini call writes a summary, a recommended action and, for exceptions, a vendor email draft. | `lib/engine/decision-engine.js`, `lib/ai/summarize-decision.js` |

The summary call receives the extracted header fields and rule results, not the PDF. The email is a draft only; nothing is sent.

**Extracted fields:** invoice number, invoice and due dates, vendor name and tax ID, PO number, line items (description, quantity, unit price, total, confidence), subtotal, tax, total, currency, payment terms, overall confidence, extraction notes. Confidence values are **reported by the model about itself** and are not calibrated. Only line items and the invoice as a whole have them.

## Decision rules

Thresholds live in `src/config/rules.js`. Some UI text repeats them by hand.

### Routing, in evaluation order

**`REJECTED`** if any of:
1. A math check fails.
2. The file hash, or vendor name + invoice number, matches a run from the last 90 days.
3. The invoice has a PO number that does not exist.
4. The PO belongs to a different vendor than the invoice's vendor.
5. The PO is `FULLY_BILLED` or `CLOSED`.
6. The total exceeds the PO's remaining balance by more than 15%.

**`NEEDS_REVIEW`** otherwise, if any of:
- Unknown / unapproved vendor
- No PO number
- Invoice date is after the PO's `expiresAt` date
- Invoice currency is missing or differs from the PO's currency after normalization (`€` → `EUR`, `£` → `GBP`, `₹` → `INR`, bare `"$"` → `USD` by assumption; nominal budget comparison is skipped)
- Total exceeds the remaining balance by any amount up to 15%
- Soft duplicate
- Overall confidence below 0.78
- Total above $50,000
- Risk score of 20 or more

**`AUTO_APPROVED`** otherwise.

**These still do NOT block auto-approval**: low line-item confidence (only overall confidence is checked), zero or negative total.

`rules.js` defines a 2% / $50 PO tolerance, but it currently **has no effect on routing**: any overage goes to review or rejection.

### Math checks

| Check | Passes when the difference is |
|---|---|
| Sum of (qty × unit price) vs subtotal | ≤ $0.50 or ≤ 2% |
| Each line: qty × unit price vs line total | ≤ $0.50 or ≤ 2% |
| Subtotal + tax vs total | ≤ $0.50 or ≤ 0.5% |
| Recomputed lines + tax vs total ("hidden fee") | ≤ $0.50 |

Any failure rejects the invoice. Shipping, discounts or fees that are not extracted as line items or tax will therefore cause rejection.

### Duplicate and PO logic
- **Soft duplicate:** same vendor, amount within 1%, invoice date within 3 days.
- The 90-day window is measured from when the earlier run was processed, not its invoice date.
- **Remaining balance:** PO total minus billed amount.
- **Unknown PO number:** up to 3 suggestions with at least 65% Levenshtein similarity.
- **Missing PO number:** suggests up to 3 open POs of the same vendor (not a fuzzy match).

### Risk score (capped at 100)

| Signal | Points |
|---|---|
| Exact or file duplicate | 40 |
| Over remaining PO balance | 35 |
| PO belongs to another vendor | 35 |
| Math failed | 30 |
| PO not matched | 25 |
| Soft duplicate | 20 |
| Unapproved / unknown vendor | 20 |
| Expired PO | 20 |
| Currency mismatch | 20 |
| Low confidence | 15 |
| Overage above 2% | 15 |
| Above $50,000 | 10 |

This is a hand-set additive score, not a trained or validated model.

### Human override
A reviewer can **Approve**, **Reject** or **Confirm a suggested PO**, with a name and note.
- Approve and Confirm PO set the status to `AUTO_APPROVED` and add the amount to the PO. The override record is what shows a human did it.
- **Currency guard:** For `APPROVE` and `CONFIRM_PO`, `repository.js` checks normalized currency against the target PO (`confirmedPoNumber` or extracted PO#). If the currency is missing or different, it blocks the override (HTTP `409` with an error shown in the UI) and leaves `finalStatus`, `humanOverride` and `billedAmount` unchanged. `REJECT` is still allowed.
- Other rules (math, vendor approval, PO expiry, budget) are not re-run on override.
- Rejecting an already approved invoice **does not return the amount** to the PO.

## Try the demo

Click **Reset Demo** first, then run a sample. The demo data is shared by visitors on the same server instance.

| Sample (`public/samples/`) | Scenario | Intended result |
|---|---|---|
| `01-happy-path-acme-cloud.pdf` | $4,250, exact PO | `AUTO_APPROVED` |
| `02-split-po-partial-billing.pdf` | $3,400 against $3,500 remaining | `AUTO_APPROVED`, $100 left |
| `03-tax-and-surcharge-variance.pdf` | $225 surcharge, 9% over a $2,500 PO (tax is $0) | `NEEDS_REVIEW` |
| `04-duplicate-invoice.pdf` | `INV-88412`, already in seed data | `REJECTED` |
| `05-scanned-missing-po.pdf` | Image-only PDF, no PO | `NEEDS_REVIEW`, suggests `PO-2026-1005` |

- Results depend on live model output and can vary. If sample 05's printed `[NOT SPECIFIED]` is extracted as a PO number, it will be rejected instead.
- Running the same file twice without a reset is rejected as a duplicate.
- All samples are synthetic. Sample 05 is a generated image with a slight rotation, not a real scan.
- Sample 04 relies on a seed run dated 2026-11-20, so it **stops being detected after about 18 February 2027**.

## User interface

| View | Contents |
|---|---|
| **Live Pipeline** | Upload or sample cards, stage trace, result panel: status, risk score, summary, extracted data next to the PO, line items, rule checklist, email draft, stage timings, override |
| **Operations** | Total, approved, review, rejected, average risk, total value; filterable run history; audit drawer |
| **PO Ledger** | Budget, billed, remaining and utilisation per PO |
| **Policy** (modal) | Thresholds, risk weights, routing summary |
| **Setup banner** | Warns when the API key is missing or a placeholder |

## API

| Method | Endpoint | Description |
|---|---|---|
| `POST` | `/api/process-invoice` | `multipart/form-data` with a `file` field. Returns an SSE stream. `maxDuration` 60 s. |
| `GET` | `/api/runs` | All runs and KPIs |
| `GET` | `/api/runs/[id]` | One run |
| `PATCH` | `/api/runs/[id]` | Body: `action` (`APPROVE`, `REJECT`, `CONFIRM_PO`), `by`, optional `note`, `confirmedPoNumber`. Returns `409` on currency mismatch/missing for `APPROVE`/`CONFIRM_PO`. |
| `GET` | `/api/pos` | PO ledger with remaining balance and utilisation |
| `POST` | `/api/reset` | Restores seed data |
| `GET` | `/api/check-setup` | `{ apiKeyMissing }` |

**SSE events:** `stage_start`, `stage_complete`, `stage_error` (extraction stage only), `pipeline_complete`, `pipeline_error`. `pipeline_complete` is sent twice; the second one carries the saved run in `data.run`.

## Data and storage

One JSON document holding `vendors`, `purchaseOrders` and `runs`.

| Environment | Location |
|---|---|
| Local development | `data/store.json` (git-ignored) |
| Vercel or `NODE_ENV=production` | `/tmp/invoiceflow-store.json` |

If the file cannot be written, an in-memory copy is used. (`INVOICEFLOW_STORE_PATH` overrides the file path, used by tests to isolate from `data/store.json`.) Seed data (`src/config/seed-data.js`): 8 vendors, 8 POs and 1 historical run. Uploaded PDFs are not stored, but extracted data is, and PDFs are sent to Google's Gemini API.

## Tech stack

Next.js 15 (App Router) · React 19 · JavaScript · Tailwind CSS 3 · `@google/genai` 0.14 · Zod 3 · Vitest 2 · lucide-react · pdf-lib and sharp (sample generation)

```
src/
  app/            page, layout, API routes
  components/     UI
  lib/ai/         Gemini client, extraction, summary
  lib/engine/     pipeline, math, duplicates, PO matching, decision
  lib/storage/    JSON repository
  config/         rules.js, seed-data.js
tests/            decision-engine.test.js
scripts/          generate-samples.js
public/samples/   5 sample PDFs
```

## Local setup

Requires Node.js 18.18+ and a [Google AI Studio](https://aistudio.google.com/) API key.

```bash
git clone <your-repo-url>
cd <repo-folder>
npm install
cp .env.example .env.local     # Windows cmd: copy .env.example .env.local
npm run dev                    # http://localhost:3000
```

| Variable | Required | Default |
|---|---|---|
| `GEMINI_API_KEY` | Yes, to process invoices | none |
| `GEMINI_MODEL` | No | `gemini-3.5-flash-lite` |

Without a key the dashboard, ledger and unit tests work, but **no invoice can be processed**.

Samples are already included. `npm run generate-samples` deletes and recreates them. Production build: `npm run build && npm start`.

## Testing

```bash
npm test
```

42 unit tests in one file; they need no API key.

| Group | Tests |
|---|---|
| Math verifier | 5 |
| Duplicate checker | 5 |
| PO matcher (one also exercises the decision engine) | 7 |
| Decision engine (5 scenarios + edge rules) | 8 |
| Hard gates (vendor, PO ownership, expiry, currency normalization & mismatch) | 12 |
| Human override currency guard (repository + `PATCH` API, isolated temp store) | 5 |

**Not covered:** AI extraction and summary, the sample PDFs, pipeline, the remaining API routes, and UI components. The scenario tests use hand-written invoice objects, so they do not show that Gemini reads the PDFs correctly. No extraction accuracy or latency benchmark has been run.

## Known limitations

### Approval logic (most important)
1. **Zero and negative totals** can be auto-approved.
2. **Line-item confidence is ignored** in routing.
3. The 2% / $50 tolerance is not applied. `MIN_INVOICE_AMOUNT_USD`, `MAX_ROUNDING_ERROR_USD`, `MIN_FIELD_CONFIDENCE` and `MIN_OVERALL_CONFIDENCE` are unused.
4. Percentage tolerances allow real money through on large lines (2% of $10,000 is $200).
5. Tax rates are not validated.
6. Currency mismatches route to review rather than performing automatic FX conversion, and a bare `"$"` symbol is assumed to mean `USD` (even though `CAD`, `AUD`, `SGD`, etc. also use `$`).

### Duplicate detection
7. Invoice numbers are **case-sensitive**, and vendor names must match exactly apart from case. `inv-88412` is not matched to `INV-88412`.
8. The file hash only catches byte-identical files.
9. Rejected and pending runs count too, so a **corrected resubmission with the same number is rejected**.
10. Nothing older than 90 days is checked.

### Extraction
11. A misread digit on a poor scan can fail the math and cause **rejection** rather than review.
12. No retries. If either Gemini call fails, including the summary after a decision was reached, **the run is not saved**.
13. No specific defence against prompt injection inside a PDF.

### Security and privacy
14. **No authentication, authorisation or rate limiting.** Anyone with the URL can view runs, override decisions, reset data and use the API quota.
15. Reviewer names are free text, so the history is not a tamper-proof audit trail.
16. File type and size are checked only in the browser.

### Storage and consistency
17. On Vercel, `/tmp` is temporary and per instance. Runs and balances can disappear or differ between requests, so duplicate detection and PO tracking are **not reliable on the live demo**.
18. No locking or transactions. Simultaneous uploads can overwrite each other or over-bill a PO.
19. The API does not stop repeated approvals, which **bill the PO again** each time.
20. Billed amounts are capped at the PO total, so any approved overage is not recorded.
21. `CONFIRM_PO` does not validate the PO number; an unknown one approves the invoice without billing any PO.

### Deployment and UI
22. The UI allows 20 MB, but Vercel Functions limit request bodies to 4.5 MB by default.
23. Uploads ending in `.PDF` (capitals) are refused.
24. The "Gemini Live" header badge is static, not a health check.
25. No multi-page or large-batch testing; one invoice per upload.

## Roadmap
None of these are implemented.

1. Make line-item confidence, zero/negative amount checks, and the 2% / $50 tolerance affect routing.
2. Move to a transactional database with idempotent billing and reversals.
3. Authentication, role-based approval limits, server-side upload validation.
4. A labelled invoice set to measure extraction and routing accuracy.
5. Email ingestion, ERP integration, multi-currency FX conversion.
