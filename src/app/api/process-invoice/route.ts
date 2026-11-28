import { NextRequest, NextResponse } from "next/server";
import { getAllRuns, saveRun, getAllVendors, getAllPOs } from "@/lib/storage/repository";
import { runPipeline } from "@/lib/engine/pipeline";
import type { RunRecord, StreamEvent } from "@/types/invoice";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const encoder = new TextEncoder();

  function sendSSE(event: StreamEvent): Uint8Array {
    return encoder.encode(`data: ${JSON.stringify(event)}\n\n`);
  }

  try {
    const contentType = req.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json({ error: "Expected multipart/form-data" }, { status: 400 });
    }

    const formData = await req.formData();
    let pdfBuffer: Buffer;
    let fileName: string;

    const sampleId = formData.get("sampleId") as string | null;
    const file = formData.get("file") as File | null;

    if (sampleId) {
      const { promises: fsPromises } = await import("fs");
      const pathMod = await import("path");
      const samplePath = pathMod.join(process.cwd(), "public", "samples", `${sampleId}.pdf`);
      pdfBuffer = Buffer.from(await fsPromises.readFile(samplePath));
      fileName = `${sampleId}.pdf`;
    } else if (file) {
      const ab = await file.arrayBuffer();
      pdfBuffer = Buffer.from(ab);
      fileName = file.name;
    } else {
      return NextResponse.json({ error: "No file or sampleId provided" }, { status: 400 });
    }

    const [existingRuns, purchaseOrders, vendors] = await Promise.all([
      getAllRuns(),
      getAllPOs(),
      getAllVendors(),
    ]);

    const readable = new ReadableStream({
      async start(controller) {
        try {
          const generator = runPipeline({ pdfBuffer, fileName, existingRuns, purchaseOrders, vendors });

          for await (const event of generator) {
            controller.enqueue(sendSSE(event));

            if (event.type === "pipeline_complete" && event.data) {
              const output = event.data as {
                runId: string;
                extracted: RunRecord["extracted"];
                decisionResult: RunRecord["decisionResult"];
                aiSummary: RunRecord["aiSummary"];
                stageTiming: RunRecord["stageTiming"];
                fileHash: string;
              };

              const run: RunRecord = {
                id: output.runId,
                createdAt: new Date().toISOString(),
                fileName,
                fileHash: output.fileHash,
                extracted: output.extracted,
                decisionResult: output.decisionResult,
                aiSummary: output.aiSummary,
                stageTiming: output.stageTiming,
                finalStatus: output.decisionResult.status,
              };

              await saveRun(run);

              controller.enqueue(sendSSE({
                type: "pipeline_complete",
                stage: 5,
                stageName: "Decision Engine",
                status: "done",
                data: { run },
              }));
            }
          }
          controller.close();
        } catch (err) {
          controller.enqueue(sendSSE({
            type: "pipeline_error",
            stage: 0,
            stageName: "Pipeline",
            status: "error",
            error: err instanceof Error ? err.message : String(err),
          }));
          controller.close();
        }
      },
    });

    return new Response(readable, {
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 }
    );
  }
}
