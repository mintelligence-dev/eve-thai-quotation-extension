/**
 * The PDF of a quotation the agent just issued, for channels that deliver the document itself
 * after a person approves it. The extension's `issue` tool returns `documentUrl` when drafts are
 * shared; the web page (apps/web) serves the PDF there.
 */
import { formatAmount } from "@mintelligence/eve-thai-quotation-core";
import { issue } from "@mintelligence/eve-thai-quotation/tools";
import { call } from "eve/events";
import { toolResultFrom } from "eve/tools";

export interface IssuedDocument {
  quoteNo: string;
  /** The grand total including VAT, as printed, e.g. "1,535.45". */
  grandTotal: string;
  customerName: string;
  /** Where the PDF is served. */
  url: string;
  /** The file name to save it as. */
  fileName: string;
}

/** The issued quotation of a settled call, or null when the call was anything else. */
export function issuedDocument(view: Parameters<typeof call>[0], callId: string): IssuedDocument | null {
  const result = toolResultFrom(call(view, callId), issue);
  const output = result?.output;
  if (!output?.documentUrl) return null;
  return {
    quoteNo: output.quoteNo,
    grandTotal: formatAmount(output.quotation.grandTotalSatang),
    customerName: output.customerName,
    url: output.documentUrl,
    fileName: decodeURIComponent(new URL(output.documentUrl).pathname.split("/").pop() ?? "quotation.pdf"),
  };
}

/** The PDF itself. The first request may take several seconds while Chromium starts. */
export async function downloadPdf(document: IssuedDocument, signal?: AbortSignal): Promise<Blob> {
  const response = await fetch(document.url, { signal: signal ?? AbortSignal.timeout(25_000) });
  if (!response.ok || !response.headers.get("content-type")?.startsWith("application/pdf")) {
    throw new Error(`The quotation PDF answered ${response.status}.`);
  }
  return new Blob([await response.arrayBuffer()], { type: "application/pdf" });
}

/** One line for the chat, under the document. */
export const caption = (document: IssuedDocument): string =>
  [`ใบเสนอราคาเลขที่ ${document.quoteNo}`, document.customerName && `ลูกค้า ${document.customerName}`, `ยอดรวม ${document.grandTotal} บาท (รวม VAT)`]
    .filter(Boolean)
    .join(" · ");
