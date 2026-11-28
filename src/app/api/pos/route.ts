import { NextResponse } from "next/server";
import { getAllPOs, getAllVendors } from "@/lib/storage/repository";
import type { POLedgerEntry } from "@/types/invoice";

export const runtime = "nodejs";

export async function GET() {
  try {
    const [pos, vendors] = await Promise.all([getAllPOs(), getAllVendors()]);

    const ledger: POLedgerEntry[] = pos.map((po) => {
      const vendor = vendors.find((v) => v.id === po.vendorId);
      const remainingBalance = po.totalAmount - po.billedAmount;
      const utilizationPercent =
        po.totalAmount > 0
          ? Math.min((po.billedAmount / po.totalAmount) * 100, 100)
          : 0;
      return {
        ...po,
        vendorName: vendor?.name ?? "Unknown Vendor",
        remainingBalance,
        utilizationPercent,
      };
    });

    return NextResponse.json(ledger);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load PO ledger" },
      { status: 500 }
    );
  }
}

