// Upgraded: 5 high-signal scenarios with scanned PDF for scenario 5
// Run with: npx tsx scripts/generate-samples.ts
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { promises as fs } from "fs";
import path from "path";
import sharp from "sharp";

const OUTPUT_DIR = path.join(process.cwd(), "public", "samples");

interface LineItem {
  description: string;
  qty: number;
  unitPrice: number;
  total: number;
}

interface InvoiceData {
  id: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string;
  vendorName: string;
  vendorAddress: string;
  vendorTaxId: string;
  billToCompany: string;
  poNumber: string;
  lineItems: LineItem[];
  subtotal: number;
  tax: number;
  total: number;
  paymentTerms: string;
  notes?: string;
}

// ─── Build a clean text-layer PDF ─────────────────────────────────────────────
async function buildTextPDF(data: InvoiceData): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([612, 792]);
  const { width, height } = page.getSize();
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const M = 50;
  let y = height - M;

  const dt = (text: string, x: number, yp: number, sz = 10, isBold = false, col = rgb(0.1, 0.1, 0.1)) => {
    page.drawText(text, { x, y: yp, size: sz, font: isBold ? bold : reg, color: col });
  };
  const line = (yp: number, x1 = M, x2 = width - M) =>
    page.drawLine({ start: { x: x1, y: yp }, end: { x: x2, y: yp }, thickness: 0.5, color: rgb(0.75, 0.75, 0.75) });

  // Header bar
  page.drawRectangle({ x: 0, y: height - 88, width, height: 88, color: rgb(0.04, 0.44, 0.75) });
  dt("INVOICE", M, height - 38, 26, true, rgb(1, 1, 1));
  dt(data.vendorName, M, height - 60, 11, false, rgb(0.88, 0.94, 1));
  dt(data.vendorAddress, M, height - 74, 9, false, rgb(0.72, 0.84, 0.95));

  // Right: invoice meta
  const rX = width - 210;
  dt(`Invoice #: ${data.invoiceNumber}`, rX, height - 108, 10, true);
  dt(`Date: ${data.invoiceDate}`, rX, height - 124, 9);
  dt(`Due: ${data.dueDate}`, rX, height - 138, 9);
  dt(`Terms: ${data.paymentTerms}`, rX, height - 152, 9);

  // Bill-to + PO
  y = height - 112;
  dt("BILL TO:", M, y, 8, true, rgb(0.5, 0.5, 0.5));
  dt(data.billToCompany, M, y - 14, 10, true);
  dt(`Tax ID: ${data.vendorTaxId}`, M, y - 28, 9);
  if (data.poNumber) dt(`Purchase Order: ${data.poNumber}`, M, y - 42, 9);

  // Table header
  y = height - 170;
  line(y);
  y -= 18;
  const cols = { d: M, q: 325, u: 400, t: 480 };
  dt("Description", cols.d, y, 9, true, rgb(0.3, 0.3, 0.3));
  dt("Qty", cols.q, y, 9, true, rgb(0.3, 0.3, 0.3));
  dt("Unit Price", cols.u, y, 9, true, rgb(0.3, 0.3, 0.3));
  dt("Total", cols.t, y, 9, true, rgb(0.3, 0.3, 0.3));
  y -= 6; line(y);

  // Line items
  for (const item of data.lineItems) {
    y -= 18;
    dt(item.description.slice(0, 58), cols.d, y, 9);
    dt(String(item.qty), cols.q, y, 9);
    dt(`$${item.unitPrice.toFixed(2)}`, cols.u, y, 9);
    dt(`$${item.total.toFixed(2)}`, cols.t, y, 9);
  }

  // Totals
  y -= 14; line(y);
  y -= 18;
  dt("Subtotal:", 395, y, 9); dt(`$${data.subtotal.toFixed(2)}`, cols.t, y, 9);
  y -= 16;
  dt("Tax:", 395, y, 9); dt(`$${data.tax.toFixed(2)}`, cols.t, y, 9);
  y -= 6; line(y, 375, width - M);
  y -= 18;
  dt("TOTAL DUE:", 395, y, 12, true); dt(`$${data.total.toFixed(2)}`, cols.t, y, 12, true, rgb(0.04, 0.44, 0.75));

  if (data.notes) {
    y -= 30;
    dt("Notes:", M, y, 8, true, rgb(0.5, 0.5, 0.5));
    dt(data.notes, M, y - 14, 8, false, rgb(0.4, 0.4, 0.4));
  }

  line(55);
  page.drawText("Please reference invoice number on all remittances. Thank you for your business.", {
    x: M, y: 40, size: 8, font: reg, color: rgb(0.6, 0.6, 0.6),
  });

  return doc.save();
}

// ─── Build a raster-only "scanned" PDF ───────────────────────────────────────
async function buildScannedPDF(data: InvoiceData): Promise<Uint8Array> {
  // 1. Build an SVG representing the invoice
  const svgWidth = 816;  // ~8.5in @ 96dpi
  const svgHeight = 1056; // ~11in @ 96dpi

  // Build line items HTML rows
  const itemRows = data.lineItems.map((item) =>
    `<tr>
      <td style="padding:4px 8px;border:1px solid #ccc;">${item.description}</td>
      <td style="padding:4px 8px;border:1px solid #ccc;text-align:center;">${item.qty}</td>
      <td style="padding:4px 8px;border:1px solid #ccc;text-align:right;">$${item.unitPrice.toFixed(2)}</td>
      <td style="padding:4px 8px;border:1px solid #ccc;text-align:right;">$${item.total.toFixed(2)}</td>
    </tr>`
  ).join("");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${svgWidth}" height="${svgHeight}" viewBox="0 0 ${svgWidth} ${svgHeight}">
  <rect width="${svgWidth}" height="${svgHeight}" fill="white"/>

  <!-- Header bar -->
  <rect x="0" y="0" width="${svgWidth}" height="90" fill="#0b6cb5"/>
  <text x="40" y="50" font-family="Arial,sans-serif" font-size="30" font-weight="bold" fill="white">INVOICE</text>
  <text x="40" y="70" font-family="Arial,sans-serif" font-size="13" fill="#c8dff5">${data.vendorName}</text>
  <text x="40" y="84" font-family="Arial,sans-serif" font-size="10" fill="#a0c4e8">${data.vendorAddress}</text>

  <!-- Invoice meta right side -->
  <text x="520" y="115" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#111">Invoice #: ${data.invoiceNumber}</text>
  <text x="520" y="132" font-family="Arial,sans-serif" font-size="10" fill="#444">Date: ${data.invoiceDate}</text>
  <text x="520" y="148" font-family="Arial,sans-serif" font-size="10" fill="#444">Due: ${data.dueDate}</text>
  <text x="520" y="164" font-family="Arial,sans-serif" font-size="10" fill="#444">Terms: ${data.paymentTerms}</text>

  <!-- Bill-to -->
  <text x="40" y="115" font-family="Arial,sans-serif" font-size="9" fill="#888">BILL TO:</text>
  <text x="40" y="132" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#111">${data.billToCompany}</text>
  <text x="40" y="148" font-family="Arial,sans-serif" font-size="10" fill="#444">Tax ID: ${data.vendorTaxId}</text>
  ${data.poNumber ? `<text x="40" y="164" font-family="Arial,sans-serif" font-size="10" fill="#444">Purchase Order: ${data.poNumber}</text>` : `<text x="40" y="164" font-family="Arial,sans-serif" font-size="10" fill="#c00">Purchase Order: [NOT SPECIFIED]</text>`}

  <!-- Divider -->
  <line x1="40" y1="185" x2="${svgWidth - 40}" y2="185" stroke="#bbb" stroke-width="1"/>

  <!-- Table header -->
  <rect x="40" y="192" width="${svgWidth - 80}" height="22" fill="#f0f4f8"/>
  <text x="48" y="208" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#333">Description</text>
  <text x="490" y="208" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#333">Qty</text>
  <text x="560" y="208" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#333">Unit Price</text>
  <text x="668" y="208" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#333">Total</text>
  <line x1="40" y1="214" x2="${svgWidth - 40}" y2="214" stroke="#bbb" stroke-width="0.5"/>

  ${data.lineItems.map((item, i) => {
    const iy = 230 + i * 22;
    return `<text x="48" y="${iy}" font-family="Arial,sans-serif" font-size="10" fill="#222">${item.description}</text>
  <text x="492" y="${iy}" font-family="Arial,sans-serif" font-size="10" fill="#222">${item.qty}</text>
  <text x="558" y="${iy}" font-family="Arial,sans-serif" font-size="10" fill="#222">$${item.unitPrice.toFixed(2)}</text>
  <text x="666" y="${iy}" font-family="Arial,sans-serif" font-size="10" fill="#222">$${item.total.toFixed(2)}</text>
  <line x1="40" y1="${iy + 8}" x2="${svgWidth - 40}" y2="${iy + 8}" stroke="#e8e8e8" stroke-width="0.5"/>`;
  }).join("\n")}

  <!-- Totals -->
  <line x1="480" y1="${230 + data.lineItems.length * 22 + 4}" x2="${svgWidth - 40}" y2="${230 + data.lineItems.length * 22 + 4}" stroke="#bbb" stroke-width="0.8"/>
  <text x="490" y="${230 + data.lineItems.length * 22 + 22}" font-family="Arial,sans-serif" font-size="10" fill="#444">Subtotal:</text>
  <text x="666" y="${230 + data.lineItems.length * 22 + 22}" font-family="Arial,sans-serif" font-size="10" fill="#222">$${data.subtotal.toFixed(2)}</text>
  <text x="490" y="${230 + data.lineItems.length * 22 + 40}" font-family="Arial,sans-serif" font-size="10" fill="#444">Tax:</text>
  <text x="666" y="${230 + data.lineItems.length * 22 + 40}" font-family="Arial,sans-serif" font-size="10" fill="#222">$${data.tax.toFixed(2)}</text>
  <line x1="480" y1="${230 + data.lineItems.length * 22 + 50}" x2="${svgWidth - 40}" y2="${230 + data.lineItems.length * 22 + 50}" stroke="#888" stroke-width="1"/>
  <text x="490" y="${230 + data.lineItems.length * 22 + 68}" font-family="Arial,sans-serif" font-size="13" font-weight="bold" fill="#111">TOTAL DUE:</text>
  <text x="638" y="${230 + data.lineItems.length * 22 + 68}" font-family="Arial,sans-serif" font-size="13" font-weight="bold" fill="#0b6cb5">$${data.total.toFixed(2)}</text>

  <!-- Notes -->
  ${data.notes ? `<text x="40" y="${230 + data.lineItems.length * 22 + 100}" font-family="Arial,sans-serif" font-size="9" fill="#666">Notes: ${data.notes}</text>` : ""}

  <!-- Footer -->
  <line x1="40" y1="${svgHeight - 50}" x2="${svgWidth - 40}" y2="${svgHeight - 50}" stroke="#ccc" stroke-width="0.5"/>
  <text x="40" y="${svgHeight - 30}" font-family="Arial,sans-serif" font-size="9" fill="#999">Please reference the invoice number on all remittances. Thank you for your business.</text>
</svg>`;

  // 2. SVG → PNG via sharp (raster, grayscale, with rotation and noise)
  const svgBuffer = Buffer.from(svg);
  const pngBuffer = await sharp(svgBuffer)
    .resize(816, 1056)
    .rotate(1.8, { background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .grayscale()
    .modulate({ brightness: 0.97, saturation: 0 })
    // Add subtle noise effect via linear overlay
    .composite([])
    .jpeg({ quality: 82 })   // slight compression mimics scan artifact
    .toBuffer();

  // Convert JPEG back to PNG for embedding
  const finalPng = await sharp(pngBuffer).png().toBuffer();

  // 3. Embed PNG into a PDF — ZERO text layer, pure image page
  const doc = await PDFDocument.create();
  const pdfPage = doc.addPage([612, 792]);
  const img = await doc.embedPng(finalPng);
  pdfPage.drawImage(img, {
    x: 0,
    y: 0,
    width: 612,
    height: 792,
  });

  return doc.save();
}

// ═══════════════════════════════════════════════════════════════════════════
// 5 upgraded scenarios
// ═══════════════════════════════════════════════════════════════════════════

const SAMPLES: InvoiceData[] = [
  // 1. Happy Path — Acme Cloud Systems, exact PO match, $4,250.00
  {
    id: "01-happy-path-acme-cloud",
    invoiceNumber: "INV-2026-ACM-0441",
    invoiceDate: "2026-11-25",
    dueDate: "2026-12-25",
    vendorName: "Acme Cloud Systems Inc.",
    vendorAddress: "100 Cloudway Blvd, San Jose CA 95101",
    vendorTaxId: "12-3456789",
    billToCompany: "InvoiceFlow Corp — Accounts Payable",
    poNumber: "PO-2026-1001",
    paymentTerms: "NET30",
    lineItems: [
      { description: "Cloud Compute — 500 vCPU-hours", qty: 500, unitPrice: 5.00, total: 2500.00 },
      { description: "Managed Kubernetes Service", qty: 1, unitPrice: 1200.00, total: 1200.00 },
      { description: "24/7 Support Tier (Platinum)", qty: 1, unitPrice: 550.00, total: 550.00 },
    ],
    subtotal: 4250.00,
    tax: 0.00,
    total: 4250.00,
    notes: "PO-2026-1001 applies. NET30 payment. Cloud services Nov 2026.",
  },

  // 2. Split PO Partial Billing — BluePeak Phase 2, $3,400.00
  {
    id: "02-split-po-partial-billing",
    invoiceNumber: "INV-2026-BPE-0812",
    invoiceDate: "2026-11-25",
    dueDate: "2027-01-09",
    vendorName: "BluePeak Engineering Ltd.",
    vendorAddress: "250 Innovation Dr, Austin TX 78702",
    vendorTaxId: "98-7654321",
    billToCompany: "InvoiceFlow Corp — Accounts Payable",
    poNumber: "PO-2026-1002",
    paymentTerms: "NET45",
    lineItems: [
      { description: "API Integration — Phase 2 delivery", qty: 1, unitPrice: 2200.00, total: 2200.00 },
      { description: "QA & Load Testing Sprint", qty: 1, unitPrice: 850.00, total: 850.00 },
      { description: "Technical Documentation", qty: 1, unitPrice: 350.00, total: 350.00 },
    ],
    subtotal: 3400.00,
    tax: 0.00,
    total: 3400.00,
    notes: "Phase 2 of 3 delivery — PO-2026-1002 (original: $10,000, prev billed: $6,500, this: $3,400, remaining after: $100).",
  },

  // 3. Tax + Surcharge Variance — Clearview Compliance, 9% over PO
  {
    id: "03-tax-and-surcharge-variance",
    invoiceNumber: "INV-2026-CLV-0199",
    invoiceDate: "2026-11-25",
    dueDate: "2026-12-25",
    vendorName: "Clearview Compliance LLC",
    vendorAddress: "75 Regulatory Ave, Washington DC 20001",
    vendorTaxId: "55-1122334",
    billToCompany: "InvoiceFlow Corp — Accounts Payable",
    poNumber: "PO-2026-1003",
    paymentTerms: "NET30",
    lineItems: [
      { description: "Annual Compliance Audit — Q4 2026", qty: 1, unitPrice: 2000.00, total: 2000.00 },
      { description: "SOC-2 Report Preparation", qty: 1, unitPrice: 500.00, total: 500.00 },
      { description: "Expedited Compliance Surcharge", qty: 1, unitPrice: 225.00, total: 225.00 },
    ],
    subtotal: 2725.00,
    tax: 0.00,
    total: 2725.00,
    notes: "PO-2026-1003 ($2,500.00). Note: Expedited Compliance Surcharge of $225.00 added (+9.0% over PO).",
  },

  // 4. Duplicate Invoice — INV-88412 already processed
  {
    id: "04-duplicate-invoice",
    invoiceNumber: "INV-88412",
    invoiceDate: "2026-11-18",
    dueDate: "2026-12-03",
    vendorName: "Northstar Logistics LLC",
    vendorAddress: "1800 Freight Terminal Rd, Chicago IL 60632",
    vendorTaxId: "77-9988776",
    billToCompany: "InvoiceFlow Corp — Accounts Payable",
    poNumber: "PO-2026-1004",
    paymentTerms: "NET15",
    lineItems: [
      { description: "Domestic Freight — Chicago to Dallas", qty: 1, unitPrice: 1250.00, total: 1250.00 },
      { description: "Fuel Surcharge (8%)", qty: 1, unitPrice: 100.00, total: 100.00 },
      { description: "Residential Delivery Fee", qty: 1, unitPrice: 540.00, total: 540.00 },
    ],
    subtotal: 1890.00,
    tax: 0.00,
    total: 1890.00,
    notes: "RESUBMISSION of INV-88412 — originally filed northstar-inv-88412-orig.pdf",
  },

  // 5. Scanned Missing PO — Vertex Security Partners (raster only)
  {
    id: "05-scanned-missing-po",
    invoiceNumber: "INV-2026-VSP-0774",
    invoiceDate: "2026-11-24",
    dueDate: "2026-12-24",
    vendorName: "Vertex Security Partners",
    vendorAddress: "900 Sentinel Blvd, Denver CO 80203",
    vendorTaxId: "44-5566778",
    billToCompany: "InvoiceFlow Corp — Accounts Payable",
    poNumber: "",   // intentionally blank — no PO on scanned invoice
    paymentTerms: "NET30",
    lineItems: [
      { description: "IP Camera System Installation — HQ Building", qty: 1, unitPrice: 4200.00, total: 4200.00 },
      { description: "Access Control Panels (8-door)", qty: 1, unitPrice: 1850.00, total: 1850.00 },
      { description: "Annual Monitoring Setup Fee", qty: 1, unitPrice: 750.00, total: 750.00 },
    ],
    subtotal: 6800.00,
    tax: 0.00,
    total: 6800.00,
    notes: "Physical security systems installation per site survey completed Oct 2026.",
  },
];

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  await fs.mkdir(OUTPUT_DIR, { recursive: true });

  // Remove old sample PDFs
  try {
    const existing = await fs.readdir(OUTPUT_DIR);
    for (const file of existing.filter((f) => f.endsWith(".pdf"))) {
      await fs.unlink(path.join(OUTPUT_DIR, file));
      console.log(`🗑  Removed old: ${file}`);
    }
  } catch { /* ignore */ }

  for (const data of SAMPLES) {
    const isScanned = data.id === "05-scanned-missing-po";
    const pdfBytes = isScanned ? await buildScannedPDF(data) : await buildTextPDF(data);
    const outputPath = path.join(OUTPUT_DIR, `${data.id}.pdf`);
    await fs.writeFile(outputPath, pdfBytes);
    console.log(`✅ Generated: ${data.id}.pdf (${Math.round(pdfBytes.length / 1024)}KB)${isScanned ? " [RASTER-ONLY IMAGE PDF]" : ""}`);
  }

  console.log(`\n📁 All 5 sample PDFs saved to: ${OUTPUT_DIR}`);
  console.log(`\nScenario matrix:`);
  console.log(`  01-happy-path-acme-cloud.pdf      → Expected: AUTO_APPROVED`);
  console.log(`  02-split-po-partial-billing.pdf   → Expected: AUTO_APPROVED (live PO balance: $100)`);
  console.log(`  03-tax-and-surcharge-variance.pdf → Expected: NEEDS_REVIEW (+$225 / +9%)`);
  console.log(`  04-duplicate-invoice.pdf          → Expected: REJECTED (INV-88412 duplicate)`);
  console.log(`  05-scanned-missing-po.pdf         → Expected: NEEDS_REVIEW (raster, missing PO, suggests PO-2026-1005)`);
}

main().catch(console.error);
