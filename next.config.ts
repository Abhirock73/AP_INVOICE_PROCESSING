import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["sharp", "pdf-lib"],
  // Ensure sample PDFs are included in the serverless function bundle.
  // Belt-and-suspenders: sample loading is now fully client-side via fetch().
  outputFileTracingIncludes: {
    "/api/process-invoice": ["./public/samples/**/*"],
  },
};

export default nextConfig;
