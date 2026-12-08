import { DraftNotFoundError } from "@eve-thai-quotation-extension/eve/desk";

import { desk } from "@/lib/desk";
import { pagePdf } from "@/lib/pdf";

export const dynamic = "force-dynamic";
// Starting Chromium on a cold function takes a few seconds.
export const maxDuration = 60;

/**
 * An issued quotation as a PDF: `/q/<token>/<quote no>.pdf`, the link the agent sends after a
 * quotation is approved. The name at the end is only for the file the person saves; the token
 * picks the quotation. A draft that is not issued yet has no PDF.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string; file: string }> }) {
  const { token, file } = await params;
  if (!file.toLowerCase().endsWith(".pdf")) return notFound();

  let issued;
  try {
    issued = (await desk.read(token)).issued;
  } catch (error) {
    if (error instanceof DraftNotFoundError) return notFound();
    throw error;
  }
  if (!issued) return notFound("This quotation has not been approved yet.");

  // The issued page, printed: the same layout as "พิมพ์ / บันทึกเป็น PDF" on the page itself.
  const pdf = await pagePdf(new URL(`/q/${token}`, request.url));
  const name = `${issued.quoteNo.replace(/[^\w.-]+/g, "-") || "quotation"}.pdf`;
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      // An issued quotation never changes, but its link is a secret: keep it out of shared caches.
      "Cache-Control": "private, max-age=3600",
      "X-Robots-Tag": "noindex",
    },
  });
}

const notFound = (message = "Not found.") =>
  new Response(message, { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
