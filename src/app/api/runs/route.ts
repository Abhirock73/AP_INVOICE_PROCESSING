import { NextResponse } from "next/server";
import { getAllRuns } from "@/lib/storage/repository";
import type { KPISummary, RunsResponse } from "@/types/invoice";

export const runtime = "nodejs";

export async function GET() {
  try {
    const runs = await getAllRuns();

    const kpi: KPISummary = {
      total: runs.length,
      autoApproved: runs.filter((r) => r.finalStatus === "AUTO_APPROVED").length,
      needsReview: runs.filter((r) => r.finalStatus === "NEEDS_REVIEW").length,
      rejected: runs.filter((r) => r.finalStatus === "REJECTED").length,
      avgRiskScore:
        runs.length > 0
          ? Math.round(
              runs.reduce((s, r) => s + r.decisionResult.riskScore, 0) / runs.length
            )
          : 0,
      totalInvoiceValue: runs.reduce(
        (s, r) => s + r.extracted.totalAmount,
        0
      ),
    };

    const response: RunsResponse = { runs, kpi };
    return NextResponse.json(response);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load runs" },
      { status: 500 }
    );
  }
}

