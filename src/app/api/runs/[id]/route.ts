import { NextRequest, NextResponse } from "next/server";
import { getRunById, applyHumanOverride } from "@/lib/storage/repository";
import { z } from "zod";

export const runtime = "nodejs";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const run = await getRunById(id);
    if (!run) {
      return NextResponse.json({ error: "Run not found" }, { status: 404 });
    }
    return NextResponse.json(run);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load run" },
      { status: 500 }
    );
  }
}

const OverrideSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "CONFIRM_PO"]),
  by: z.string().min(1),
  note: z.string().default(""),
  confirmedPoNumber: z.string().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  try {
    const body = await req.json();
    const parsed = OverrideSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.message },
        { status: 400 }
      );
    }

    const override = {
      ...parsed.data,
      at: new Date().toISOString(),
    };

    const updatedRun = await applyHumanOverride(id, override);
    return NextResponse.json(updatedRun);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to apply override" },
      { status: 500 }
    );
  }
}

