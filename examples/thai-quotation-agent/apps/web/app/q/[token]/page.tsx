import { DraftNotFoundError } from "@mintelligence/eve-thai-quotation/desk";
import type { Metadata } from "next";

import { desk } from "@/lib/desk";
import { dictionary } from "@/lib/i18n";
import { getLocale } from "@/lib/locale";

import { QuotationDesk } from "./quotation-desk";

export async function generateMetadata(): Promise<Metadata> {
  return { title: dictionary(await getLocale()).draft.title, robots: { index: false, follow: false } };
}

export const dynamic = "force-dynamic";

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  try {
    const draft = await desk.read(token);
    return <QuotationDesk token={token} initial={draft} />;
  } catch (error) {
    if (!(error instanceof DraftNotFoundError)) throw error;
    const t = dictionary(await getLocale()).draft;
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-4 text-center">
        <h1 className="font-heading text-xl font-semibold">{t.notFoundTitle}</h1>
        <p className="text-muted-foreground text-sm">{t.notFoundBody}</p>
        <a className="text-primary text-sm underline underline-offset-4" href="/">
          {t.newDraft}
        </a>
      </main>
    );
  }
}
