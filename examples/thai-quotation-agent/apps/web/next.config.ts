import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Headless Chromium for the quotation PDF: loaded from node_modules at run time, not bundled.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
  // The Chromium build is a compressed file the tracer cannot see from the code. The key is a
  // glob over entry names, where "[token]" would be a character class: "/q/*/*/route" is the PDF
  // route only, so the draft page ("/q/[token]/page") stays small.
  outputFileTracingIncludes: {
    "/q/*/*/route": ["../../node_modules/@sparticuz/chromium/bin/**"],
  },
};

export default nextConfig;
