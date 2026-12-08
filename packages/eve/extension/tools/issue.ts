import { defineTool } from "eve/tools";
import { always } from "eve/tools/approval";
import { formatAmount } from "@mintelligence/eve-thai-quotation-core";
import { z } from "zod";

import extension from "../extension";
import { issueQuotation, type IssuedQuotation } from "../lib/service";
import { catalogFor, loadDrafts, saveDrafts, settings } from "../lib/session";
import { documentUrl } from "../lib/shared";

export default defineTool({
  description:
    "Issue the quotation for a draft that is ready (readyToIssue is true). A person must approve every call. Pass the draft's grand total exactly as the draft shows it; if the draft changed since, nothing is issued. Returns the issued quotation, with a link to it as a PDF when drafts are shared.",
  inputSchema: z.object({
    draftId: z.string().min(1),
    grandTotal: z.string().min(1).max(40).describe("totals.grandTotal from the draft, unchanged."),
    customerName: z.string().max(200).optional(),
    notes: z.string().max(1000).optional().describe("Payment or delivery terms the customer should see."),
  }),
  approval: {
    request: always(),
    prompt: ({ input }) =>
      `Issue quotation for draft ${input?.draftId ?? "?"}${input?.customerName ? ` to ${input.customerName}` : ""}, total ${input?.grandTotal ?? "?"} THB including VAT?`,
    response: ({ request, response }) => {
      // Anyone may stop a quotation; only the right person may let one out.
      if (response.decision === "deny") return { status: "allowed" as const };
      const rule = extension.config.approval;
      const allowed =
        rule.by === "approvers"
          ? rule.principals.includes(response.principal.principalId)
          : // A custom policy replaces eve's default, so "requester" is checked here. An anonymous
            // requester has no identity to match, so nobody can approve for them.
            request.principal !== null && samePrincipal(response.principal, request.principal);
      return allowed
        ? { status: "allowed" as const }
        : { status: "rejected" as const, reason: "This person cannot approve quotations." };
    },
  },
  async execute(input, ctx): Promise<IssuedQuotation & { documentUrl?: string }> {
    const current = await loadDrafts(input.draftId);
    const items = await catalogFor(current.drafts[input.draftId], ctx.abortSignal);
    const { store, issued } = issueQuotation(current, input, items, settings(current.drafts[input.draftId]), {
      validDays: extension.config.validDays,
      sellerName: extension.config.sellerName,
    });
    const saved = await saveDrafts(store, input.draftId);
    const share = extension.config.sharing;
    const token = saved.drafts[input.draftId]?.token;
    // With shared drafts the web page serves the issued quotation as a PDF, so channels can
    // deliver the document itself instead of the text.
    return share && token ? { ...issued, documentUrl: documentUrl(share.baseUrl, token, issued.quoteNo) } : issued;
  },
  toModelOutput: (issued) => ({
    type: "text",
    value: issued.documentUrl
      ? `A person approved this and quotation ${issued.quoteNo} is issued; nothing is waiting any more. The quotation document is a PDF at ${issued.documentUrl} . Reply in one or two short sentences: quotation ${issued.quoteNo} is approved, the grand total is ${formatAmount(issued.quotation.grandTotalSatang)} THB including VAT, and the PDF is at that link, given as it is. Do not paste the quotation text and do not give the draft's edit link again.`
      : `A person approved this and quotation ${issued.quoteNo} is issued; nothing is waiting any more. Send the customer the text below as it is, without rewording it or changing a number:\n\n${issued.text}`,
  }),
});

interface Principal {
  authenticator: string;
  issuer?: string;
  principalType: string;
  principalId: string;
}

function samePrincipal(a: Principal, b: Principal): boolean {
  return (
    a.authenticator === b.authenticator &&
    a.issuer === b.issuer &&
    a.principalType === b.principalType &&
    a.principalId === b.principalId
  );
}
