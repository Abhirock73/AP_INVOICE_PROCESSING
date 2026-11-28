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

    // Only accept a real File upload — sampleId is now handled client-side
    // (UploadPanel fetches /samples/<id>.pdf in the browser and sends it as a File)
    const file = formData.get("file") as File | null;

    if (file) {
      const ab = await file.arrayBuffer();
      pdfBuffer = Buffer.from(ab);
      fileName = file.name;
    } else {
      return NextResponse.json(
        { error: "No file provided. Please upload a PDF file." },
        { status: 400 }
      );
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
          // Expose the actual error message so the UI shows what went wrong
          const message = err instanceof Error ? err.message : String(err);
          controller.enqueue(sendSSE({
            type: "pipeline_error",
            stage: 0,
            stageName: "Pipeline",
            status: "error",
            error: message,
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
    // Top-level catch — returns real error.message, never a generic "Server error"
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
