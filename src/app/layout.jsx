import "./globals.css";

export const metadata = {
  title: "InvoiceFlow AP — Accounts Payable Automation",
  description:
    "Production-grade AP invoice processing with Hybrid AI + Deterministic validation. Auto-approve, needs-review, or reject vendor invoices in real time.",
};

export default function RootLayout({
  children,
}

) {
  return (
    <html lang="en" className="light" style={{ colorScheme: "light" }}>
      <body className="min-h-screen bg-slate-50 text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
