import { NextResponse } from "next/server";
import { resetDemoData } from "@/lib/storage/repository";

export const runtime = "nodejs";

export async function POST() {
  try {
    await resetDemoData();
    return NextResponse.json({ success: true, message: "Demo data reset to initial state" });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to reset demo data" },
      { status: 500 }
    );
  }
}

