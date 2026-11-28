// Storage: uses /tmp on Vercel (writable), ./data/ locally.
// Every fs operation falls back to an in-memory store so storage can NEVER throw a 500.
import { promises as fs } from "fs";
import path from "path";
import type { RunRecord, PurchaseOrder, Vendor } from "@/types/invoice";
import { SEED_VENDORS, SEED_PURCHASE_ORDERS, SEED_RUNS } from "@/config/seed-data";

interface StoreData {
  vendors: Vendor[];
  purchaseOrders: PurchaseOrder[];
  runs: RunRecord[];
}

// ── In-memory fallback (used when fs is unavailable) ─────────────────────────
let _memStore: StoreData | null = null;

function getMemStore(): StoreData {
  if (!_memStore) _memStore = buildInitialStore();
  return _memStore;
}

function setMemStore(data: StoreData): void {
  _memStore = data;
}

// ── Storage path ──────────────────────────────────────────────────────────────
const IS_PRODUCTION = Boolean(process.env.VERCEL || process.env.NODE_ENV === "production");

function getStorePath(): string {
  if (IS_PRODUCTION) return "/tmp/invoiceflow-store.json";
  return path.join(process.cwd(), "data", "store.json");
}

function buildInitialStore(): StoreData {
  return {
    vendors: JSON.parse(JSON.stringify(SEED_VENDORS)) as Vendor[],
    purchaseOrders: JSON.parse(JSON.stringify(SEED_PURCHASE_ORDERS)) as PurchaseOrder[],
    runs: JSON.parse(JSON.stringify(SEED_RUNS)) as RunRecord[],
  };
}

// ── fs helpers with graceful fallback ────────────────────────────────────────
async function readStore(): Promise<StoreData> {
  const storePath = getStorePath();
  try {
    const raw = await fs.readFile(storePath, "utf-8");
    const parsed = JSON.parse(raw) as StoreData;
    setMemStore(parsed);
    return parsed;
  } catch {
    // File doesn't exist yet — write seed data and return it
    const initial = buildInitialStore();
    await writeStore(initial); // best-effort; ignore failures
    return initial;
  }
}

async function writeStore(data: StoreData): Promise<void> {
  // Always keep in-memory copy current
  setMemStore(data);

  const storePath = getStorePath();
  try {
    // Only create parent directory for local dev (./data/); /tmp always exists on Vercel
    if (!IS_PRODUCTION) {
      await fs.mkdir(path.dirname(storePath), { recursive: true });
    }
    await fs.writeFile(storePath, JSON.stringify(data, null, 2), "utf-8");
  } catch {
    // fs write failed (e.g. read-only fs outside /tmp) — mem store is already updated, continue
  }
}

// ── Live PO balance update ────────────────────────────────────────────────────
function applyPOBilling(store: StoreData, poNumber: string, invoiceAmount: number): void {
  const po = store.purchaseOrders.find((p) => p.poNumber === poNumber);
  if (!po) return;
  po.billedAmount = Math.min(po.billedAmount + invoiceAmount, po.totalAmount);
  po.status = po.billedAmount >= po.totalAmount ? "FULLY_BILLED" : "PARTIALLY_BILLED";
}

// ── Public API ────────────────────────────────────────────────────────────────

export async function getAllRuns(): Promise<RunRecord[]> {
  const store = await readStore();
  return store.runs.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export async function getRunById(id: string): Promise<RunRecord | undefined> {
  const store = await readStore();
  return store.runs.find((r) => r.id === id);
}

export async function saveRun(run: RunRecord): Promise<void> {
  const store = await readStore();
  store.runs = store.runs.filter((r) => r.id !== run.id);
  store.runs.unshift(run);

  // Live PO update: increment billedAmount when auto-approved
  if (run.finalStatus === "AUTO_APPROVED" && run.extracted.poNumber) {
    applyPOBilling(store, run.extracted.poNumber, run.extracted.totalAmount);
  }

  await writeStore(store);
}

export async function applyHumanOverride(
  runId: string,
  override: NonNullable<RunRecord["humanOverride"]>
): Promise<RunRecord> {
  const store = await readStore();
  const run = store.runs.find((r) => r.id === runId);
  if (!run) throw new Error(`Run ${runId} not found`);

  run.humanOverride = override;

  if (override.action === "APPROVE") {
    run.finalStatus = "AUTO_APPROVED";
    const poNumber = override.confirmedPoNumber ?? run.extracted.poNumber;
    if (poNumber) applyPOBilling(store, poNumber, run.extracted.totalAmount);
  } else if (override.action === "REJECT") {
    run.finalStatus = "REJECTED";
  } else if (override.action === "CONFIRM_PO") {
    run.finalStatus = "AUTO_APPROVED";
    if (override.confirmedPoNumber) {
      applyPOBilling(store, override.confirmedPoNumber, run.extracted.totalAmount);
    }
  }

  await writeStore(store);
  return run;
}

export async function getAllVendors(): Promise<Vendor[]> {
  const store = await readStore();
  return store.vendors;
}

export async function getAllPOs(): Promise<PurchaseOrder[]> {
  const store = await readStore();
  return store.purchaseOrders;
}

export async function resetDemoData(): Promise<void> {
  await writeStore(buildInitialStore());
}
