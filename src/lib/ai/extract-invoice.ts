// Multimodal PDF → strict JSON schema extraction with Zod validation
import { z } from "zod";
import { getAIClient, getModelName } from "./client";
import type { ExtractedInvoice } from "@/types/invoice";
import { Type } from "@google/genai";

// ─── Zod Schema for AI output validation ────────────────────────────────────
const LineItemSchema = z.object({
  description: z.string(),
  quantity: z.number(),
  unitPrice: z.number(),
  total: z.number(),
  confidence: z.number().min(0).max(1),
});

const ExtractedInvoiceSchema = z.object({
  invoiceNumber: z.string(),
  invoiceDate: z.string(),
  dueDate: z.string(),
  vendorName: z.string(),
  vendorTaxId: z.string(),
  poNumber: z.string(),
  lineItems: z.array(LineItemSchema).min(1),
  subtotal: z.number(),
  taxAmount: z.number(),
  totalAmount: z.number(),
  currency: z.string(),
  paymentTerms: z.string(),
  overallConfidence: z.number().min(0).max(1),
  extractionNotes: z.string(),
});

// ─── Gemini responseSchema ───────────────────────────────────────────────────
const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    invoiceNumber: { type: Type.STRING },
    invoiceDate: { type: Type.STRING, description: "ISO date YYYY-MM-DD" },
    dueDate: { type: Type.STRING, description: "ISO date YYYY-MM-DD" },
    vendorName: { type: Type.STRING },
    vendorTaxId: { type: Type.STRING, description: "Tax ID / EIN / VAT number" },
    poNumber: { type: Type.STRING, description: "Purchase order number, empty string if not found" },
    lineItems: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          description: { type: Type.STRING },
          quantity: { type: Type.NUMBER },
          unitPrice: { type: Type.NUMBER },
          total: { type: Type.NUMBER },
          confidence: { type: Type.NUMBER, description: "0.0-1.0 extraction confidence" },
        },
        required: ["description", "quantity", "unitPrice", "total", "confidence"],
      },
    },
    subtotal: { type: Type.NUMBER },
    taxAmount: { type: Type.NUMBER },
    totalAmount: { type: Type.NUMBER },
    currency: { type: Type.STRING, description: "3-letter ISO currency code" },
    paymentTerms: { type: Type.STRING },
    overallConfidence: { type: Type.NUMBER, description: "0.0-1.0 overall extraction confidence" },
    extractionNotes: { type: Type.STRING, description: "Brief notes about extraction quality or issues" },
  },
  required: [
    "invoiceNumber", "invoiceDate", "dueDate", "vendorName", "vendorTaxId",
    "poNumber", "lineItems", "subtotal", "taxAmount", "totalAmount",
    "currency", "paymentTerms", "overallConfidence", "extractionNotes",
  ],
};

const SYSTEM_PROMPT = `You are an expert AP invoice extraction system. Extract all invoice data from the provided PDF with high precision.

Rules:
- Extract exact values as printed; do NOT perform any arithmetic
- Assign confidence scores (0.0–1.0) per line item based on OCR clarity
- For scanned/image PDFs, reduce confidence scores proportionally to OCR uncertainty
- If a field is not present, return an empty string or 0 as appropriate
- Currency should always be a 3-letter ISO code (e.g., USD, EUR)
- Dates must be YYYY-MM-DD format; infer year if only 2 digits shown
- poNumber: extract as-is from the invoice; return "" if absent
- extractionNotes: briefly describe any quality issues, missing fields, or ambiguities`;

export async function extractInvoiceFromPDF(
  pdfBase64: string
): Promise<ExtractedInvoice> {
  const client = getAIClient();
  const model = getModelName();

  const response = await client.models.generateContent({
    model,
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: pdfBase64,
            },
          },
          {
            text: "Extract all invoice data from this PDF document following the exact JSON schema provided.",
          },
        ],
      },
    ],
    config: {
      systemInstruction: SYSTEM_PROMPT,
      temperature: 0.1,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  });

  const rawText = response.text ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error(`AI returned invalid JSON: ${rawText.slice(0, 200)}`);
  }

  const validated = ExtractedInvoiceSchema.safeParse(parsed);
  if (!validated.success) {
    throw new Error(
      `AI output failed Zod validation: ${validated.error.message}`
    );
  }

  return validated.data;
}

