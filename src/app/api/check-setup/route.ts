import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  const key = process.env.GEMINI_API_KEY ?? "";
  const isPlaceholder = !key || key === "your_gemini_api_key_here" || key.startsWith("your_");
  return NextResponse.json({ apiKeyMissing: isPlaceholder });
}
